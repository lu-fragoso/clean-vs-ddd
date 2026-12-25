// A ESCOLHA DA IMPLEMENTAÇÃO, num lugar só.
//
// `REPOSITORY=memory|postgres`, com memória como padrão. A decisão mora no
// anel MAIS EXTERNO porque é a única parte do sistema que pode conhecer as
// duas implementações ao mesmo tempo — e porque é literalmente o que a
// Arquitetura Limpa promete: trocar a persistência é mudar uma fábrica.
//
// O MOTIVO DE ELA NÃO MORAR DENTRO DO `clean.module.ts`: aqui ela é exercível
// sem subir o Nest, e por isso tem teste próprio
// (`repository-selection.spec.ts`), inclusive o da recusa de um valor
// desconhecido. Uma decisão enterrada num decorator só é verificável subindo o
// contêiner inteiro.
import { InMemoryPrescriptionRepository } from '../adapters/in-memory/in-memory-prescription-repository.ts'
import { SequentialIdentifierGenerator } from '../adapters/sequential-identifier-generator.ts'
import type { IdentifierGenerator } from '../usecases/ports/identifier-generator.ts'
import type { MedicationRepository } from '../usecases/ports/medication-repository.ts'
import type { PatientRepository } from '../usecases/ports/patient-repository.ts'
import type { PractitionerRepository } from '../usecases/ports/practitioner-repository.ts'
import type { PrescriptionRepository } from '../usecases/ports/prescription-repository.ts'
import { repositoryKind } from './configuration.ts'
import { postgresPool } from './postgres/pool.ts'
import { PostgresIdentifierGenerator } from './postgres/postgres-identifier-generator.ts'
import { PostgresPrescriptionRepository } from './postgres/postgres-prescription-repository.ts'

/**
 * Os repositórios de referência de que a reidratação precisa.
 *
 * A implementação em memória não precisa de nenhum deles, e recebê-los mesmo
 * assim é deliberado: a assinatura da fábrica é a mesma nas duas pontas, então
 * trocar de implementação não muda quem chama. Uma fábrica com duas aridades
 * empurraria a escolha para o chamador, que é exatamente de onde ela saiu.
 */
export interface ReferenceRepositories {
  readonly patients: PatientRepository
  readonly medications: MedicationRepository
  readonly practitioners: PractitionerRepository
}

export function createPrescriptionRepository(
  references: ReferenceRepositories,
  environment: NodeJS.ProcessEnv = process.env,
): PrescriptionRepository {
  if (repositoryKind(environment) === 'memory') return new InMemoryPrescriptionRepository()
  return new PostgresPrescriptionRepository(
    postgresPool(),
    references.patients,
    references.medications,
    references.practitioners,
  )
}

/**
 * A identidade troca JUNTO com o repositório, e não por simetria: a sequência
 * em memória reinicia em 1 a cada processo, e isso colidiria com a chave
 * primária na segunda subida contra um banco que guarda o que foi gravado na
 * primeira.
 */
export function createIdentifierGenerator(
  environment: NodeJS.ProcessEnv = process.env,
): IdentifierGenerator {
  if (repositoryKind(environment) === 'memory') return new SequentialIdentifierGenerator()
  return new PostgresIdentifierGenerator(postgresPool())
}
