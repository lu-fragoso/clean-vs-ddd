// A ESCOLHA DA IMPLEMENTAÇÃO, testada SEM BANCO NENHUM.
//
// Este spec existe por causa de um buraco específico: o spec de integração do
// Postgres é pulado quando `REPOSITORY` não está setada, e um repositório onde
// a única prova da troca é um teste pulado não provou nada. A seleção é a
// metade que pode ser verificada sempre, e é verificada sempre.
//
// Ela é verificável sem banco porque `new Pool(...)` do `pg` é PREGUIÇOSO: ele
// não abre socket nenhum até a primeira consulta.
import { afterAll, describe, expect, it } from 'vitest'
import { UnknownRepositoryKindError, repositoryKind } from './configuration.ts'
import { InMemoryPrescriptionRepository } from './in-memory-prescription-repository.ts'
import { closePostgresPool } from './postgres/pool.ts'
import { PostgresPrescriptionRepository } from './postgres/postgres-prescription-repository.ts'
import { createPrescriptionRepository } from './prescription-repository-factory.ts'

afterAll(async () => {
  await closePostgresPool()
})

describe('choosing the prescription repository', () => {
  it('defaults to memory when REPOSITORY is absent', () => {
    expect(repositoryKind({})).toBe('memory')
    expect(createPrescriptionRepository({})).toBeInstanceOf(InMemoryPrescriptionRepository)
  })

  it('defaults to memory when REPOSITORY is set to the empty string', () => {
    // `REPOSITORY=` num compose ou num shell chega como string vazia, não como
    // ausente. Sem este caso o padrão teria um buraco do tamanho de um sinal
    // de igual perdido.
    expect(repositoryKind({ REPOSITORY: '' })).toBe('memory')
  })

  it('selects the Postgres implementation when REPOSITORY is postgres', () => {
    expect(createPrescriptionRepository({ REPOSITORY: 'postgres' })).toBeInstanceOf(
      PostgresPrescriptionRepository,
    )
  })

  it('refuses an unknown REPOSITORY instead of falling back to memory', () => {
    // A QUEBRA CONSTRUÍDA. Um `postgre` digitado errado caindo em memória faria
    // o serviço subir, responder 201 e não persistir nada — a falha só
    // apareceria no dia em que alguém procurasse a linha no banco.
    expect(() => repositoryKind({ REPOSITORY: 'postgre' })).toThrow(UnknownRepositoryKindError)
    expect(() => createPrescriptionRepository({ REPOSITORY: 'Postgres' })).toThrow(
      UnknownRepositoryKindError,
    )
  })
})
