// A ESCOLHA DA IMPLEMENTAÇÃO, num lugar só.
//
// `REPOSITORY=memory|postgres`, com memória como padrão.
//
// POR QUE ELA MORA AQUI E NÃO NO MÓDULO DO NEST. O módulo é a composição e
// vive em `service/`, a borda — é o que `ddd-service-is-the-edge` impõe e o
// cabeçalho de `prescription-module.ts` justifica. Se a decisão morasse lá, a
// troca de infraestrutura teria de ser escrita na camada de borda, e a borda
// passaria a conhecer `pg`. Com a fábrica aqui, a borda chama uma função da
// camada de apoio e continua sem saber que existe um banco.
//
// O QUE ISSO NÃO EVITOU, e o número publicado diz: `prescription-module.ts`
// MUDOU mesmo assim, porque alguém tem de chamar a fábrica. Uma linha, na
// camada `service/`, que é a camada que esta arquitetura escolheu para a
// composição. Ver `infraSwap.ddd.outsideInfraFiles` em
// `medicao/results.json`.
import { InMemoryPrescriptionRepository } from './in-memory-prescription-repository.ts'
import { repositoryKind } from './configuration.ts'
import { postgresPool } from './postgres/pool.ts'
import { PostgresPrescriptionRepository } from './postgres/postgres-prescription-repository.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'

export function createPrescriptionRepository(
  environment: NodeJS.ProcessEnv = process.env,
): PrescriptionRepository {
  if (repositoryKind(environment) === 'memory') return new InMemoryPrescriptionRepository()
  return new PostgresPrescriptionRepository(postgresPool())
}
