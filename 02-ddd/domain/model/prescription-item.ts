// Item da prescrição: medicamento prescrito mais a sua posologia.
//
// Ele vive DENTRO do agregado e não existe sozinho — é o que o glossário diz e
// é o que esta classe faz valer. Não há `PrescriptionItemRepository`, não há
// como buscá-lo por identidade e não há caminho que o ponha num lugar onde a
// prescrição não esteja.
//
// R3 E R5 SÃO VERIFICADAS AQUI, e isso é deliberado: as duas são sobre UM item
// contra os limites do SEU medicamento. Pô-las na raiz faria a raiz iterar
// sobre os itens perguntando coisas que cada item sabe responder — o modelo
// anêmico com um laço em volta. A raiz guarda as invariantes que são sobre o
// CONJUNTO (R2) ou sobre a relação do conjunto com o paciente e o prescritor
// (R1 e R4); o item guarda as que são sobre ele mesmo.
//
// `PrescriptionItem.of` ser público não abre buraco nenhum: ele próprio recusa
// construir um item inválido, então não existe item inválido para pôr dentro de
// uma prescrição.
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import type { Dosage } from './dosage.ts'
import type { ActiveIngredientId, MedicationId } from './identifiers.ts'
import type { PrescribedMedication } from './prescribed-medication.ts'
import type { SubstitutionRefusalReason } from './substitution-refusal-reason.ts'

export class PrescriptionItem {
  private constructor(
    readonly medication: PrescribedMedication,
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

  static of(
    medication: PrescribedMedication,
    dosage: Dosage,
    substitutionRefusalReason: SubstitutionRefusalReason | null,
  ): PrescriptionItem {
    // R3 — duração acima da máxima do medicamento. No limite exato, aceita.
    if (!medication.allowsDuration(dosage)) {
      throw PrescriptionRejected.maxDurationExceeded(
        medication.medicationId,
        dosage.durationDays,
        medication.maxDurationDays,
      )
    }
    // R5 — `amount × frequencyPerDay` acima da dose diária máxima. No limite
    // exato, aceita.
    if (!medication.allowsDailyDose(dosage)) {
      throw PrescriptionRejected.dailyDoseExceeded(
        medication.medicationId,
        dosage.dailyDose,
        medication.maxDailyDose,
      )
    }
    return new PrescriptionItem(medication, dosage, substitutionRefusalReason)
  }

  /**
   * Se o item traz justificativa. R8 e R9 perguntam isto.
   *
   * As duas regras são avaliadas na RAIZ e não aqui, porque as duas comparam o
   * item com o formulário do plano — um fato que o item não tem como carregar
   * consigo. O item responde o que ele sabe: se há justificativa, e qual é o
   * princípio ativo.
   */
  get hasSubstitutionRefusalReason(): boolean {
    return this.substitutionRefusalReason !== null
  }

  get medicationId(): MedicationId {
    return this.medication.medicationId
  }

  get activeIngredient(): ActiveIngredientId {
    return this.medication.activeIngredient
  }

  get isControlled(): boolean {
    return this.medication.controlled
  }
}
