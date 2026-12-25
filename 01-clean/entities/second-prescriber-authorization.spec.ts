// R7 — a regra da mudança #1, com as suas duas fronteiras.
//
// Sem Nest, sem HTTP, sem repositório: as três coisas que a regra precisa
// saber — se o medicamento é controlado, quantos dias dura e quem autorizou —
// estão todas em `entities/`.
//
// AS FRONTEIRAS SÃO O PONTO DESTE ARQUIVO. "Ultrapassa 30" é `> 30`, e os dois
// testes de limite existem porque é exatamente aí que se erra: 30 dias exatos
// não exige autorização, 31 exige. Um teste só de "45 dias exige" passaria
// verde com a comparação escrita `>=`.
import { describe, expect, it } from 'vitest'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionIndex } from './drug-interaction.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { Prescription, PrescriptionItem } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { HealthPlanFormulary } from './health-plan.ts'
import { PrescriptionRules } from './prescription-rules.ts'
import { SecondPrescriberAuthorization } from './second-prescriber-authorization.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

const CLONAZEPAM = new Medication(
  'med-clonazepam-2',
  'Clonazepam 2 mg',
  'clonazepam',
  true,
  6,
  'mg',
  90,
)
const METFORMIN = new Medication(
  'med-metformin-850',
  'Metformina 850 mg',
  'metformin',
  false,
  2550,
  'mg',
  180,
)

const PRESCRIBER = new Practitioner(
  'prac-silva',
  'Dra. Helena Silva',
  Crm.parse('CRM/MG 112233'),
  true,
)
const SECOND_PRESCRIBER = new Practitioner(
  'prac-souza',
  'Dr. Rafael Souza',
  Crm.parse('CRM/SP 445566'),
  false,
)

const policy = new SecondPrescriberPolicy(30)
const rules = new PrescriptionRules(
  new DrugInteractionIndex([], 'severe'),
  policy,
  // O formulário cobre os medicamentos deste arquivo. R8, R9 e R10 vieram com
  // a mudança #2 e têm spec próprio; aqui elas precisam estar fora do caminho,
  // ou os testes de R7 falhariam por uma regra que não é a deles.
  new HealthPlanFormulary('plan-pleno', ['clonazepam', 'metformin', 'morphine']),
)

function prescriptionOf(
  medication: Medication,
  durationDays: number,
  authorization: SecondPrescriberAuthorization | null = null,
): Prescription {
  return new Prescription(
    'presc-0001',
    new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
    PRESCRIBER,
    PrescriptionDate.fromIso('2026-03-01'),
    [new PrescriptionItem(medication, new Dosage(2, 'mg', 1, durationDays), null)],
    authorization,
  )
}

const authorizedBySecond = new SecondPrescriberAuthorization(
  SECOND_PRESCRIBER.id,
  PrescriptionDate.fromIso('2026-03-01'),
)

describe('second prescriber authorization', () => {
  it('rejects a controlled medication above the threshold with no authorization', () => {
    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 45))?.code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })

  it('accepts the same prescription once a second prescriber has authorized it', () => {
    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 45, authorizedBySecond))).toBeNull()
  })

  it('accepts a controlled medication at exactly the threshold with no authorization', () => {
    // A fronteira baixa: "ultrapassa 30" é `> 30`. Trinta dias exatos passam.
    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 30))).toBeNull()
  })

  it('rejects a controlled medication one day above the threshold', () => {
    // A fronteira alta, e o par que derruba uma comparação escrita `>=`.
    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 31))?.code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })

  it('never asks for a second prescriber when the medication is not controlled', () => {
    // 180 dias de metformina é muito mais que o limiar e não é controlado. A
    // regra é sobre a conjunção das duas condições, e este teste é o que
    // impede que ela degenere numa só.
    expect(rules.firstViolation(prescriptionOf(METFORMIN, 180))).toBeNull()
  })

  it('refuses an authorization given by the prescriber himself', () => {
    // "Quem autoriza não pode ser quem prescreve" é cláusula literal da
    // mudança. Uma autorização assim existe e não vale, e o código devolvido é
    // o mesmo de não haver autorização nenhuma.
    const selfAuthorized = new SecondPrescriberAuthorization(
      PRESCRIBER.id,
      PrescriptionDate.fromIso('2026-03-01'),
    )

    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 45, selfAuthorized))?.code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
    expect(rules.firstViolation(prescriptionOf(CLONAZEPAM, 45, selfAuthorized))?.detail).toMatch(
      /prescribed and authorized the same prescription/,
    )
  })

  it('says which of the two refusals happened, because both share one code', () => {
    const missing = rules.firstViolation(prescriptionOf(CLONAZEPAM, 45))
    const selfAuthorized = rules.firstViolation(
      prescriptionOf(
        CLONAZEPAM,
        45,
        new SecondPrescriberAuthorization(PRESCRIBER.id, PrescriptionDate.fromIso('2026-03-01')),
      ),
    )

    expect(missing?.code).toBe(selfAuthorized?.code)
    expect(missing?.detail).not.toBe(selfAuthorized?.detail)
  })

  it('keeps the authorization date it was given, never one read from a clock', () => {
    const authorization = new SecondPrescriberAuthorization(
      SECOND_PRESCRIBER.id,
      PrescriptionDate.fromIso('2026-02-28'),
    )

    expect(authorization.authorizedOn.toIso()).toBe('2026-02-28')
    expect(authorization.comesFromSomeoneOtherThan(PRESCRIBER.id)).toBe(true)
    expect(authorization.comesFromSomeoneOtherThan(SECOND_PRESCRIBER.id)).toBe(false)
  })
})

describe('the threshold is data and not a constant', () => {
  it('moves with the policy it was built from', () => {
    // O limiar vem de `policy.secondPrescriberAuthorizationAboveDays` no seed.
    // Este teste é o que impede que ele volte a ser um `30` escrito dentro da
    // regra: com uma política de 60 dias, 45 dias deixa de exigir autorização.
    const sixtyDays = new PrescriptionRules(
      new DrugInteractionIndex([], 'severe'),
      new SecondPrescriberPolicy(60),
      new HealthPlanFormulary('plan-pleno', ['clonazepam', 'metformin', 'morphine']),
    )

    expect(sixtyDays.firstViolation(prescriptionOf(CLONAZEPAM, 45))).toBeNull()
    expect(sixtyDays.firstViolation(prescriptionOf(CLONAZEPAM, 61))?.code).toBe(
      'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    )
  })
})
