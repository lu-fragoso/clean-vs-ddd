// O POOL DE CONEXÕES, e o único lugar do `01-clean` que importa `pg`.
//
// DRIVER CRU, SEM ORM, e a escolha está declarada no `medicao/README.md` com o
// motivo: um ORM com decorator na entidade poria anotação de persistência
// dentro do domínio, que é exatamente a violação de ignorância de persistência
// que o DDD nomeia — e que `ddd-no-orm-in-domain` proíbe do outro lado. O
// driver cru evita isso nos dois lados igualmente. Ele também muda o resultado
// da medição em relação a quem escolhesse TypeORM, e o leitor tem direito de
// saber disso.
//
// `pg` mora em `infrastructure/`, o anel MAIS EXTERNO, pelo mesmo motivo que
// `node:fs` mora em `seed-file-reader.ts`: driver é driver.
import { Pool } from 'pg'
import { postgresSettings, type PostgresSettings } from '../configuration.ts'

let shared: Pool | null = null

/**
 * O pool do processo, criado na primeira chamada.
 *
 * Um pool por processo e não um por repositório: `PostgresPrescriptionRepository`
 * e `PostgresIdentifierGenerator` falam com o mesmo banco, e dois pools
 * dobrariam as conexões sem dobrar nada de útil.
 */
export function postgresPool(settings: PostgresSettings = postgresSettings()): Pool {
  shared ??= new Pool({
    host: settings.host,
    port: settings.port,
    user: settings.user,
    password: settings.password,
    database: settings.database,
    // Um banco que não responde tem de falhar ALTO. Sem este teto, uma
    // configuração errada deixa o processo pendurado para sempre e a falha
    // parece lentidão.
    connectionTimeoutMillis: 10_000,
  })
  return shared
}

/**
 * Fecha o pool do processo, se houver.
 *
 * Existe para o spec de integração: o vitest não termina enquanto houver
 * socket aberto, e um teste que "passa" mas não devolve o terminal é um teste
 * que alguém vai acabar desligando.
 */
export async function closePostgresPool(): Promise<void> {
  if (shared === null) return
  const pool = shared
  shared = null
  await pool.end()
}
