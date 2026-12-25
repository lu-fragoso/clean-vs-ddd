// R2 — A REGRA DO CONJUNTO, e o SPEC DE ISOLAMENTO MEDIDO deste lado.
//
// `medicao/pontos.json` aponta para este arquivo como
// `isolation.clean.specFile`. Os campos `isolation.clean.arrangeStatements`,
// `importClosureModules`, `frameworkModulesInClosure` e
// `collaboratorDoublesRequired` são contados sobre ele, e o lado DDD tem um
// arquivo equivalente exercitando a MESMA regra. Um guarda no medidor assere
// que os dois produzem `DRUG_INTERACTION`: medir isolamento com cada lado
// exercitando uma regra diferente compararia duas coisas distintas e chamaria o
// resultado de comparação.
//
// POR QUE R2 e não outra: é a única das seis que é sobre o CONJUNTO de itens e
// não sobre um item isolado. É a invariante que justifica a fronteira do
// agregado, e é onde as duas abordagens mais divergem sobre onde a regra mora.
//
// O ARRANJO É EXPLÍCITO DE PROPÓSITO. Não há builder, factory nem helper neste
// arquivo. O plano nomeia a limitação de `arrangeStatements`: "um builder
// esconde setup num helper e derruba o número sem reduzir o trabalho". Esconder
// o arranjo aqui tornaria o número menor e a medição pior.
import { describe, expect, it } from 'vitest'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteraction, DrugInteractionIndex } from './drug-interaction.ts'
import { HealthPlanFormulary } from './health-plan.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { Prescription, PrescriptionItem } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { PrescriptionRules } from './prescription-rules.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

describe('severe drug interaction', () => {
  it('rejects two items of the same prescription whose ingredients interact severely', () => {
    const warfarin = new Medication(
      'med-warfarin-5',
      'Varfarina 5 mg',
      'warfarin',
      false,
      10,
      'mg',
      90,
    )
    const aspirin = new Medication('med-aspirin-100', 'AAS 100 mg', 'aspirin', false, 300, 'mg', 180)
    const rules = new PrescriptionRules(
      new DrugInteractionIndex([new DrugInteraction('aspirin', 'warfarin', 'severe')], 'severe'),
      new SecondPrescriberPolicy(30),
      // Um formulário que cobre os dois: R8 e R9 têm spec próprio, e aqui elas
      // precisam estar fora do caminho — um formulário vazio faria toda
      // prescrição deste arquivo ser recusada por falta de justificativa, e o
      // teste de R2 passaria a falhar por uma regra que não é a dele.
      new HealthPlanFormulary('plan-pleno', ['warfarin', 'aspirin']),
    )
    const prescription = new Prescription(
      'presc-0001',
      new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
      new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
      PrescriptionDate.fromIso('2026-03-01'),
      [
        new PrescriptionItem(warfarin, new Dosage(5, 'mg', 1, 30), null),
        new PrescriptionItem(aspirin, new Dosage(100, 'mg', 1, 30), null),
      ],
    )

    expect(rules.firstViolation(prescription)?.code).toBe('DRUG_INTERACTION')
  })

  it('accepts the same two items when the interaction is below the rejecting severity', () => {
    const aspirin = new Medication('med-aspirin-100', 'AAS 100 mg', 'aspirin', false, 300, 'mg', 180)
    const ibuprofen = new Medication(
      'med-ibuprofen-400',
      'Ibuprofeno 400 mg',
      'ibuprofen',
      false,
      1200,
      'mg',
      15,
    )
    const rules = new PrescriptionRules(
      new DrugInteractionIndex([new DrugInteraction('aspirin', 'ibuprofen', 'moderate')], 'severe'),
      new SecondPrescriberPolicy(30),
      new HealthPlanFormulary('plan-pleno', ['aspirin', 'ibuprofen']),
    )
    const prescription = new Prescription(
      'presc-0002',
      new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
      new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
      PrescriptionDate.fromIso('2026-03-01'),
      [
        new PrescriptionItem(aspirin, new Dosage(100, 'mg', 1, 30), null),
        new PrescriptionItem(ibuprofen, new Dosage(400, 'mg', 2, 7), null),
      ],
    )

    expect(rules.firstViolation(prescription)).toBeNull()
  })

  it('never fires for a single item, because the rule is about the set', () => {
    const aspirin = new Medication('med-aspirin-100', 'AAS 100 mg', 'aspirin', false, 300, 'mg', 180)
    const rules = new PrescriptionRules(
      new DrugInteractionIndex([new DrugInteraction('aspirin', 'aspirin', 'severe')], 'severe'),
      new SecondPrescriberPolicy(30),
      new HealthPlanFormulary('plan-pleno', ['aspirin']),
    )
    const prescription = new Prescription(
      'presc-0003',
      new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
      new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
      PrescriptionDate.fromIso('2026-03-01'),
      [new PrescriptionItem(aspirin, new Dosage(100, 'mg', 1, 30), null)],
    )

    expect(rules.firstViolation(prescription)).toBeNull()
  })

  it('finds the interaction whichever order the two ingredients arrive in', () => {
    // Interação não tem direção. Se o par fosse comparado na ordem em que
    // chega, trocar dois itens de lugar na prescrição mudaria o resultado — e a
    // tabela de conformidade passaria a depender da ordem de digitação.
    const index = new DrugInteractionIndex(
      [new DrugInteraction('warfarin', 'aspirin', 'severe')],
      'severe',
    )

    expect(index.findRejecting(['aspirin', 'warfarin'])?.interaction.severity).toBe('severe')
    expect(index.findRejecting(['warfarin', 'aspirin'])?.interaction.severity).toBe('severe')
  })
})
