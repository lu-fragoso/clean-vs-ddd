// O bootstrap do `01-clean`, na porta 3100.
//
// Este é o anel mais externo: é a única parte do `01-clean` que sabe que existe
// um servidor HTTP. `medicao/metrics/layers.ts` classifica `main.ts` como
// `infrastructure` justamente por isso, e `.dependency-cruiser.js` o trata
// igual nas regras de direção.
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { CLEAN_PORT, repositoryKind } from './infrastructure/configuration.ts'
import { CleanModule } from './infrastructure/clean.module.ts'
import { applySchema } from './infrastructure/postgres/apply-schema.ts'
import { postgresPool } from './infrastructure/postgres/pool.ts'

/**
 * O ESQUEMA É APLICADO AQUI, ANTES do `listen`, e não na primeira consulta.
 *
 * Aplicar na primeira consulta faria a primeira requisição pagar a criação das
 * tabelas e — o que importa mais — faria um banco inacessível aparecer como
 * erro 500 de uma prescrição em vez de como falha de subida. Aqui um banco
 * fora do ar derruba o processo, que é o modo de falha legível.
 *
 * `applySchema` é idempotente: todo comando de `schema.sql` é `IF NOT EXISTS`,
 * e subir duas vezes contra o mesmo volume não é diferente de subir uma.
 */
async function bootstrap(): Promise<void> {
  if (repositoryKind() === 'postgres') {
    await applySchema(postgresPool())
    process.stdout.write('01-clean: postgres schema applied\n')
  }

  const application = await NestFactory.create(CleanModule)
  await application.listen(CLEAN_PORT)
  process.stdout.write(
    `01-clean listening on http://localhost:${CLEAN_PORT} (repository: ${repositoryKind()})\n`,
  )
}

void bootstrap()
