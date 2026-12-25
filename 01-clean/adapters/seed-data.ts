/**
 * A forma de `fixtures/seed.json`, como CONTRATO DE ENTRADA dos adaptadores.
 *
 * Ela mora em `adapters/` e não em `entities/` porque é o formato do mundo lá
 * fora: colunas, chaves, nomes escolhidos por quem escreveu o arquivo. Traduzir
 * esse formato para as entidades é precisamente o trabalho deste anel.
 *
 * Quem LÊ o arquivo do disco é `infrastructure/`, que é onde `node:fs` pode
 * morar. Aqui só se descreve o que chega.
 */
export interface SeedActiveIngredient {
  readonly id: string
  readonly name: string
}

export interface SeedMedication {
  readonly id: string
  readonly name: string
  readonly activeIngredient: string
  readonly controlled: boolean
  readonly maxDailyDose: number
  readonly unit: string
  readonly maxDurationDays: number
}

export interface SeedDrugInteraction {
  readonly pair: readonly [string, string]
  readonly severity: string
}

export interface SeedPatient {
  readonly id: string
  readonly name: string
  readonly allergies: readonly string[]
  readonly healthPlanId: string
}

export interface SeedHealthPlan {
  readonly id: string
  readonly name: string
}

/**
 * O formulário de um plano, como ele chega do arquivo.
 *
 * UM PLANO DECLARADO EM `healthPlans` PODE NÃO TER LINHA AQUI, e a ausência é
 * significativa: ela é o que o repositório devolve como `null` e o que o caso
 * de uso traduz em `HealthPlanFormulary.empty(...)`. Preencher a lista com
 * formulários vazios para todos os planos apagaria a diferença entre "cobre
 * nada" e "não foi cadastrado".
 */
export interface SeedHealthPlanFormulary {
  readonly healthPlanId: string
  readonly coveredActiveIngredients: readonly string[]
}

export interface SeedPractitioner {
  readonly id: string
  readonly name: string
  readonly crm: string
  readonly controlledLicense: boolean
}

export interface SeedPolicy {
  readonly renewalValidityWindowDays: number
  readonly rejectingInteractionSeverity: string
  /** O limiar de R7, da mudança #1. Em dias, e a comparação é `>`. */
  readonly secondPrescriberAuthorizationAboveDays: number
}

export interface SeedData {
  readonly policy: SeedPolicy
  readonly activeIngredients: readonly SeedActiveIngredient[]
  readonly medications: readonly SeedMedication[]
  readonly drugInteractions: readonly SeedDrugInteraction[]
  readonly healthPlans: readonly SeedHealthPlan[]
  readonly healthPlanFormularies: readonly SeedHealthPlanFormulary[]
  readonly patients: readonly SeedPatient[]
  readonly practitioners: readonly SeedPractitioner[]
}
