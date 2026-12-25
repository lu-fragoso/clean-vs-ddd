import type { ActiveIngredientId } from './active-ingredient.ts'

export type InteractionSeverity = 'mild' | 'moderate' | 'severe'

/**
 * Um par de princípios ativos e a severidade da interação entre eles.
 *
 * O par é guardado em ordem canônica porque interação não tem direção: gravado
 * nas duas ordens, ele seria duas interações para uma ferramenta e uma para
 * outra. `fixtures/fixtures.spec.ts` assere a mesma propriedade no seed.
 */
export class DrugInteraction {
  readonly left: ActiveIngredientId
  readonly right: ActiveIngredientId

  constructor(
    first: ActiveIngredientId,
    second: ActiveIngredientId,
    readonly severity: InteractionSeverity,
  ) {
    const [left, right] = [first, second].sort((a, b) => a.localeCompare(b))
    this.left = left ?? first
    this.right = right ?? second
  }

  involves(first: ActiveIngredientId, second: ActiveIngredientId): boolean {
    const [left, right] = [first, second].sort((a, b) => a.localeCompare(b))
    return this.left === left && this.right === right
  }
}

/**
 * O índice de interações e o limiar que faz uma delas RECUSAR.
 *
 * O limiar entra por construtor em vez de ser a constante `'severe'` escrita
 * aqui dentro porque ele é política — `policy.rejectingInteractionSeverity` do
 * seed —, e política é dado que muda sem que a regra mude.
 *
 * `findRejecting` é R2, e R2 é a única das seis regras que é sobre o CONJUNTO
 * de itens e não sobre um item isolado. É por isso que ela é a regra usada na
 * medição de isolamento do domínio nos dois lados da comparação.
 */
export class DrugInteractionIndex {
  constructor(
    private readonly interactions: readonly DrugInteraction[],
    private readonly rejectingSeverity: InteractionSeverity,
  ) {}

  /**
   * O primeiro par de princípios ativos da lista cuja interação recusa, ou
   * `null`. A varredura é em ordem de índice para que o resultado não dependa
   * da ordem de iteração de nenhuma estrutura de dados.
   */
  findRejecting(
    ingredients: readonly ActiveIngredientId[],
  ): { readonly interaction: DrugInteraction; readonly pair: readonly [string, string] } | null {
    for (let left = 0; left < ingredients.length; left += 1) {
      for (let right = left + 1; right < ingredients.length; right += 1) {
        const first = ingredients[left]
        const second = ingredients[right]
        if (first === undefined || second === undefined) continue
        const found = this.interactions.find(
          (interaction) =>
            interaction.severity === this.rejectingSeverity && interaction.involves(first, second),
        )
        if (found !== undefined) return { interaction: found, pair: [first, second] }
      }
    }
    return null
  }
}
