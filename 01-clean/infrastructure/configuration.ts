import { resolve } from 'node:path'

/**
 * A porta do `01-clean`. A do `02-ddd` é a 3200, e nenhuma das duas colide com
 * as 3000–3030 do `api-styles-lab`, para que os dois repositórios possam subir
 * ao mesmo tempo.
 */
export const CLEAN_PORT = 3100

/**
 * Onde o seed é lido.
 *
 * O caminho padrão é relativo ao diretório de trabalho e não ao deste arquivo,
 * de propósito: `fixtures/seed.json` é dado do REPOSITÓRIO, compartilhado com o
 * `02-ddd`, e não um recurso embutido nesta arquitetura. A variável de ambiente
 * existe para o docker-compose da Task 5.
 */
export function seedFilePath(environment: NodeJS.ProcessEnv = process.env): string {
  return resolve(environment['SEED_FILE'] ?? 'fixtures/seed.json')
}

/**
 * Qual implementação da *port* de prescrição o anel de fora instancia.
 *
 * MEMÓRIA É O PADRÃO, e isso é uma decisão de método e não de conveniência: a
 * suíte inteira continua rodando sem banco nenhum, e o Postgres existe neste
 * repositório por UM motivo — ser a coisa que se troca na Task 5. Quem quiser
 * a troca pede por ela: `REPOSITORY=postgres`.
 *
 * Um valor desconhecido FALHA em vez de cair no padrão. `REPOSITORY=postgre`
 * caindo silenciosamente em memória é a classe de erro que este repositório
 * mais desconfia: o serviço sobe, responde 201 e não persiste nada, e a falha
 * só aparece no dia em que alguém procura a linha no banco.
 */
export type RepositoryKind = 'memory' | 'postgres'

export class UnknownRepositoryKindError extends Error {
  constructor(readonly value: string) {
    super(`REPOSITORY must be "memory" or "postgres", and "${value}" is neither`)
    this.name = 'UnknownRepositoryKindError'
  }
}

export function repositoryKind(environment: NodeJS.ProcessEnv = process.env): RepositoryKind {
  const raw = environment['REPOSITORY']
  if (raw === undefined || raw === '') return 'memory'
  if (raw === 'memory' || raw === 'postgres') return raw
  throw new UnknownRepositoryKindError(raw)
}

/** Os dados de conexão, lidos do ambiente e nunca de um arquivo versionado. */
export interface PostgresSettings {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
}

/**
 * A porta PADRÃO é a 5433, que é a do HOST no `docker-compose.yml` — 5432
 * dentro da rede do compose, 5433 publicada, para não colidir com um Postgres
 * instalado na máquina. O padrão serve a quem roda o spec de integração de
 * fora do compose; dentro dele, `POSTGRES_HOST` e `POSTGRES_PORT` vêm do
 * serviço.
 */
export function postgresSettings(
  environment: NodeJS.ProcessEnv = process.env,
): PostgresSettings {
  return {
    host: environment['POSTGRES_HOST'] ?? 'localhost',
    port: Number(environment['POSTGRES_PORT'] ?? '5433'),
    user: environment['POSTGRES_USER'] ?? 'prescriptions',
    password: environment['POSTGRES_PASSWORD'] ?? 'prescriptions',
    database: environment['POSTGRES_DATABASE'] ?? 'prescriptions',
  }
}
