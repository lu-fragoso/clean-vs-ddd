// As pré-condições do medidor, com a mensagem que cada uma produz quando falha.
//
// Existem por um motivo específico: na Task 1 o repositório ainda não tem
// domínio nenhum, e um `yarn medir` que saísse com código 0 sem produzir nada
// seria um verde decorativo — exatamente a classe de coisa que este repositório
// existe para desconfiar. Quando não há o que medir, o medidor diz o que falta
// e sai com erro.
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { ARCHITECTURE_ROOTS } from './metrics/layers.ts'

export interface Precondition {
  readonly satisfied: boolean
  /** O que falta, em inglês, pronto para ir ao stderr. */
  readonly reason: string
}

const SATISFIED: Precondition = { satisfied: true, reason: '' }

/** As duas pastas de arquitetura existem? */
export function architecturesExist(repositoryRoot: string): Precondition {
  const missing = Object.values(ARCHITECTURE_ROOTS)
    .filter((root) => !existsSync(join(repositoryRoot, root)))
    .sort((left, right) => left.localeCompare(right))
  if (missing.length === 0) return SATISFIED
  return {
    satisfied: false,
    reason:
      `missing architecture folder(s): ${missing.join(', ')}. ` +
      'They are built in Task 2 (01-clean) and Task 3 (02-ddd); there is nothing to measure yet.',
  }
}

/** A tag a partir da qual toda medição é calculada existe? */
export function baselineTagExists(repositoryRoot: string, tag = 'baseline'): Precondition {
  try {
    execFileSync('git', ['-C', repositoryRoot, 'rev-parse', '--verify', `${tag}^{commit}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return SATISFIED
  } catch {
    return {
      satisfied: false,
      reason:
        `the \`${tag}\` tag does not resolve. Every measurement is computed from it, and a ` +
        'shallow clone without tags produces a wrong number in silence rather than an error. ' +
        'The tag is created at the end of Task 3; in CI, check out with fetch-depth: 0 and fetch-tags: true.',
    }
  }
}

/**
 * Avalia as pré-condições e, se alguma falhar, escreve o que falta e sai com
 * código 1. Sair com 0 sem produzir artefato treinaria quem roda a confiar num
 * comando que não fez nada.
 */
export function requireAll(preconditions: readonly Precondition[], command: string): void {
  const unsatisfied = preconditions.filter((precondition) => !precondition.satisfied)
  if (unsatisfied.length === 0) return
  process.stderr.write(`${command}: nothing to do yet.\n`)
  for (const precondition of unsatisfied) process.stderr.write(`  - ${precondition.reason}\n`)
  process.exit(1)
}
