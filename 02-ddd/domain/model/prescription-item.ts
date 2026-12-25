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

export class PrescriptionItem {
  private constructor(
    readonly medication: PrescribedMedication,
    readonly dosage: Dosage,
  ) {}

  static of(medication: PrescribedMedication, dosage: Dosage): PrescriptionItem {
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
    return new PrescriptionItem(medication, dosage)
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
