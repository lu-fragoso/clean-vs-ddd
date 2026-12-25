import type { Practitioner, PractitionerId } from '../../entities/practitioner.ts'

export interface PractitionerRepository {
  findById(id: PractitionerId): Promise<Practitioner | null>
}
