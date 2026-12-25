// O bootstrap do `02-ddd`, na porta 3200.
//
// 3100 é o `01-clean`, 3200 é este, e nenhuma das duas colide com as 3000–3030
// do `api-styles-lab` — os dois repositórios sobem ao mesmo tempo de propósito.
//
// `main.ts` é a RAIZ DE COMPOSIÇÃO e não pertence a camada nenhuma. O
// classificador de camadas (`medicao/metrics/layers.ts`) o conta como
// infraestrutura, porque é onde o framework amarra tudo e porque deixá-lo sem
// camada faria o guarda `filesUnclassified` acusar um arquivo que a estrutura
// do plano manda existir. As regras do depcruise, que são sobre CAMINHO, não o
// incluem na origem de nenhuma regra de direção: é daqui que o módulo da borda
// é levantado.
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import { repositoryKind } from './infrastructure/configuration.ts'
import { applySchema } from './infrastructure/postgres/apply-schema.ts'
import { postgresPool } from './infrastructure/postgres/pool.ts'
import { PrescriptionModule } from './service/prescription-module.ts'

const PORT = 3200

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
    process.stdout.write('02-ddd: postgres schema applied\n')
  }

  const application = await NestFactory.create(PrescriptionModule)
  await application.listen(PORT)
  process.stdout.write(
    `02-ddd listening on http://localhost:${PORT} (repository: ${repositoryKind()})\n`,
  )
}

void bootstrap()
