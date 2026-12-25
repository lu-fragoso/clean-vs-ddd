// O interactor de renovação, com os mesmos dublês escritos à mão.
import { describe, expect, it } from 'vitest'
import { Crm } from '../entities/crm.ts'
import { DrugInteractionIndex } from '../entities/drug-interaction.ts'
import { HealthPlanFormulary, type HealthPlanId } from '../entities/health-plan.ts'
import { Medication, type MedicationId } from '../entities/medication.ts'
import { Patient, type PatientId } from '../entities/patient.ts'
import { Practitioner, type PractitionerId } from '../entities/practitioner.ts'
import type { Prescription, PrescriptionId } from '../entities/prescription.ts'
import { RenewalPolicy } from '../entities/renewal-policy.ts'
import { SecondPrescriberPolicy } from '../entities/second-prescriber-policy.ts'
import type { DrugInteractionRepository } from './ports/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from './ports/health-plan-formulary-repository.ts'
import type { IdentifierGenerator } from './ports/identifier-generator.ts'
import type { MedicationRepository } from './ports/medication-repository.ts'
import type { PatientRepository } from './ports/patient-repository.ts'
import type { PractitionerRepository } from './ports/practitioner-repository.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'
import { PrescriptionAssembler } from './prescription-assembler.ts'
import { RenewPrescriptionUseCase } from './renew-prescription.ts'

const METFORMIN = new Medication(
  'med-metformin-850',
  'Metformina 850 mg',
  'metformin',
  false,
  2550,
  'mg',
  180,
)
const MORPHINE = new Medication('med-morphine-10', 'Morfina 10 mg', 'morphine', true, 60, 'mg', 30)
const AMOXICILLIN = new Medication(
  'med-amoxicillin-500',
  'Amoxicilina 500 mg',
  'amoxicillin',
  false,
  3000,
  'mg',
  10,
)

class StubPatientRepository implements PatientRepository {
  async findById(id: PatientId): Promise<Patient | null> {
    return id === 'pat-bruno' ? new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno') : null
  }
}

class StubMedicationRepository implements MedicationRepository {
  async findById(id: MedicationId): Promise<Medication | null> {
    return [METFORMIN, MORPHINE, AMOXICILLIN].find((row) => row.id === id) ?? null
  }
}

class StubPractitionerRepository implements PractitionerRepository {
  async findById(id: PractitionerId): Promise<Practitioner | null> {
    return id === 'prac-silva'
      ? new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true)
      : null
  }
}

class NoInteractionRepository implements DrugInteractionRepository {
  async index(): Promise<DrugInteractionIndex> {
    return new DrugInteractionIndex([], 'severe')
  }
}

class RecordingPrescriptionRepository implements PrescriptionRepository {
  readonly saved: Prescription[] = []
  async save(prescription: Prescription): Promise<void> {
    this.saved.push(prescription)
  }
  async findById(id: PrescriptionId): Promise<Prescription | null> {
    return this.saved.find((prescription) => prescription.id === id) ?? null
  }
}

class CountingIdentifierGenerator implements IdentifierGenerator {
  private issued = 0
  async nextPrescriptionId(): Promise<PrescriptionId> {
    this.issued += 1
    return `presc-${this.issued}`
  }
}

/**
 * O dublê da *port* nova. Ele devolve `null` para qualquer plano que não esteja
 * na lista, que é o que a implementação real faz com um plano sem formulário
 * cadastrado.
 */
class StubHealthPlanFormularyRepository implements HealthPlanFormularyRepository {
  constructor(private readonly rows: readonly HealthPlanFormulary[]) {}
  async findByPlan(healthPlanId: HealthPlanId): Promise<HealthPlanFormulary | null> {
    return this.rows.find((row) => row.healthPlanId === healthPlanId) ?? null
  }
}

function buildUseCase(): {
  useCase: RenewPrescriptionUseCase
  prescriptions: RecordingPrescriptionRepository
} {
  const prescriptions = new RecordingPrescriptionRepository()
  const useCase = new RenewPrescriptionUseCase(
    new PrescriptionAssembler(
      new StubPatientRepository(),
      new StubMedicationRepository(),
      new StubPractitionerRepository(),
      new CountingIdentifierGenerator(),
    ),
    new NoInteractionRepository(),
    prescriptions,
    new RenewalPolicy(30),
    new SecondPrescriberPolicy(30),
    new StubHealthPlanFormularyRepository([
      // Cobre os medicamentos deste arquivo: R8, R9 e R10 têm spec próprio.
      new HealthPlanFormulary('plan-pleno', ['metformin', 'morphine', 'amoxicillin']),
    ]),
  )
  return { useCase, prescriptions }
}

function originalOf(medicationId: string, durationDays = 30) {
  return {
    patientId: 'pat-bruno',
    prescribedBy: 'prac-silva',
    issuedOn: '2026-03-01',
    items: [
      {
        medicationId,
        dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays },
      },
    ],
  }
}

describe('renewing a prescription', () => {
  it('accepts and persists a renewal inside the window', async () => {
    const { useCase, prescriptions } = buildUseCase()

    const outcome = await useCase.execute({
      renewedOn: '2026-03-10',
      original: originalOf('med-metformin-850'),
    })

    expect(outcome.outcome).toBe('accepted')
    expect(prescriptions.saved).toHaveLength(1)
  })

  it('rejects a renewal past the window and persists nothing', async () => {
    const { useCase, prescriptions } = buildUseCase()

    const outcome = await useCase.execute({
      renewedOn: '2026-04-01',
      original: originalOf('med-metformin-850'),
    })

    expect(outcome.outcome === 'rejected' ? outcome.code : null).toBe('RENEWAL_WINDOW_EXPIRED')
    expect(prescriptions.saved).toHaveLength(0)
  })

  it('rejects a renewal of a controlled prescription even inside the window', async () => {
    const { useCase } = buildUseCase()

    const outcome = await useCase.execute({
      renewedOn: '2026-03-10',
      original: {
        ...originalOf('med-morphine-10'),
        items: [
          {
            medicationId: 'med-morphine-10',
            dosage: { amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 20 },
          },
        ],
      },
    })

    expect(outcome.outcome === 'rejected' ? outcome.code : null).toBe('RENEWAL_WINDOW_EXPIRED')
  })

  it('asks whether it may renew before asking whether the prescription is valid', async () => {
    // A ordem declarada no interactor, construída: esta renovação viola R6 E R3
    // ao mesmo tempo, e o código devolvido mostra qual pergunta vem primeiro.
    // É o único lugar do repositório onde um caso viola duas regras, e por isso
    // ele mora num teste e não na tabela de conformidade — lá, a propriedade
    // "cada recusa dispara exatamente uma regra" é o que mantém as duas
    // arquiteturas comparáveis.
    const { useCase } = buildUseCase()

    const outcome = await useCase.execute({
      renewedOn: '2026-04-01',
      original: originalOf('med-amoxicillin-500', 11),
    })

    expect(outcome.outcome === 'rejected' ? outcome.code : null).toBe('RENEWAL_WINDOW_EXPIRED')
  })

  it('applies the issue rules to a renewal that is inside the window', async () => {
    const { useCase, prescriptions } = buildUseCase()

    const outcome = await useCase.execute({
      renewedOn: '2026-03-10',
      original: originalOf('med-amoxicillin-500', 11),
    })

    expect(outcome.outcome === 'rejected' ? outcome.code : null).toBe('MAX_DURATION_EXCEEDED')
    expect(prescriptions.saved).toHaveLength(0)
  })
})
