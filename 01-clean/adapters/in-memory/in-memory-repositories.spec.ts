// Os adaptadores de persistência, testados sobre a tradução que fazem.
//
// O que se verifica não é "o Map funciona": é que uma linha do seed vira a
// entidade certa, com os predicados de domínio já respondendo. É esse o
// trabalho deste anel.
import { describe, expect, it } from 'vitest'
import { Crm } from '../../entities/crm.ts'
import { Dosage } from '../../entities/dosage.ts'
import { Patient } from '../../entities/patient.ts'
import { Practitioner } from '../../entities/practitioner.ts'
import { Prescription, PrescriptionItem } from '../../entities/prescription.ts'
import { PrescriptionDate } from '../../entities/prescription-date.ts'
import { SequentialIdentifierGenerator } from '../sequential-identifier-generator.ts'
import {
  InMemoryDrugInteractionRepository,
  UnknownInteractionSeverityError,
} from './in-memory-drug-interaction-repository.ts'
import { InMemoryMedicationRepository } from './in-memory-medication-repository.ts'
import { InMemoryPatientRepository } from './in-memory-patient-repository.ts'
import { InMemoryPractitionerRepository } from './in-memory-practitioner-repository.ts'
import { InMemoryPrescriptionRepository } from './in-memory-prescription-repository.ts'

describe('patient repository', () => {
  it('builds a patient whose allergy predicate already answers', async () => {
    const repository = new InMemoryPatientRepository([
      { id: 'pat-ana', name: 'Ana Ribeiro', allergies: ['amoxicillin'], healthPlanId: 'plan-essencial' },
    ])

    const patient = await repository.findById('pat-ana')

    expect(patient?.isAllergicTo('amoxicillin')).toBe(true)
    expect(patient?.isAllergicTo('metformin')).toBe(false)
  })

  it('answers null for an id it does not have, never undefined', async () => {
    const repository = new InMemoryPatientRepository([])

    expect(await repository.findById('pat-nobody')).toBeNull()
  })
})

describe('medication repository', () => {
  it('builds a medication whose ceilings already compare', async () => {
    const repository = new InMemoryMedicationRepository([
      {
        id: 'med-amoxicillin-500',
        name: 'Amoxicilina 500 mg',
        activeIngredient: 'amoxicillin',
        controlled: false,
        maxDailyDose: 3000,
        unit: 'mg',
        maxDurationDays: 10,
      },
    ])

    const medication = await repository.findById('med-amoxicillin-500')

    expect(medication?.exceedsMaxDuration(new Dosage(500, 'mg', 3, 10))).toBe(false)
    expect(medication?.exceedsMaxDuration(new Dosage(500, 'mg', 3, 11))).toBe(true)
    expect(medication?.requiresControlledLicense()).toBe(false)
  })
})

describe('practitioner repository', () => {
  it('parses the CRM at load time, not at prescription time', () => {
    // Um CRM malformado no seed é defeito do dado de entrada, e aparecer na
    // subida é melhor do que aparecer na décima prescrição.
    expect(
      () =>
        new InMemoryPractitionerRepository([
          { id: 'prac-x', name: 'X', crm: 'not a crm', controlledLicense: false },
        ]),
    ).toThrow()
  })

  it('builds a practitioner carrying the CRM as a value object', async () => {
    const repository = new InMemoryPractitionerRepository([
      { id: 'prac-silva', name: 'Dra. Helena Silva', crm: 'CRM/MG 112233', controlledLicense: true },
    ])

    const practitioner = await repository.findById('prac-silva')

    expect(practitioner?.crm.equals(Crm.parse('CRM/MG 112233'))).toBe(true)
    expect(practitioner?.canPrescribeControlled()).toBe(true)
  })
})

describe('drug interaction repository', () => {
  it('builds an index that applies the rejecting severity from the seed policy', async () => {
    const repository = new InMemoryDrugInteractionRepository(
      [
        { pair: ['aspirin', 'warfarin'], severity: 'severe' },
        { pair: ['aspirin', 'ibuprofen'], severity: 'moderate' },
      ],
      'severe',
    )

    const index = await repository.index()

    expect(index.findRejecting(['aspirin', 'warfarin'])).not.toBeNull()
    expect(index.findRejecting(['aspirin', 'ibuprofen'])).toBeNull()
  })

  it('refuses a severity the domain does not define', () => {
    expect(
      () =>
        new InMemoryDrugInteractionRepository(
          [{ pair: ['aspirin', 'warfarin'], severity: 'catastrophic' }],
          'severe',
        ),
    ).toThrow(UnknownInteractionSeverityError)
  })
})

describe('prescription repository', () => {
  it('stores and returns what it was given', async () => {
    const repository = new InMemoryPrescriptionRepository()
    const prescription = new Prescription(
      'presc-0001',
      new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
      new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
      PrescriptionDate.fromIso('2026-03-01'),
      [] as readonly PrescriptionItem[],
    )

    await repository.save(prescription)

    expect(await repository.findById('presc-0001')).toBe(prescription)
    expect(await repository.findById('presc-0002')).toBeNull()
    expect(repository.count()).toBe(1)
  })
})

describe('identifier generator', () => {
  it('produces a deterministic sequence, never a random value', async () => {
    const generator = new SequentialIdentifierGenerator()

    expect(await generator.nextPrescriptionId()).toBe('presc-0001')
    expect(await generator.nextPrescriptionId()).toBe('presc-0002')
    expect(await new SequentialIdentifierGenerator().nextPrescriptionId()).toBe('presc-0001')
  })
})
