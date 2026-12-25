// A leitura de `fixtures/seed.json`, e o único lugar deste lado que conhece a
// forma daquele arquivo.
//
// O seed é DADO COMPARTILHADO pelas duas arquiteturas — é o controle
// metodológico, e `conformance/runner.ts` explica por que ele não pode ser
// código. Cada lado lê o mesmo arquivo e constrói dele o que a sua arquitetura
// mandar; aqui ele vira raízes de agregado e objetos de valor, e isso acontece
// na infraestrutura porque mapear formato externo para modelo é exatamente o
// trabalho dela.
//
// NENHUMA REGRA DE NEGÓCIO MORA AQUI. Este arquivo não sabe o que é alergia
// nem o que é dose máxima; ele sabe que `allergies` é uma lista de identidades
// de princípio ativo e entrega isso ao `Patient`, que sabe o resto.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Crm } from '../domain/model/crm.ts'
import { DrugInteraction, DrugInteractionCatalogue } from '../domain/model/drug-interaction.ts'
import { HealthPlanFormulary } from '../domain/model/health-plan-formulary.ts'
import {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PatientId,
  PractitionerId,
} from '../domain/model/identifiers.ts'
import { Medication } from '../domain/model/medication.ts'
import { Patient } from '../domain/model/patient.ts'
import { Practitioner } from '../domain/model/practitioner.ts'
import { RenewalPolicy } from '../domain/model/renewal-policy.ts'
import { SecondPrescriberPolicy } from '../domain/model/second-prescriber-policy.ts'
import type { InteractionSeverity } from '../domain/model/drug-interaction.ts'

interface RawSeed {
  readonly policy: {
    readonly renewalValidityWindowDays: number
    /** O limiar de R7, acrescentado pela mudança #1. */
    readonly secondPrescriberAuthorizationAboveDays: number
  }
  readonly medications: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly activeIngredient: string
    readonly controlled: boolean
    readonly maxDailyDose: number
    readonly unit: string
    readonly maxDurationDays: number
  }>
  readonly drugInteractions: ReadonlyArray<{
    readonly pair: readonly [string, string]
    readonly severity: string
  }>
  readonly healthPlanFormularies: ReadonlyArray<{
    readonly healthPlanId: string
    readonly coveredActiveIngredients: readonly string[]
  }>
  readonly patients: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly allergies: readonly string[]
    readonly healthPlanId: string
  }>
  readonly practitioners: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly crm: string
    readonly controlledLicense: boolean
  }>
}

/**
 * O seed já traduzido para o modelo.
 *
 * Ele é lido UMA vez e guardado em memória. É persistência em memória, que é o
 * padrão deste repositório até a Task 5 — o Postgres existe por um motivo só,
 * que é ser a coisa que se troca lá.
 */
export class SeedSource {
  private constructor(
    readonly patients: ReadonlyMap<string, Patient>,
    readonly practitioners: ReadonlyMap<string, Practitioner>,
    readonly medications: ReadonlyMap<string, Medication>,
    readonly interactions: DrugInteractionCatalogue,
    readonly renewalPolicy: RenewalPolicy,
    readonly secondPrescriberPolicy: SecondPrescriberPolicy,
    /**
     * Os formulários, por plano.
     *
     * UM PLANO SEM LINHA NO SEED NÃO APARECE AQUI, e essa ausência é
     * significativa: ela é o que o repositório devolve como `null` e o que a
     * camada de aplicação traduz em `HealthPlanFormulary.empty(...)`.
     * Preencher o mapa com formulários vazios para todos os planos
     * declarados apagaria a diferença entre "cobre nada" e "não foi
     * cadastrado", e a regra deixaria de poder ser exercitada.
     */
    readonly formularies: ReadonlyMap<string, HealthPlanFormulary>,
  ) {}

  /**
   * `process.cwd()` e não um caminho relativo ao módulo: o repositório roda
   * TypeScript sem passo de build e sem aliases, e `yarn test`, `yarn start:ddd`
   * e `yarn medir` rodam todos a partir da raiz. Resolver pelo módulo exigiria
   * `import.meta.url`, que o require-hook de CommonJS não tem.
   */
  static load(repositoryRoot: string = process.cwd()): SeedSource {
    const raw = JSON.parse(
      readFileSync(join(repositoryRoot, 'fixtures', 'seed.json'), 'utf8'),
    ) as RawSeed

    const patients = new Map<string, Patient>(
      raw.patients.map((patient) => [
        patient.id,
        Patient.register({
          id: PatientId.of(patient.id),
          name: patient.name,
          allergies: patient.allergies.map((allergy) => ActiveIngredientId.of(allergy)),
          healthPlanId: HealthPlanId.of(patient.healthPlanId),
        }),
      ]),
    )

    const practitioners = new Map<string, Practitioner>(
      raw.practitioners.map((practitioner) => [
        practitioner.id,
        Practitioner.register({
          id: PractitionerId.of(practitioner.id),
          name: practitioner.name,
          crm: Crm.parse(practitioner.crm),
          controlledLicense: practitioner.controlledLicense,
        }),
      ]),
    )

    const medications = new Map<string, Medication>(
      raw.medications.map((medication) => [
        medication.id,
        Medication.register({
          id: MedicationId.of(medication.id),
          name: medication.name,
          activeIngredient: ActiveIngredientId.of(medication.activeIngredient),
          controlled: medication.controlled,
          maxDailyDose: medication.maxDailyDose,
          maxDurationDays: medication.maxDurationDays,
          unit: medication.unit,
        }),
      ]),
    )

    const interactions = DrugInteractionCatalogue.of(
      raw.drugInteractions.map((interaction) =>
        DrugInteraction.between(
          ActiveIngredientId.of(interaction.pair[0]),
          ActiveIngredientId.of(interaction.pair[1]),
          interaction.severity as InteractionSeverity,
        ),
      ),
    )

    const formularies = new Map<string, HealthPlanFormulary>(
      raw.healthPlanFormularies.map((formulary) => [
        formulary.healthPlanId,
        HealthPlanFormulary.of(
          HealthPlanId.of(formulary.healthPlanId),
          formulary.coveredActiveIngredients.map((ingredient) =>
            ActiveIngredientId.of(ingredient),
          ),
        ),
      ]),
    )

    return new SeedSource(
      patients,
      practitioners,
      medications,
      interactions,
      RenewalPolicy.ofDays(raw.policy.renewalValidityWindowDays),
      SecondPrescriberPolicy.aboveDays(raw.policy.secondPrescriberAuthorizationAboveDays),
      formularies,
    )
  }
}
