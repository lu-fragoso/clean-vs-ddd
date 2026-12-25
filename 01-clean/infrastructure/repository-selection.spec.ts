// A ESCOLHA DA IMPLEMENTAÇÃO, testada SEM BANCO NENHUM.
//
// Este spec existe por causa de um buraco específico: o spec de integração do
// Postgres é pulado quando `REPOSITORY` não está setada, e um repositório onde
// a única prova da troca é um teste pulado não provou nada. A seleção é a
// metade que pode ser verificada sempre, e é verificada sempre.
//
// Ela é verificável sem banco porque `new Pool(...)` do `pg` é PREGUIÇOSO: ele
// não abre socket nenhum até a primeira consulta. Construir o repositório de
// Postgres aqui é barato e não toca a rede — foi conferido rodando este
// arquivo com o banco desligado.
import { afterAll, describe, expect, it } from 'vitest'
import { InMemoryPrescriptionRepository } from '../adapters/in-memory/in-memory-prescription-repository.ts'
import { SequentialIdentifierGenerator } from '../adapters/sequential-identifier-generator.ts'
import { UnknownRepositoryKindError, repositoryKind } from './configuration.ts'
import { closePostgresPool } from './postgres/pool.ts'
import { PostgresIdentifierGenerator } from './postgres/postgres-identifier-generator.ts'
import { PostgresPrescriptionRepository } from './postgres/postgres-prescription-repository.ts'
import { createIdentifierGenerator, createPrescriptionRepository } from './repository-selection.ts'
import type { MedicationRepository } from '../usecases/ports/medication-repository.ts'
import type { PatientRepository } from '../usecases/ports/patient-repository.ts'
import type { PractitionerRepository } from '../usecases/ports/practitioner-repository.ts'

const references = {
  patients: { findById: async () => null } as unknown as PatientRepository,
  medications: { findById: async () => null } as unknown as MedicationRepository,
  practitioners: { findById: async () => null } as unknown as PractitionerRepository,
}

afterAll(async () => {
  // O pool do processo pode ter sido criado pelo caso do Postgres. Fechá-lo é
  // o que impede o vitest de ficar pendurado esperando um socket que nunca
  // chegou a abrir.
  await closePostgresPool()
})

describe('choosing the prescription repository', () => {
  it('defaults to memory when REPOSITORY is absent', () => {
    expect(repositoryKind({})).toBe('memory')
    expect(createPrescriptionRepository(references, {})).toBeInstanceOf(
      InMemoryPrescriptionRepository,
    )
    expect(createIdentifierGenerator({})).toBeInstanceOf(SequentialIdentifierGenerator)
  })

  it('defaults to memory when REPOSITORY is set to the empty string', () => {
    // `REPOSITORY=` num compose ou num shell chega como string vazia, não como
    // ausente. Sem este caso o padrão teria um buraco do tamanho de um sinal
    // de igual perdido.
    expect(repositoryKind({ REPOSITORY: '' })).toBe('memory')
  })

  it('selects the Postgres implementations when REPOSITORY is postgres', () => {
    expect(createPrescriptionRepository(references, { REPOSITORY: 'postgres' })).toBeInstanceOf(
      PostgresPrescriptionRepository,
    )
    expect(createIdentifierGenerator({ REPOSITORY: 'postgres' })).toBeInstanceOf(
      PostgresIdentifierGenerator,
    )
  })

  it('refuses an unknown REPOSITORY instead of falling back to memory', () => {
    // A QUEBRA CONSTRUÍDA. Um `postgre` digitado errado caindo em memória faria
    // o serviço subir, responder 201 e não persistir nada — a falha só
    // apareceria no dia em que alguém procurasse a linha no banco.
    expect(() => repositoryKind({ REPOSITORY: 'postgre' })).toThrow(UnknownRepositoryKindError)
    expect(() => createPrescriptionRepository(references, { REPOSITORY: 'Postgres' })).toThrow(
      UnknownRepositoryKindError,
    )
  })
})
