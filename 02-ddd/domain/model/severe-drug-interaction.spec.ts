// R2 — O SPEC DE ISOLAMENTO DO DOMÍNIO DESTE LADO.
//
// É o arquivo apontado por `medicao/pontos.json` como `isolation.ddd.specFile`,
// e os quatro números de `isolation.ddd` do `results.json` são contados sobre
// ele: statements de arranjo antes do primeiro `expect(`, tamanho do fecho de
// imports, quantos módulos desse fecho são framework, e quantos dublês de
// colaborador ele precisa instanciar.
//
// POR QUE R2 E NÃO OUTRA. É a única das seis regras que é sobre o CONJUNTO de
// itens e não sobre um item isolado — a invariante que justifica a fronteira do
// agregado, e onde as duas arquiteturas mais divergem sobre onde a regra mora.
// Um guarda do medidor assere que os dois lados exercitam R2 e esperam
// `DRUG_INTERACTION`: medir isolamento com cada lado exercitando uma regra
// diferente compararia duas coisas e chamaria o resultado de comparação.
//
// O ARRANJO É EXPLÍCITO, SEM BUILDER, e isso é uma decisão de medição e não de
// estilo. A própria tabela do plano diz que `arrangeStatements` é gamificável:
// "um builder esconde setup num helper e derruba o número sem reduzir o
// trabalho". Um `aPrescriptionWith(...)` deixaria este arquivo com três linhas
// e o trabalho inteiro continuaria existindo, só que num lugar que a métrica
// não olha. O que está escrito aqui é o que custa montar o cenário.
//
// NENHUM DUBLÊ, NENHUM CONTÊINER, NENHUM REPOSITÓRIO. Tudo abaixo é modelo: o
// agregado decide com o que recebe, e o que ele recebe é construído com `new`
// e fábricas estáticas do próprio domínio. Se um dia este arquivo precisar de
// um `fake`, a fronteira do agregado terá vazado.
import { describe, expect, it } from 'vitest'
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { Dosage } from './dosage.ts'
import { DrugInteraction, DrugInteractionCatalogue } from './drug-interaction.ts'
import { HealthPlanFormulary } from './health-plan-formulary.ts'
import {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PatientId,
  PractitionerId,
  PrescriptionId,
} from './identifiers.ts'
import { Crm } from './crm.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { PrescribingContext } from './prescribing-context.ts'
import { Prescription } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

