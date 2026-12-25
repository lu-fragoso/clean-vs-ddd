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
