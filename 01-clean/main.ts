// O bootstrap do `01-clean`, na porta 3100.
//
// Este é o anel mais externo: é a única parte do `01-clean` que sabe que existe
// um servidor HTTP. `medicao/metrics/layers.ts` classifica `main.ts` como
// `infrastructure` justamente por isso, e `.dependency-cruiser.js` o trata
// igual nas regras de direção.
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { CLEAN_PORT } from './infrastructure/configuration.ts'
import { CleanModule } from './infrastructure/clean.module.ts'

async function bootstrap(): Promise<void> {
  const application = await NestFactory.create(CleanModule)
  await application.listen(CLEAN_PORT)
  process.stdout.write(`01-clean listening on http://localhost:${CLEAN_PORT}\n`)
}

void bootstrap()
