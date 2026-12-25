// R1, R3, R4 e R5 — as quatro regras que olham um item de cada vez.
//
// Sem Nest, sem HTTP, sem repositório: nada aqui conhece nada fora de
// `entities/`. A única importação de fora do anel é o `vitest`, e é por isso
// que `.dependency-cruiser.js` deixa `.spec.ts` fora do `from` das regras do
// Clean — com a contrapartida de que o que um teste importa é MEDIDO em
// `isolation.clean.*` em vez de proibido.
import { describe, expect, it } from 'vitest'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionIndex } from './drug-interaction.ts'
import { HealthPlanFormulary } from './health-plan.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { Prescription, PrescriptionItem } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { PrescriptionRules } from './prescription-rules.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

const AMOXICILLIN = new Medication(
  'med-amoxicillin-500',
  'Amoxicilina 500 mg',
  'amoxicillin',
  false,
  3000,
  'mg',
  10,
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
const MORPHINE = new Medication('med-morphine-10', 'Morfina 10 mg', 'morphine', true, 60, 'mg', 30)

const LICENSED = new Practitioner(
  'prac-silva',
  'Dra. Helena Silva',
  Crm.parse('CRM/MG 112233'),
  true,
)
const UNLICENSED = new Practitioner(
  'prac-souza',
  'Dr. Rafael Souza',
  Crm.parse('CRM/SP 445566'),
  false,
)

/**
 * Sem interações: estes testes são sobre as regras de item, não sobre R2. A
 * política de R7 entra com o limiar do seed, 30 dias; nenhum caso deste arquivo
 * a dispara, e ela está aqui porque `PrescriptionRules` passou a exigi-la.
 */
const rules = new PrescriptionRules(
  new DrugInteractionIndex([], 'severe'),
  new SecondPrescriberPolicy(30),
  // Um formulário que cobre os medicamentos deste arquivo, pela mesma razão
  // que a política de R7 está aqui: R8, R9 e R10 têm spec próprio —
  // `formulary-coverage.spec.ts` —, e um formulário vazio faria toda
  // prescrição daqui ser recusada por falta de justificativa. Os testes de
  // R1, R3, R4 e R5 passariam a falhar por uma regra que não é a deles.
  new HealthPlanFormulary('plan-pleno', ['amoxicillin', 'metformin', 'morphine', 'clonazepam']),
)

function prescriptionOf(
  patient: Patient,
  prescriber: Practitioner,
  items: readonly PrescriptionItem[],
): Prescription {
  return new Prescription(
    'presc-0001',
    patient,
    prescriber,
    PrescriptionDate.fromIso('2026-03-01'),
    items,
  )
}

describe('allergy conflict', () => {
  it('rejects a medication whose active ingredient is in the patient allergies', () => {
    const allergic = new Patient('pat-ana', 'Ana Ribeiro', ['amoxicillin'], 'plan-pleno')
    const prescription = prescriptionOf(allergic, LICENSED, [
      new PrescriptionItem(AMOXICILLIN, new Dosage(500, 'mg', 3, 7), null),
    ])

    expect(rules.firstViolation(prescription)?.code).toBe('ALLERGY_CONFLICT')
  })

  it('accepts the same medication for a patient without that allergy', () => {
    const tolerant = new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno')
    const prescription = prescriptionOf(tolerant, LICENSED, [
      new PrescriptionItem(AMOXICILLIN, new Dosage(500, 'mg', 3, 7), null),
    ])

    expect(rules.firstViolation(prescription)).toBeNull()
  })
})

describe('controlled licence', () => {
  it('rejects a controlled medication when the prescriber holds no licence', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), UNLICENSED, [
      new PrescriptionItem(MORPHINE, new Dosage(10, 'mg', 2, 20), null),
    ])

    expect(rules.firstViolation(prescription)?.code).toBe('CONTROLLED_LICENSE_REQUIRED')
  })

  it('accepts a controlled medication when the prescriber holds the licence', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), LICENSED, [
      new PrescriptionItem(MORPHINE, new Dosage(10, 'mg', 2, 20), null),
    ])

    expect(rules.firstViolation(prescription)).toBeNull()
  })

  it('does not ask for a licence when no item is controlled', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), UNLICENSED, [
      new PrescriptionItem(METFORMIN, new Dosage(850, 'mg', 2, 30), null),
    ])

    expect(rules.firstViolation(prescription)).toBeNull()
  })
})

describe('maximum duration', () => {
  it('rejects a duration above the medication maximum', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), LICENSED, [
      new PrescriptionItem(AMOXICILLIN, new Dosage(500, 'mg', 3, 11), null),
    ])

    expect(rules.firstViolation(prescription)?.code).toBe('MAX_DURATION_EXCEEDED')
  })

  it('accepts a duration exactly at the maximum', () => {
    // A fronteira, por extenso: a comparação é `>`, nunca `>=`.
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), LICENSED, [
      new PrescriptionItem(AMOXICILLIN, new Dosage(500, 'mg', 3, 10), null),
    ])

    expect(rules.firstViolation(prescription)).toBeNull()
  })
})

describe('maximum daily dose', () => {
  it('rejects an amount times frequency above the medication maximum', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), LICENSED, [
      new PrescriptionItem(METFORMIN, new Dosage(850, 'mg', 4, 30), null),
    ])

    expect(rules.firstViolation(prescription)?.code).toBe('DAILY_DOSE_EXCEEDED')
  })

  it('accepts a daily dose exactly at the maximum', () => {
    const prescription = prescriptionOf(new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'), LICENSED, [
      new PrescriptionItem(METFORMIN, new Dosage(850, 'mg', 3, 30), null),
    ])

    expect(rules.firstViolation(prescription)).toBeNull()
  })
})

describe('evaluation order', () => {
  it('reports the allergy before the daily dose when a prescription breaks both', () => {
    // A tabela de conformidade garante que todo caso de recusa viola EXATAMENTE
    // UMA regra, então nenhum número publicado depende desta ordem. Ela está
    // assertada mesmo assim para que o comportamento seja o mesmo em toda
    // execução, e para que mudá-la seja um ato visível num diff de teste.
    const allergic = new Patient('pat-ana', 'Ana Ribeiro', ['amoxicillin'], 'plan-pleno')
    const prescription = prescriptionOf(allergic, LICENSED, [
      new PrescriptionItem(AMOXICILLIN, new Dosage(2000, 'mg', 3, 7), null),
    ])

    expect(rules.firstViolation(prescription)?.code).toBe('ALLERGY_CONFLICT')
  })
})
