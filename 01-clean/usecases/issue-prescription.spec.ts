// O interactor de emissão, com dublês escritos à mão para as *ports*.
//
// Os dublês vivem DENTRO deste arquivo de propósito. Pô-los num helper
// compartilhado reduziria `isolation.clean.arrangeStatements` sem reduzir o
// trabalho — a limitação que o plano nomeia para essa métrica — e esconderia
// quantos colaboradores este caso de uso precisa, que é justamente
// `collaboratorDoublesRequired`.
//
// Nenhum adaptador real é importado: este teste não sabe que existe um
// `InMemoryPatientRepository`, e é essa ignorância que prova a inversão. A
// *port* é da camada de dentro; quem a implementa é irrelevante para ela.
import { describe, expect, it } from 'vitest'
import { Crm } from '../entities/crm.ts'
import { DrugInteraction, DrugInteractionIndex } from '../entities/drug-interaction.ts'
import { HealthPlanFormulary, type HealthPlanId } from '../entities/health-plan.ts'
import { Medication, type MedicationId } from '../entities/medication.ts'
import { Patient, type PatientId } from '../entities/patient.ts'
import { Practitioner, type PractitionerId } from '../entities/practitioner.ts'
import type { Prescription, PrescriptionId } from '../entities/prescription.ts'
import { SecondPrescriberPolicy } from '../entities/second-prescriber-policy.ts'
import { UnknownReferenceError } from './errors.ts'
import { IssuePrescriptionUseCase } from './issue-prescription.ts'
import type { DrugInteractionRepository } from './ports/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from './ports/health-plan-formulary-repository.ts'
import type { IdentifierGenerator } from './ports/identifier-generator.ts'
import type { MedicationRepository } from './ports/medication-repository.ts'
import type { PatientRepository } from './ports/patient-repository.ts'
import type { PractitionerRepository } from './ports/practitioner-repository.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'
import { PrescriptionAssembler } from './prescription-assembler.ts'

class StubPatientRepository implements PatientRepository {
  constructor(private readonly rows: readonly Patient[]) {}
  async findById(id: PatientId): Promise<Patient | null> {
    return this.rows.find((row) => row.id === id) ?? null
  }
}

class StubMedicationRepository implements MedicationRepository {
  constructor(private readonly rows: readonly Medication[]) {}
  async findById(id: MedicationId): Promise<Medication | null> {
    return this.rows.find((row) => row.id === id) ?? null
  }
}

class StubPractitionerRepository implements PractitionerRepository {
  constructor(private readonly rows: readonly Practitioner[]) {}
  async findById(id: PractitionerId): Promise<Practitioner | null> {
    return this.rows.find((row) => row.id === id) ?? null
  }
}

