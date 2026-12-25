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
import { PrescriptionModule } from './service/prescription-module.ts'

const PORT = 3200

async function bootstrap(): Promise<void> {
  const application = await NestFactory.create(PrescriptionModule)
  await application.listen(PORT)
  process.stdout.write(`02-ddd listening on http://localhost:${PORT}\n`)
}

void bootstrap()
