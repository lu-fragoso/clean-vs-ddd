// O medicamento COMO PRESCRITO: a cópia imutável dos limites do medicamento no
// momento da emissão, gravada dentro do item da prescrição.
//
// POR QUE UMA CÓPIA E NÃO UMA REFERÊNCIA AO AGREGADO `Medication`. Duas razões,
// e as duas são de domínio:
//
//   1. Uma receita emitida registra o que foi prescrito. Se amanhã a dose
//      diária máxima da metformina mudar, a receita de ontem continua sendo o
//      que foi prescrito ontem — e uma referência viva reescreveria o passado.
//   2. É o que torna o agregado SUFICIENTE. R3, R5 e a metade controlada de R6
//      são respondidas de dentro de `Prescription`, sem buscar nada: a
//      invariante não depende de o chamador lembrar de carregar o catálogo de
//      medicamentos de novo.
//
// É o padrão que o DDD chama de referência por valor entre agregados, e a
// alternativa — guardar só o `medicationId` — empurraria R3 e R5 para fora do
// agregado, que é exatamente onde este repositório está dizendo que elas não
// devem morar.
import type { ActiveIngredientId, MedicationId } from './identifiers.ts'
import type { Dosage } from './dosage.ts'

export interface PrescribedMedicationAttributes {
  readonly medicationId: MedicationId
  readonly activeIngredient: ActiveIngredientId
  readonly controlled: boolean
  readonly maxDailyDose: number
  readonly maxDurationDays: number
  readonly unit: string
}

export class PrescribedMedication {
  readonly medicationId: MedicationId
  readonly activeIngredient: ActiveIngredientId
  readonly controlled: boolean
  readonly maxDailyDose: number
  readonly maxDurationDays: number
  readonly unit: string

  constructor(attributes: PrescribedMedicationAttributes) {
    this.medicationId = attributes.medicationId
    this.activeIngredient = attributes.activeIngredient
    this.controlled = attributes.controlled
    this.maxDailyDose = attributes.maxDailyDose
    this.maxDurationDays = attributes.maxDurationDays
    this.unit = attributes.unit
  }

  /** R3: recusa quando `durationDays > maxDurationDays`. No limite, aceita. */
  allowsDuration(dosage: Dosage): boolean {
    return dosage.durationDays <= this.maxDurationDays
  }

  /** R5: recusa quando `amount × frequencyPerDay > maxDailyDose`. No limite, aceita. */
  allowsDailyDose(dosage: Dosage): boolean {
    return dosage.dailyDose <= this.maxDailyDose
  }
}