class StubDrugInteractionRepository implements DrugInteractionRepository {
  constructor(private readonly built: DrugInteractionIndex) {}
  async index(): Promise<DrugInteractionIndex> {
    return this.built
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

/**
 * O dublê da *port* nova. Ele devolve `null` para qualquer plano que não esteja
 * na lista, que é exatamente o que a implementação real faz com um plano sem
 * formulário cadastrado — e é assim que o teste exercita a tradução que o caso
 * de uso faz dessa ausência.
 */
class StubHealthPlanFormularyRepository implements HealthPlanFormularyRepository {
  constructor(private readonly rows: readonly HealthPlanFormulary[]) {}
  async findByPlan(healthPlanId: HealthPlanId): Promise<HealthPlanFormulary | null> {
    return this.rows.find((row) => row.healthPlanId === healthPlanId) ?? null
  }
}

class CountingIdentifierGenerator implements IdentifierGenerator {
  private issued = 0
  async nextPrescriptionId(): Promise<PrescriptionId> {
    this.issued += 1
    return `presc-${this.issued}`
  }
}

const METFORMIN = new Medication(
  'med-metformin-850',
  'Metformina 850 mg',
  'metformin',
  false,
  2550,
  'mg',
  180,
)
const AMOXICILLIN = new Medication(
  'med-amoxicillin-500',
  'Amoxicilina 500 mg',
  'amoxicillin',
  false,
  3000,
  'mg',
  10,
)

function buildUseCase(): {
  useCase: IssuePrescriptionUseCase
  prescriptions: RecordingPrescriptionRepository
} {
  const prescriptions = new RecordingPrescriptionRepository()
  const assembler = new PrescriptionAssembler(
    new StubPatientRepository([
      new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
      new Patient('pat-ana', 'Ana Ribeiro', ['amoxicillin'], 'plan-pleno'),
    ]),
    new StubMedicationRepository([METFORMIN, AMOXICILLIN]),
    new StubPractitionerRepository([
      new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
    ]),
    new CountingIdentifierGenerator(),
  )
  const useCase = new IssuePrescriptionUseCase(
    assembler,
    new StubDrugInteractionRepository(
      new DrugInteractionIndex([new DrugInteraction('aspirin', 'warfarin', 'severe')], 'severe'),
    ),
    prescriptions,
    new SecondPrescriberPolicy(30),
    new StubHealthPlanFormularyRepository([
      // Cobre os dois medicamentos deste arquivo: R8, R9 e R10 têm spec
      // próprio, e aqui elas precisam estar fora do caminho.
      new HealthPlanFormulary('plan-pleno', ['metformin', 'amoxicillin']),
    ]),
  )
  return { useCase, prescriptions }
}

const VALID_COMMAND = {
  patientId: 'pat-bruno',
  prescribedBy: 'prac-silva',
  issuedOn: '2026-03-01',
  items: [
    {
      medicationId: 'med-metformin-850',
      dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
    },
  ],
}

describe('issuing a prescription', () => {
  it('accepts a prescription that satisfies every rule and persists it', async () => {
    const { useCase, prescriptions } = buildUseCase()

    const outcome = await useCase.execute(VALID_COMMAND)

    expect(outcome.outcome).toBe('accepted')
    expect(prescriptions.saved).toHaveLength(1)
    expect(prescriptions.saved[0]?.items).toHaveLength(1)
  })

  it('reports the identity the generator produced, never one of its own', async () => {
    const { useCase } = buildUseCase()

    const first = await useCase.execute(VALID_COMMAND)
    const second = await useCase.execute(VALID_COMMAND)

    expect(first.outcome === 'accepted' ? first.prescriptionId : null).toBe('presc-1')
    expect(second.outcome === 'accepted' ? second.prescriptionId : null).toBe('presc-2')
  })

  it('does not persist a prescription it rejects', async () => {
    // Esta é a única decisão de negócio que mora no interactor, e por isso ela
    // é assertada sobre o repositório e não sobre o desfecho devolvido.
    const { useCase, prescriptions } = buildUseCase()

    const outcome = await useCase.execute({
      ...VALID_COMMAND,
      patientId: 'pat-ana',
      items: [
        {
          medicationId: 'med-amoxicillin-500',
          dosage: { amount: 500, unit: 'mg', frequencyPerDay: 3, durationDays: 7 },
        },
      ],
    })

    expect(outcome).toEqual({
      outcome: 'rejected',
      code: 'ALLERGY_CONFLICT',
      detail: 'patient pat-ana is allergic to amoxicillin',
    })
    expect(prescriptions.saved).toHaveLength(0)
  })

  it('refuses a command that names something the repositories do not have', async () => {
    const { useCase } = buildUseCase()

    await expect(useCase.execute({ ...VALID_COMMAND, patientId: 'pat-nobody' })).rejects.toThrow(
      UnknownReferenceError,
    )
    await expect(
      useCase.execute({ ...VALID_COMMAND, prescribedBy: 'prac-nobody' }),
    ).rejects.toThrow(UnknownReferenceError)
    await expect(
      useCase.execute({
        ...VALID_COMMAND,
        items: [
          {
            medicationId: 'med-nothing',
            dosage: { amount: 1, unit: 'mg', frequencyPerDay: 1, durationDays: 1 },
          },
        ],
      }),
    ).rejects.toThrow(UnknownReferenceError)
  })
})
