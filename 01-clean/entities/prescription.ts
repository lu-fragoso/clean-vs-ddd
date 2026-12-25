import type { ActiveIngredientId } from './active-ingredient.ts'
import type { Dosage } from './dosage.ts'
import type { Medication } from './medication.ts'
import type { Patient } from './patient.ts'
import type { Practitioner } from './practitioner.ts'
import type { PrescriptionDate } from './prescription-date.ts'
import type { SecondPrescriberAuthorization } from './second-prescriber-authorization.ts'
import type { SubstitutionRefusalReason } from './substitution-refusal-reason.ts'

export type PrescriptionId = string

export class PrescriptionItem {
  constructor(
    readonly medication: Medication,
    readonly dosage: Dosage,
    /**
     * A justificativa de não-substituição, quando houve uma.
     *
     * `null` É OBRIGATÓRIO E NÃO OPCIONAL: quem constrói um item diz, com
     * todas as letras, que não há justificativa. Um parâmetro opcional com
     * padrão deixaria qualquer ponto de construção perder a justificativa em
     * silêncio, e o item passaria a ser aceito ou recusado por R8 em função de
     * um argumento que alguém esqueceu de passar.
     *
     * Ela é dado DO ITEM e não da prescrição: dois itens da mesma receita
     * podem estar um dentro e outro fora do formulário.
     */
    readonly substitutionRefusalReason: SubstitutionRefusalReason | null,
  ) {}

  /** O predicado que R8 e R9 perguntam ao item. */
  hasSubstitutionRefusalReason(): boolean {
    return this.substitutionRefusalReason !== null
  }
}

/**
 * A prescrição emitida.
 *
 * O QUE ESTA CLASSE NÃO FAZ, dito de propósito: ela NÃO garante a própria
 * validade. É possível construir uma `Prescription` que viola R1 ou R2, e isso
 * não é esquecimento. Em Arquitetura Limpa a regra de empresa mora com a
 * entidade que tem o dado — `Patient.isAllergicTo`, `Medication.exceedsMaxDuration`,
 * `DrugInteractionIndex.findRejecting` —, e é o caso de uso que ORQUESTRA a
 * aplicação dessas regras antes de persistir. A fronteira que decide o que é
 * válido é o interactor, não o construtor.
 *
 * Quem conhece as duas abordagens vai reconhecer aqui o ponto em que elas
 * divergem de verdade; `docs/linguagem-ubiqua.md` mapeia as camadas das duas, e
 * `medicao/results.json` é onde a diferença vira número em vez de adjetivo.
 *
 * A MUDANÇA #1 ACRESCENTOU `authorization`, e ela entra como parâmetro OPCIONAL
 * com padrão `null`. A escolha está declarada porque ela tem consequência
 * medida: um sexto parâmetro obrigatório obrigaria a editar todos os pontos de
 * construção, inclusive os dos testes, e o replay da suíte da `baseline`
 * passaria a acusar quebras que falam da assinatura escolhida aqui e não da
 * arquitetura. Opcional é também a leitura correta do domínio — a imensa
 * maioria das prescrições não tem segundo prescritor.
 */
export class Prescription {
  constructor(
    readonly id: PrescriptionId,
    readonly patient: Patient,
    readonly prescriber: Practitioner,
    readonly issuedOn: PrescriptionDate,
    readonly items: readonly PrescriptionItem[],
    /** O dado novo da mudança #1. `null` quando ninguém autorizou. */
    readonly authorization: SecondPrescriberAuthorization | null = null,
  ) {}

  /** Os princípios ativos do conjunto, na ordem dos itens. É a entrada de R2. */
  activeIngredients(): readonly ActiveIngredientId[] {
    return this.items.map((item) => item.medication.activeIngredient)
  }

  /** Metade de R6: nenhuma prescrição com item controlado é renovável. */
  hasControlledItem(): boolean {
    return this.items.some((item) => item.medication.requiresControlledLicense())
  }
}
