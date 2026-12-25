import { Patient, type PatientId } from '../../entities/patient.ts'
import type { PatientRepository } from '../../usecases/ports/patient-repository.ts'
import type { SeedPatient } from '../seed-data.ts'

/**
 * A implementação da *port*, traduzindo o formato do seed para a entidade. A
 * seta de dependência aponta para dentro: este arquivo conhece a interface, a
 * interface não conhece este arquivo.
 */
export class InMemoryPatientRepository implements PatientRepository {
  private readonly patients: ReadonlyMap<PatientId, Patient>

  constructor(rows: readonly SeedPatient[]) {
    this.patients = new Map(
      rows.map((row) => [
        row.id,
        new Patient(row.id, row.name, [...row.allergies], row.healthPlanId),
      ]),
    )
  }

  async findById(id: PatientId): Promise<Patient | null> {
    return this.patients.get(id) ?? null
  }
}
