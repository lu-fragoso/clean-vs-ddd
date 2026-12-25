import type { ActiveIngredientId } from './active-ingredient.ts'
import type { HealthPlanId } from './health-plan.ts'

export type PatientId = string

export class Patient {
  constructor(
    readonly id: PatientId,
    readonly name: string,
    readonly allergies: readonly ActiveIngredientId[],
    /**
     * O plano a que o paciente é filiado — uma REFERÊNCIA, não o plano.
     *
     * O paciente não responde "este medicamento é coberto?": ele responde "a
     * que plano eu pertenço?", e isso é tudo o que ele sabe. A cobertura é
     * fato do plano, e perguntá-la ao paciente poria aqui uma regra cujos
     * dados estão noutro lugar.
     */
    readonly healthPlanId: HealthPlanId,
  ) {}

  /** O predicado de R1. */
  isAllergicTo(ingredient: ActiveIngredientId): boolean {
    return this.allergies.includes(ingredient)
  }
}
