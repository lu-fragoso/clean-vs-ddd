// Interação medicamentosa: par de princípios ativos mais a severidade.
//
// O par é guardado em ORDEM CANÔNICA, e isso não é detalhe de implementação: é
// a identidade do objeto de valor. `(aspirin, warfarin)` e `(warfarin,
// aspirin)` são a MESMA interação, e deixar a ordem solta faria o domínio achar
// que são duas — o `fixtures/fixtures.spec.ts` assere a mesma propriedade sobre
// o seed, pelo mesmo motivo.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { ActiveIngredientId } from './identifiers.ts'

export type InteractionSeverity = 'mild' | 'moderate' | 'severe'

const SEVERITIES: readonly InteractionSeverity[] = ['mild', 'moderate', 'severe']

export class DrugInteraction {
  private constructor(
    private readonly left: ActiveIngredientId,
    private readonly right: ActiveIngredientId,
    readonly severity: InteractionSeverity,
  ) {}

  static between(
    one: ActiveIngredientId,
    other: ActiveIngredientId,
    severity: InteractionSeverity,
  ): DrugInteraction {
    if (one === other) {
      throw new InvariantViolation(`${one} cannot interact with itself`)
    }
    if (!SEVERITIES.includes(severity)) {
      throw new InvariantViolation(`"${severity}" is not a severity`)
    }
    const ordered = [one, other].sort()
    return new DrugInteraction(
      ordered[0] as ActiveIngredientId,
      ordered[1] as ActiveIngredientId,
      severity,
    )
  }

  involves(one: ActiveIngredientId, other: ActiveIngredientId): boolean {
    const ordered = [one, other].sort()
    return this.left === ordered[0] && this.right === ordered[1]
  }

  get pair(): readonly [ActiveIngredientId, ActiveIngredientId] {
    return [this.left, this.right]
  }
}

/**
 * O catálogo de interações, já carregado.
 *
 * É uma COLEÇÃO DE OBJETOS DE VALOR e não um repositório: ele não busca nada,
 * não conhece persistência e responde em memória sobre o conjunto que recebeu.
 * Quem o carrega é a camada de aplicação, pela interface de repositório; quem o
 * consulta é o serviço de domínio. Essa separação é o que mantém
 * `Prescription.issue` SÍNCRONO — um agregado que precisasse esperar E/S para
 * validar a própria invariante teria a invariante em outro lugar.
 */
export class DrugInteractionCatalogue {
  private constructor(private readonly interactions: readonly DrugInteraction[]) {}

  static of(interactions: readonly DrugInteraction[]): DrugInteractionCatalogue {
    return new DrugInteractionCatalogue([...interactions])
  }

  severityBetween(one: ActiveIngredientId, other: ActiveIngredientId): InteractionSeverity | null {
    const found = this.interactions.find((interaction) => interaction.involves(one, other))
    return found?.severity ?? null
  }

  get size(): number {
    return this.interactions.length
  }
}
