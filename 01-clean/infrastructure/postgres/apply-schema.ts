// A aplicação do esquema, idempotente, na subida.
//
// SEM FRAMEWORK DE MIGRAÇÃO, e isso é um corte declarado do plano: migração
// não é o assunto desta medição. O arquivo `schema.sql` é versionado, todo
// comando dele é `IF NOT EXISTS`, e aplicá-lo duas vezes é o mesmo que
// aplicá-lo uma. O que este arquivo NÃO sabe fazer é evoluir um esquema que já
// existe com outra forma — e isso está dito aqui em vez de descoberto depois.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Pool } from 'pg'

/**
 * `process.cwd()` e não um caminho relativo ao módulo, pela mesma razão que o
 * leitor do seed: o repositório roda TypeScript sem passo de build e sem
 * aliases, e `yarn start:clean`, `yarn test` e o contêiner rodam todos a
 * partir da raiz.
 */
export function schemaFilePath(repositoryRoot: string = process.cwd()): string {
  return join(repositoryRoot, '01-clean', 'infrastructure', 'postgres', 'schema.sql')
}

export async function applySchema(pool: Pool, repositoryRoot: string = process.cwd()): Promise<void> {
  await pool.query(readFileSync(schemaFilePath(repositoryRoot), 'utf8'))
}
