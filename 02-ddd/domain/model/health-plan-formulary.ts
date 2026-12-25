// O formulário do plano de saúde: o conjunto de princípios ativos que um plano
// cobre.
//
// ELE É OBJETO DE VALOR E NÃO RAIZ DE AGREGADO, e a escolha é o ponto desta
// mudança. O formulário é dado de um TERCEIRO — a operadora —, consultado no
// momento da emissão. Ele não tem ciclo de vida dentro deste sistema, não é
// alterado por ele e não é dono de nada; o que ele tem é uma pergunta:
// "este princípio ativo está coberto?".
//
// POR QUE ELE NÃO MORA DENTRO DE `Patient`. Seria o atalho barato: `Patient`
// já carrega as alergias, e carregar o formulário junto deixaria
// `Prescription.issue` sem mais um colaborador. Mas alergia é fato DO
// paciente e cobertura é fato DO PLANO: dois pacientes do mesmo plano
// compartilham o formulário, e um paciente que muda de plano não muda de
// alergia. Embutir um no outro faria o modelo mentir sobre de quem é o dado, e
// a primeira pergunta de operadora ("quem mais está neste plano?") não teria
// onde ser feita.
//
// POR QUE ELE TAMBÉM NÃO ENTRA NO AGREGADO `Prescription`. Porque a cobertura
// é avaliada NA EMISSÃO e o que a receita registra é o resultado dela — a
// justificativa, quando houve —, não a lista inteira de um plano num dado dia.
// Copiar o formulário para dentro da prescrição, como se faz com
// `PrescribedMedication`, guardaria centenas de princípios ativos para
// responder a uma pergunta já respondida.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { ActiveIngredientId, HealthPlanId } from './identifiers.ts'

export class HealthPlanFormulary {
  private readonly covered: ReadonlySet<ActiveIngredientId>

  private constructor(
    readonly healthPlanId: HealthPlanId,
    covered: readonly ActiveIngredientId[],
  ) {
    this.covered = new Set(covered)
  }

  static of(
    healthPlanId: HealthPlanId,
    covered: readonly ActiveIngredientId[],
  ): HealthPlanFormulary {
    if (!Array.isArray(covered)) {
      throw new InvariantViolation(
        `the formulary of ${healthPlanId} must be a list of active ingredients`,
      )
    }
    return new HealthPlanFormulary(healthPlanId, covered)
  }

  /**
   * O formulário de um plano que não tem formulário cadastrado.
   *
   * A DECISÃO ESTÁ AQUI, COM NOME, em vez de num `?? new Set()` na camada que
   * por acaso descobre a ausência. O requisito diz que um plano sem formulário
   * cadastrado é tratado como formulário vazio — portanto TUDO exige
   * justificativa —, e isso é uma regra de domínio com consequência clínica,
   * não um valor padrão de conveniência. Quem a lê neste nome sabe que ela foi
   * decidida; quem a encontrasse num `??` acharia que ninguém pensou nela.
   */
  static empty(healthPlanId: HealthPlanId): HealthPlanFormulary {
    return new HealthPlanFormulary(healthPlanId, [])
  }

  covers(ingredient: ActiveIngredientId): boolean {
    return this.covered.has(ingredient)
  }

  get coveredCount(): number {
    return this.covered.size
  }
}
