import type { ActiveIngredientId } from './active-ingredient.ts'

export type PatientId = string

export class Patient {
  constructor(
    readonly id: PatientId,
    readonly name: string,
    readonly allergies: readonly ActiveIngredientId[],
  ) {}

  /** O predicado de R1. */
  isAllergicTo(ingredient: ActiveIngredientId): boolean {
    return this.allergies.includes(ingredient)
  }
}
