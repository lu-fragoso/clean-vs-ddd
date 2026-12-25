// As implementações dos repositórios de referência, sobre o seed em memória.
//
// Três classes num arquivo só, e isso é deliberado: as três são adaptadores de
// uma linha sobre o MESMO `SeedSource`, e separá-las em três arquivos de dez
// linhas daria ao leitor três vezes o mesmo parágrafo. O repositório de
// prescrição, que tem estado próprio e identidade a gerar, mora em arquivo
// separado.
//
// Elas são `async` sem ter nada para esperar. A assinatura é `Promise` por
// decisão de porta — ver `prescription-repository.ts` —, e cumpri-la aqui sem
// resmungar é o que faz a Task 5 trocar a implementação sem tocar na aplicação.
import type { DrugInteractionCatalogue } from '../domain/model/drug-interaction.ts'
import type { MedicationId, PatientId, PractitionerId } from '../domain/model/identifiers.ts'
import type { Medication } from '../domain/model/medication.ts'
import type { Patient } from '../domain/model/patient.ts'
import type { Practitioner } from '../domain/model/practitioner.ts'
import type { DrugInteractionRepository } from '../domain/repositories/drug-interaction-repository.ts'
import type { MedicationRepository } from '../domain/repositories/medication-repository.ts'
import type { PatientRepository } from '../domain/repositories/patient-repository.ts'
import type { PractitionerRepository } from '../domain/repositories/practitioner-repository.ts'
import type { SeedSource } from './seed-source.ts'

export class SeededPatientRepository implements PatientRepository {
  constructor(private readonly seed: SeedSource) {}

  async findById(id: PatientId): Promise<Patient | null> {
    return this.seed.patients.get(id) ?? null
  }
}

export class SeededPractitionerRepository implements PractitionerRepository {
  constructor(private readonly seed: SeedSource) {}

  async findById(id: PractitionerId): Promise<Practitioner | null> {
    return this.seed.practitioners.get(id) ?? null
  }
}

export class SeededMedicationRepository implements MedicationRepository {
  constructor(private readonly seed: SeedSource) {}

  /**
   * Devolve o que encontrou, na ordem em que foi pedido, sem buraco. Quem
   * compara pedido com encontrado é a camada de aplicação — é ela que sabe que
   * uma referência inexistente é pedido malformado e não recusa clínica.
   */
  async findAllByIds(ids: readonly MedicationId[]): Promise<readonly Medication[]> {
    const found: Medication[] = []
    for (const id of ids) {
      const medication = this.seed.medications.get(id)
      if (medication !== undefined) found.push(medication)
    }
    return found
  }
}

export class SeededDrugInteractionRepository implements DrugInteractionRepository {
  constructor(private readonly seed: SeedSource) {}

  async catalogue(): Promise<DrugInteractionCatalogue> {
    return this.seed.interactions
  }
}