describe('a prescription whose items interact severely', () => {
  it('is rejected with DRUG_INTERACTION', () => {
    const warfarin = Medication.register({
      id: MedicationId.of('med-warfarin-5'),
      name: 'Varfarina 5 mg',
      activeIngredient: ActiveIngredientId.of('warfarin'),
      controlled: false,
      maxDailyDose: 10,
      maxDurationDays: 90,
      unit: 'mg',
    })
    const aspirin = Medication.register({
      id: MedicationId.of('med-aspirin-100'),
      name: 'AAS 100 mg',
      activeIngredient: ActiveIngredientId.of('aspirin'),
      controlled: false,
      maxDailyDose: 300,
      maxDurationDays: 180,
      unit: 'mg',
    })
    const catalogue = DrugInteractionCatalogue.of([
      DrugInteraction.between(
        ActiveIngredientId.of('aspirin'),
        ActiveIngredientId.of('warfarin'),
        'severe',
      ),
    ])
    const patient = Patient.register({
      id: PatientId.of('pat-bruno'),
      name: 'Bruno Teixeira',
      allergies: [],
      healthPlanId: HealthPlanId.of('plan-pleno'),
    })
    const prescriber = Practitioner.register({
      id: PractitionerId.of('prac-silva'),
      name: 'Dra. Helena Silva',
      crm: Crm.parse('CRM/MG 112233'),
      controlledLicense: true,
    })
    const context = PrescribingContext.of({
      patient,
      prescriber,
      medications: [warfarin, aspirin],
      interactions: SevereInteractionPolicy.over(catalogue),
      secondPrescriber: SecondPrescriberPolicy.aboveDays(30),
      formulary: HealthPlanFormulary.of(patient.healthPlanId, [
        ActiveIngredientId.of('warfarin'),
        ActiveIngredientId.of('aspirin'),
      ]),
    })
    const order = {
      id: PrescriptionId.of('presc-0001'),
      issuedOn: PrescriptionDate.parse('2026-03-01'),
      lines: [
        {
          medicationId: warfarin.id,
          dosage: Dosage.of({ amount: 5, unit: 'mg', frequencyPerDay: 1, durationDays: 30 }),
          substitutionRefusalReason: null,
        },
        {
          medicationId: aspirin.id,
          dosage: Dosage.of({ amount: 100, unit: 'mg', frequencyPerDay: 1, durationDays: 30 }),
          substitutionRefusalReason: null,
        },
      ],
    }

    expect(() => Prescription.issue(order, context)).toThrowError(
      expect.objectContaining({ code: 'DRUG_INTERACTION' }),
    )

    // Pelo CÓDIGO e não pela mensagem: a mensagem é prosa e muda; o código é o
    // contrato que `fixtures/conformance.json` compara entre as duas
    // arquiteturas.
    let rejected: unknown
    try {
      Prescription.issue(order, context)
    } catch (error) {
      rejected = error
    }
    expect(PrescriptionRejected.is(rejected)).toBe(true)
    expect((rejected as PrescriptionRejected).code).toBe('DRUG_INTERACTION')
  })

  it('accepts the same two items when the interaction is only moderate', () => {
    // A metade que prova que a regra não é "duas interações quaisquer
    // recusam". Sem ela, um catálogo que marcasse tudo como severo passaria no
    // teste de cima e ninguém saberia.
    const aspirin = Medication.register({
      id: MedicationId.of('med-aspirin-100'),
      name: 'AAS 100 mg',
      activeIngredient: ActiveIngredientId.of('aspirin'),
      controlled: false,
      maxDailyDose: 300,
      maxDurationDays: 180,
      unit: 'mg',
    })
    const ibuprofen = Medication.register({
      id: MedicationId.of('med-ibuprofen-400'),
      name: 'Ibuprofeno 400 mg',
      activeIngredient: ActiveIngredientId.of('ibuprofen'),
      controlled: false,
      maxDailyDose: 1200,
      maxDurationDays: 15,
      unit: 'mg',
    })
    const catalogue = DrugInteractionCatalogue.of([
      DrugInteraction.between(
        ActiveIngredientId.of('aspirin'),
        ActiveIngredientId.of('ibuprofen'),
        'moderate',
      ),
    ])
    const context = PrescribingContext.of({
      patient: Patient.register({
        id: PatientId.of('pat-bruno'),
        name: 'Bruno Teixeira',
        allergies: [],
        healthPlanId: HealthPlanId.of('plan-pleno'),
      }),
      prescriber: Practitioner.register({
        id: PractitionerId.of('prac-silva'),
        name: 'Dra. Helena Silva',
        crm: Crm.parse('CRM/MG 112233'),
        controlledLicense: true,
      }),
      medications: [aspirin, ibuprofen],
      interactions: SevereInteractionPolicy.over(catalogue),
      secondPrescriber: SecondPrescriberPolicy.aboveDays(30),
      formulary: HealthPlanFormulary.of(HealthPlanId.of('plan-pleno'), [
        ActiveIngredientId.of('aspirin'),
        ActiveIngredientId.of('ibuprofen'),
      ]),
    })

    const prescription = Prescription.issue(
      {
        id: PrescriptionId.of('presc-0001'),
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        lines: [
          {
            medicationId: aspirin.id,
            dosage: Dosage.of({ amount: 100, unit: 'mg', frequencyPerDay: 1, durationDays: 30 }),
            substitutionRefusalReason: null,
          },
          {
            medicationId: ibuprofen.id,
            dosage: Dosage.of({ amount: 400, unit: 'mg', frequencyPerDay: 2, durationDays: 7 }),
            substitutionRefusalReason: null,
          },
        ],
      },
      context,
    )

    expect(prescription.itemCount).toBe(2)
  })

  it('finds the severe pair whichever order the items were prescribed in', () => {
    // A ordem canônica do par é a identidade do objeto de valor. Se ela
    // escorregar, `(aspirin, warfarin)` e `(warfarin, aspirin)` viram duas
    // interações e metade das prescrições perigosas passa.
    const catalogue = DrugInteractionCatalogue.of([
      DrugInteraction.between(
        ActiveIngredientId.of('warfarin'),
        ActiveIngredientId.of('aspirin'),
        'severe',
      ),
    ])
    const policy = SevereInteractionPolicy.over(catalogue)

    expect(
      policy.firstSevereConflict([
        ActiveIngredientId.of('aspirin'),
        ActiveIngredientId.of('warfarin'),
      ]),
    ).toEqual({ one: ActiveIngredientId.of('aspirin'), other: ActiveIngredientId.of('warfarin') })
    expect(
      policy.firstSevereConflict([
        ActiveIngredientId.of('warfarin'),
        ActiveIngredientId.of('aspirin'),
      ]),
    ).toEqual({ one: ActiveIngredientId.of('warfarin'), other: ActiveIngredientId.of('aspirin') })
    expect(policy.firstSevereConflict([ActiveIngredientId.of('warfarin')])).toBeNull()
  })
})
