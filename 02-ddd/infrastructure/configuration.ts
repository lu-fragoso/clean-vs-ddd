// A configuração da camada de apoio: qual persistência e onde ela está.
//
// Ela mora em `infrastructure/` e não em `service/` porque é a infraestrutura
// que é configurada. A borda não precisa saber que existe um banco; ela pede
// um `PrescriptionRepository` e recebe um.
//
// MEMÓRIA É O PADRÃO, e isso é decisão de método e não de conveniência: a
// suíte inteira continua rodando sem banco nenhum, e o Postgres existe neste
// repositório por UM motivo — ser a coisa que se troca na Task 5. Quem quiser
// a troca pede por ela: `REPOSITORY=postgres`.

/**
 * Um valor desconhecido FALHA em vez de cair no padrão. `REPOSITORY=postgre`
 * caindo silenciosamente em memória é a classe de erro de que este repositório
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
export function postgresSettings(environment: NodeJS.ProcessEnv = process.env): PostgresSettings {
  return {
    host: environment['POSTGRES_HOST'] ?? 'localhost',
    port: Number(environment['POSTGRES_PORT'] ?? '5433'),
    user: environment['POSTGRES_USER'] ?? 'prescriptions',
    password: environment['POSTGRES_PASSWORD'] ?? 'prescriptions',
    database: environment['POSTGRES_DATABASE'] ?? 'prescriptions',
  }
}
