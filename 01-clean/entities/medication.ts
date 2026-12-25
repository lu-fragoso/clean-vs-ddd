import type { ActiveIngredientId } from './active-ingredient.ts'
import type { Dosage } from './dosage.ts'

export type MedicationId = string

/**
 * Os tetos de R3 e R5 são atributos do MEDICAMENTO, e as comparações moram aqui
 * com eles. Um caso de uso que escrevesse `dosage.durationDays >
 * medication.maxDurationDays` teria puxado regra de empresa para a camada de
 * aplicação — o erro que a Regra da Dependência não pega, porque o import
 * continuaria apontando para dentro.
 *
 * As duas fronteiras, por extenso porque "acima" e "até" é onde se erra:
 * exatamente no limite, ACEITA. A comparação é `>`, nunca `>=`.
 */
export class Medication {
  constructor(
    readonly id: MedicationId,
    readonly name: string,
    readonly activeIngredient: ActiveIngredientId,
    private readonly controlled: boolean,
    readonly maxDailyDose: number,
    readonly unit: string,
    readonly maxDurationDays: number,
  ) {}

  /** O predicado de R4. */
  requiresControlledLicense(): boolean {
    return this.controlled
  }

  /** O predicado de R3. */
  exceedsMaxDuration(dosage: Dosage): boolean {
    return dosage.durationDays > this.maxDurationDays
  }

  /** O predicado de R5. */
  exceedsMaxDailyDose(dosage: Dosage): boolean {
    return dosage.dailyDose() > this.maxDailyDose
  }
}
