// R6 — a renovação, nas suas duas metades e com um código só.
//
// A regra do glossário tem duas condições — fora da janela de validade, e
// qualquer item controlado — e um único código, `RENEWAL_WINDOW_EXPIRED`. As
// duas metades são exercitadas separadamente aqui, porque um `||` que tivesse
// perdido um dos lados passaria num teste que só exercitasse o outro.
//
// A fronteira ("no último dia da janela, aceita") tem teste próprio ao lado da
// recusa, pelo mesmo motivo de sempre: `>` e `>=` são indistinguíveis para um
// teste que só olha o caso bem fora do limite.
import { describe, expect, it } from 'vitest'
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionCatalogue } from './drug-interaction.ts'
import { HealthPlanFormulary } from './health-plan-formulary.ts'
import {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PatientId,
  PractitionerId,
  PrescriptionId,
} from './identifiers.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { PrescribingContext } from './prescribing-context.ts'
import { Prescription } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { RenewalPolicy } from './renewal-policy.ts'
import { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

const metformin = Medication.register({
  id: MedicationId.of('med-metformin-850'),
  name: 'Metformina 850 mg',
  activeIngredient: ActiveIngredientId.of('metformin'),
  controlled: false,
  maxDailyDose: 2550,
  maxDurationDays: 180,
  unit: 'mg',
})

const morphine = Medication.register({
  id: MedicationId.of('med-morphine-10'),
  name: 'Morfina 10 mg',
  activeIngredient: ActiveIngredientId.of('morphine'),
  controlled: true,
  maxDailyDose: 60,
  maxDurationDays: 30,
  unit: 'mg',
})

const plan = HealthPlanId.of('plan-pleno')

const context = PrescribingContext.of({
  patient: Patient.register({
    id: PatientId.of('pat-bruno'),
    name: 'Bruno Teixeira',
    allergies: [],
    healthPlanId: plan,
  }),
  prescriber: Practitioner.register({
    id: PractitionerId.of('prac-silva'),
    name: 'Dra. Helena Silva',
    crm: Crm.parse('CRM/MG 112233'),
    controlledLicense: true,
  }),
  medications: [metformin, morphine],
  interactions: SevereInteractionPolicy.over(DrugInteractionCatalogue.of([])),
  secondPrescriber: SecondPrescriberPolicy.aboveDays(30),
  // Um formulário que cobre os dois: R8 e R9 não são o assunto deste arquivo,
  // e um formulário vazio faria toda emissão daqui ser recusada por falta de
  // justificativa — a suíte ficaria vermelha por uma regra que ela não está
  // exercitando.
  formulary: HealthPlanFormulary.of(plan, [
    ActiveIngredientId.of('metformin'),
    ActiveIngredientId.of('morphine'),
  ]),
})

/** A janela do seed: `policy.renewalValidityWindowDays`, hoje 30 dias. */
const policy = RenewalPolicy.ofDays(30)

function issuedOn(date: string, medication: Medication): Prescription {
  return Prescription.issue(
    {
      id: PrescriptionId.of('presc-0001'),
      issuedOn: PrescriptionDate.parse(date),
      lines: [
        {
          medicationId: medication.id,
          dosage: Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 20 }),
          substitutionRefusalReason: null,
        },
      ],
    },
    context,
  )
}

function renewalCodeOf(prescription: Prescription, renewedOn: string): string {
  try {
    prescription.renew({
      id: PrescriptionId.of('presc-0002'),
      renewedOn: PrescriptionDate.parse(renewedOn),
      policy,
    })
  } catch (error) {
    if (PrescriptionRejected.is(error)) return error.code
    throw error
  }
  throw new Error('the renewal was accepted; it should have been rejected')
}

describe('renewing a prescription', () => {
  it('rejects a renewal after the validity window with RENEWAL_WINDOW_EXPIRED', () => {
    expect(renewalCodeOf(issuedOn('2026-03-01', metformin), '2026-04-01')).toBe(
      'RENEWAL_WINDOW_EXPIRED',
    )
  })

  it('accepts a renewal on the last day of the window', () => {
    const renewal = issuedOn('2026-03-01', metformin).renew({
      id: PrescriptionId.of('presc-0002'),
      renewedOn: PrescriptionDate.parse('2026-03-31'),
      policy,
    })
    expect(renewal.issuedOn.toString()).toBe('2026-03-31')
  })

  it('rejects a renewal of a controlled item with the same code, inside the window', () => {
    // A segunda metade de R6. A data está DENTRO da janela de propósito: se o
    // caso estivesse também fora dela, este teste passaria com a metade
    // controlada apagada.
    expect(renewalCodeOf(issuedOn('2026-03-01', morphine), '2026-03-10')).toBe(
      'RENEWAL_WINDOW_EXPIRED',
    )
  })

  it('gives the renewal a new identity that points back at the original', () => {
    const original = issuedOn('2026-03-01', metformin)
    const renewal = original.renew({
      id: PrescriptionId.of('presc-0002'),
      renewedOn: PrescriptionDate.parse('2026-03-10'),
      policy,
    })

    expect(renewal.id).toBe('presc-0002')
    expect(renewal.renewedFrom).toBe('presc-0001')
    expect(original.renewedFrom).toBeNull()
    // Renovar não altera a receita antiga: o que aconteceu ontem continua
    // tendo acontecido.
    expect(original.issuedOn.toString()).toBe('2026-03-01')
  })

  it('carries the same items into the renewal', () => {
    const original = issuedOn('2026-03-01', metformin)
    const renewal = original.renew({
      id: PrescriptionId.of('presc-0002'),
      renewedOn: PrescriptionDate.parse('2026-03-10'),
      policy,
    })
    expect(renewal.itemCount).toBe(original.itemCount)
    expect(renewal.items[0]?.medicationId).toBe('med-metformin-850')
  })
})
