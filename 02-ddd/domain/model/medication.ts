// Medicamento: raiz de agregado própria, com `MedicationRepository` próprio.
//
// Ele não é parte do agregado `Prescription` — tem ciclo de vida e identidade
// independentes, e é referenciado de lá por VALOR, através de
// `PrescribedMedication`. `asPrescribed()` é o único caminho para essa cópia, e
// ele mora aqui, no agregado que é dono dos dados, e não na camada de aplicação
// que por acaso precisa dela.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { ActiveIngredientId, MedicationId } from './identifiers.ts'
import { PrescribedMedication } from './prescribed-medication.ts'

export interface MedicationAttributes {
  readonly id: MedicationId
  readonly name: string
  readonly activeIngredient: ActiveIngredientId
  readonly controlled: boolean
  readonly maxDailyDose: number
  readonly maxDurationDays: number
  readonly unit: string
}

export class Medication {
  private constructor(
    readonly id: MedicationId,
    readonly name: string,
    readonly activeIngredient: ActiveIngredientId,
    readonly controlled: boolean,
    private readonly maxDailyDose: number,
    private readonly maxDurationDays: number,
    private readonly unit: string,
  ) {}

  static register(attributes: MedicationAttributes): Medication {
    if (!(attributes.maxDailyDose > 0)) {
      throw new InvariantViolation(`${attributes.id} has a maximum daily dose that is not a dose`)
    }
    if (!Number.isInteger(attributes.maxDurationDays) || attributes.maxDurationDays < 1) {
      throw new InvariantViolation(`${attributes.id} has a maximum duration that is not a duration`)
    }
    return new Medication(
      attributes.id,
      attributes.name,
      attributes.activeIngredient,
      attributes.controlled,
      attributes.maxDailyDose,
      attributes.maxDurationDays,
      attributes.unit,
    )
  }

  /** A cópia por valor que entra no item da prescrição. */
  asPrescribed(): PrescribedMedication {
    return new PrescribedMedication({
      medicationId: this.id,
      activeIngredient: this.activeIngredient,
      controlled: this.controlled,
      maxDailyDose: this.maxDailyDose,
      maxDurationDays: this.maxDurationDays,
      unit: this.unit,
    })
  }
}
