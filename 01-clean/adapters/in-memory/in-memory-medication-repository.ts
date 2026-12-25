import { Medication, type MedicationId } from '../../entities/medication.ts'
import type { MedicationRepository } from '../../usecases/ports/medication-repository.ts'
import type { SeedMedication } from '../seed-data.ts'

export class InMemoryMedicationRepository implements MedicationRepository {
  private readonly medications: ReadonlyMap<MedicationId, Medication>

  constructor(rows: readonly SeedMedication[]) {
    this.medications = new Map(
      rows.map((row) => [
        row.id,
        new Medication(
          row.id,
          row.name,
          row.activeIngredient,
          row.controlled,
          row.maxDailyDose,
          row.unit,
          row.maxDurationDays,
        ),
      ]),
    )
  }

  async findById(id: MedicationId): Promise<Medication | null> {
    return this.medications.get(id) ?? null
  }
}
