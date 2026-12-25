import { Crm } from '../../entities/crm.ts'
import { Practitioner, type PractitionerId } from '../../entities/practitioner.ts'
import type { PractitionerRepository } from '../../usecases/ports/practitioner-repository.ts'
import type { SeedPractitioner } from '../seed-data.ts'

export class InMemoryPractitionerRepository implements PractitionerRepository {
  private readonly practitioners: ReadonlyMap<PractitionerId, Practitioner>

  constructor(rows: readonly SeedPractitioner[]) {
    // `Crm.parse` roda AQUI, na tradução, e não no caso de uso: um CRM mal
    // formado no seed é um defeito do dado de entrada e aparece na subida, não
    // na décima prescrição.
    this.practitioners = new Map(
      rows.map((row) => [
        row.id,
        new Practitioner(row.id, row.name, Crm.parse(row.crm), row.controlledLicense),
      ]),
    )
  }

  async findById(id: PractitionerId): Promise<Practitioner | null> {
    return this.practitioners.get(id) ?? null
  }
}
