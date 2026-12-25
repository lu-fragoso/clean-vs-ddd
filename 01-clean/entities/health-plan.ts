import type { ActiveIngredientId } from './active-ingredient.ts'

/**
 * O plano de saúde e o seu formulário.
 *
 * ELES SÃO REGRA DE EMPRESA, e por isso moram no anel de dentro. "Este
 * princípio ativo está coberto por este plano?" é uma pergunta que existiria
 * numa planilha, sem aplicação nenhuma em volta — é o critério da Arquitetura
 * Limpa para o que é entidade, e é o que separa esta classe de um DTO do
 * formulário que a operadora manda.
 *
 * O FORMULÁRIO NÃO É ATRIBUTO DO PACIENTE. `Patient` guarda `healthPlanId`, a
 * referência, e nada mais: a cobertura é fato do PLANO, dois pacientes do mesmo
 * plano a compartilham, e quem muda de plano não muda de alergia. Embutir um no
 * outro faria o modelo mentir sobre de quem é o dado.
 *
 * E ELE NÃO É ATRIBUTO DA PRESCRIÇÃO. O que a receita registra é o RESULTADO da
 * consulta — a justificativa, quando houve —, não a lista inteira de um plano
 * num dado dia. O formulário entra nas regras como dado de referência, pelo
 * mesmo caminho que o índice de interações: resolvido pelo caso de uso e
 * entregue a `PrescriptionRules`.
 */
export type HealthPlanId = string

export class HealthPlanFormulary {
  private readonly covered: ReadonlySet<ActiveIngredientId>

  constructor(
    readonly healthPlanId: HealthPlanId,
    covered: readonly ActiveIngredientId[],
  ) {
    this.covered = new Set(covered)
  }

  /**
   * O formulário de um plano que não tem formulário cadastrado.
   *
   * A DECISÃO ESTÁ AQUI, COM NOME, em vez de num `?? []` na camada que por
   * acaso descobre a ausência. O requisito manda tratar plano sem formulário
   * como formulário vazio — portanto TUDO exige justificativa —, e isso é
   * regra de empresa com consequência clínica, não um valor padrão de
   * conveniência.
   */
  static empty(healthPlanId: HealthPlanId): HealthPlanFormulary {
    return new HealthPlanFormulary(healthPlanId, [])
  }

  /** O predicado de R8 e de R9. Por princípio ativo, nunca por marca. */
  covers(ingredient: ActiveIngredientId): boolean {
    return this.covered.has(ingredient)
  }

  get coveredCount(): number {
    return this.covered.size
  }
}
