import { readFileSync } from 'node:fs'
import type { SeedData } from '../adapters/seed-data.ts'

/**
 * O único lugar do `01-clean` que toca o sistema de arquivos.
 *
 * `node:fs` é um driver, e drivers moram no anel de fora. Os adaptadores
 * recebem o dado já lido — é por isso que `InMemoryPatientRepository` aceita
 * uma lista e não um caminho, e é o que torna cada um deles testável sem
 * arquivo nenhum.
 */
export function readSeedFile(path: string): SeedData {
  return JSON.parse(readFileSync(path, 'utf8')) as SeedData
}
