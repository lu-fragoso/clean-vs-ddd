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
  readonly patients: readonly SeedPatient[]
  readonly practitioners: readonly SeedPractitioner[]
}
