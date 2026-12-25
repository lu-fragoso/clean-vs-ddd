// R7 — a regra da mudança #1, na fronteira do agregado.
//
// O que este arquivo prova é a MESMA coisa que o
// `prescription-invariant.spec.ts` prova para R1 a R6: não existe caminho
// público que produza uma `Prescription` que viole R7. A regra nova não entrou
// num validador externo nem num serviço de aplicação — ela entrou onde as
// outras já estavam, e isso é o que faz a mudança ser absorvida em vez de
// contornada.
//
// AS DUAS FRONTEIRAS SÃO O PONTO. "Ultrapassa 30" é `> 30`: trinta dias exatos
// não exigem segundo prescritor, trinta e um exigem. Um teste só de "45 dias
// exige" passaria verde com a comparação escrita `>=`.
//
// Nenhum dublê, nenhum contêiner, nenhum repositório: tudo abaixo é modelo.
import { describe, expect, it } from 'vitest'
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionCatalogue } from './drug-interaction.ts'
import {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PatientId,
  PractitionerId,
  PrescriptionId,
} from './identifiers.ts'
import { HealthPlanFormulary } from './health-plan-formulary.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { PrescribingContext } from './prescribing-context.ts'
import { Prescription } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { SecondPrescriberAuthorization } from './second-prescriber-authorization.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'
import { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'

const clonazepam = Medication.register({
  id: MedicationId.of('med-clonazepam-2'),
  name: 'Clonazepam 2 mg',
  activeIngredient: ActiveIngredientId.of('clonazepam'),
  controlled: true,
  maxDailyDose: 6,
  maxDurationDays: 90,
  unit: 'mg',
})

const metformin = Medication.register({
  id: MedicationId.of('med-metformin-850'),
  name: 'Metformina 850 mg',
  activeIngredient: ActiveIngredientId.of('metformin'),
  controlled: false,
  maxDailyDose: 2550,
  maxDurationDays: 180,
  unit: 'mg',
})

const prescriber = Practitioner.register({
  id: PractitionerId.of('prac-silva'),
  name: 'Dra. Helena Silva',
  crm: Crm.parse('CRM/MG 112233'),
  controlledLicense: true,
})

const secondPrescriber = Practitioner.register({
  id: PractitionerId.of('prac-souza'),
  name: 'Dr. Rafael Souza',
  crm: Crm.parse('CRM/SP 445566'),
  controlledLicense: false,
})

function contextWithThreshold(aboveDurationDays: number): PrescribingContext {
  return PrescribingContext.of({
    patient: Patient.register({
      id: PatientId.of('pat-bruno'),
      name: 'Bruno Teixeira',
      allergies: [],
      healthPlanId: HealthPlanId.of('plan-pleno'),
    }),
    prescriber,
    medications: [clonazepam, metformin],
    interactions: SevereInteractionPolicy.over(DrugInteractionCatalogue.of([])),
    secondPrescriber: SecondPrescriberPolicy.aboveDays(aboveDurationDays),
    // O formulário cobre os dois medicamentos deste arquivo. R8, R9 e R10
    // vieram com a mudança #2 e têm spec próprio; aqui elas precisam estar
    // fora do caminho, ou os testes de R7 falhariam por uma regra que não é a
    // deles.
    formulary: HealthPlanFormulary.of(HealthPlanId.of('plan-pleno'), [
      ActiveIngredientId.of('clonazepam'),
      ActiveIngredientId.of('metformin'),
    ]),
  })
}

const context = contextWithThreshold(30)

function orderFor(
  medication: Medication,
  durationDays: number,
  authorization?: SecondPrescriberAuthorization,
): Parameters<typeof Prescription.issue>[0] {
  return {
    id: PrescriptionId.of('presc-0001'),
    issuedOn: PrescriptionDate.parse('2026-03-01'),
    lines: [
      {
        medicationId: medication.id,
        dosage: Dosage.of({ amount: 2, unit: 'mg', frequencyPerDay: 1, durationDays }),
        substitutionRefusalReason: null,
      },
    ],
    ...(authorization === undefined ? {} : { authorization }),
  }
}

const authorizedBySecond = SecondPrescriberAuthorization.given({
  authorizedBy: secondPrescriber.id,
  authorizedOn: PrescriptionDate.parse('2026-03-01'),
})

const selfAuthorized = SecondPrescriberAuthorization.given({
  authorizedBy: prescriber.id,
  authorizedOn: PrescriptionDate.parse('2026-03-01'),
})

function rejectionOf(attempt: () => unknown): PrescriptionRejected {
  try {
    attempt()
  } catch (error) {
    if (PrescriptionRejected.is(error)) return error
    throw error
  }
  throw new Error('the attempt was accepted; it should have been rejected')
}

describe('a controlled medication above the duration threshold', () => {
  it('is rejected with SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED when nobody authorized it', () => {
    expect(rejectionOf(() => Prescription.issue(orderFor(clonazepam, 45), context)).code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })

  it('is issued once a second prescriber has authorized it, and keeps the authorization', () => {
    const prescription = Prescription.issue(
      orderFor(clonazepam, 45, authorizedBySecond),
      context,
    )

    expect(prescription.itemCount).toBe(1)
    // O dado novo fica DENTRO do agregado: é isso que faz dele dado
    // persistido, porque é o agregado inteiro que o repositório guarda.
    expect(prescription.authorization?.authorizedBy).toBe('prac-souza')
    expect(prescription.authorization?.authorizedOn.toString()).toBe('2026-03-01')
  })

  it('is issued without any authorization at exactly the threshold', () => {
    // A fronteira baixa. Trinta dias exatos passam.
    expect(Prescription.issue(orderFor(clonazepam, 30), context).authorization).toBeNull()
  })

  it('is rejected one day above the threshold', () => {
    // A fronteira alta, e o par que derruba um `>=` escrito no lugar do `>`.
    expect(rejectionOf(() => Prescription.issue(orderFor(clonazepam, 31), context)).code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })
})

describe('the two clauses of R7 are a conjunction', () => {
  it('never asks for a second prescriber when the medication is not controlled', () => {
    // 180 dias de metformina é muito acima do limiar e não é controlado. Sem
    // este teste, a regra poderia degenerar em "duração longa exige segundo
    // prescritor" e continuar verde.
    expect(Prescription.issue(orderFor(metformin, 180), context).authorization).toBeNull()
  })

  it('moves with the threshold, because the number is data and not a constant', () => {
    const sixtyDays = contextWithThreshold(60)

    expect(Prescription.issue(orderFor(clonazepam, 45), sixtyDays).itemCount).toBe(1)
    expect(rejectionOf(() => Prescription.issue(orderFor(clonazepam, 61), sixtyDays)).code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })
})

describe('a second prescriber who is the first prescriber', () => {
  it('is not a second prescriber, and the prescription is rejected all the same', () => {
    const rejection = rejectionOf(() =>
      Prescription.issue(orderFor(clonazepam, 45, selfAuthorized), context),
    )

    expect(rejection.code).toBe('SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED')
    expect(rejection.message).toMatch(/prescribed and authorized the same prescription/)
  })

  it('says which of the two refusals happened, because both share one code', () => {
    const missing = rejectionOf(() => Prescription.issue(orderFor(clonazepam, 45), context))
    const self = rejectionOf(() =>
      Prescription.issue(orderFor(clonazepam, 45, selfAuthorized), context),
    )

    expect(missing.code).toBe(self.code)
    expect(missing.message).not.toBe(self.message)
  })
})

describe('the authorization as a value object', () => {
  it('compares by value and keeps the day it was given, never one read from a clock', () => {
    const same = SecondPrescriberAuthorization.given({
      authorizedBy: secondPrescriber.id,
      authorizedOn: PrescriptionDate.parse('2026-03-01'),
    })
    const otherDay = SecondPrescriberAuthorization.given({
      authorizedBy: secondPrescriber.id,
      authorizedOn: PrescriptionDate.parse('2026-02-28'),
    })

    expect(authorizedBySecond.equals(same)).toBe(true)
    expect(authorizedBySecond.equals(otherDay)).toBe(false)
    expect(otherDay.authorizedOn.toString()).toBe('2026-02-28')
  })

  it('refuses to exist without both of its halves', () => {
    // O guarda de forma: a borda REST recebe JSON, e `authorization: {}` chega
    // aqui com campos indefinidos por baixo de um tipo que promete objetos.
    const incomplete = { authorizedBy: secondPrescriber.id } as unknown as Parameters<
      typeof SecondPrescriberAuthorization.given
    >[0]

    expect(() => SecondPrescriberAuthorization.given(incomplete)).toThrow(
      /who authorized it and the day/,
    )
  })

  it('knows whether it came from someone other than a given practitioner', () => {
    expect(authorizedBySecond.isFrom(prescriber.id)).toBe(true)
    expect(authorizedBySecond.isFrom(secondPrescriber.id)).toBe(false)
  })
})
