import type { Medication, MedicationId } from '../../entities/medication.ts'

export interface MedicationRepository {
  findById(id: MedicationId): Promise<Medication | null>
}
