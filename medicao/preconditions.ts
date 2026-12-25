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

/** Uma ref resolve para um commit neste clone? */
function refResolves(repositoryRoot: string, ref: string): boolean {
  try {
    execFileSync('git', ['-C', repositoryRoot, 'rev-parse', '--verify', `${ref}^{commit}`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return true
  } catch {
    return false
  }
}

/**
 * A tag a partir da qual toda medição é calculada existe?
 *
 * ELA VOLTOU A SER PRÉ-CONDIÇÃO DO `yarn medir` NA TASK 4, e o registro
 * importa porque o afrouxamento anterior foi declarado: na Task 3 esta
 * checagem ficou de fora porque a tag `baseline` só nascia no fim daquela
 * task, depois de o `results.json` existir, e exigi-la teria tornado
 * `yarn medir` impossível de rodar exatamente na task que o ligou. Nenhum dos
 * três blocos de lá olhava para um diff. `change.open` olha, e por isso a
 * pré-condição voltou junto com ele.
 */
export function baselineTagExists(repositoryRoot: string, tag = 'baseline'): Precondition {
  if (refResolves(repositoryRoot, tag)) return SATISFIED
  return {
    satisfied: false,
    reason:
      `the \`${tag}\` tag does not resolve. Every measurement is computed from it, and a ` +
      'shallow clone without tags produces a wrong number in silence rather than an error. ' +
      'The tag is created at the end of Task 3; in CI, check out with fetch-depth: 0 and fetch-tags: true.',
  }
}

/**
 * Uma tag de ponta de medição — `measure/change-1/clean` e companhia — existe?
 *
 * Mesma razão da anterior e um modo de falha próprio: sem a tag de ponta, o
 * `git diff` não falha — ele morre com uma mensagem sobre ref desconhecida
 * que, num script menos cuidadoso, viraria contagem zero. Zero arquivo tocado
 * é um resultado plausível de se ler e completamente errado.
 */
export function measurementTagExists(repositoryRoot: string, tag: string): Precondition {
  if (refResolves(repositoryRoot, tag)) return SATISFIED
  return {
    satisfied: false,
    reason:
      `the \`${tag}\` tag does not resolve. It is a measurement endpoint listed in ` +
      'medicao/pontos.json, and without it the change diff would be computed against nothing. ' +
      'Create it on the commit that finishes that side, or check out with fetch-tags: true.',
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
