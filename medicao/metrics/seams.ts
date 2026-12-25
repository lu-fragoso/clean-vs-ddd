// Os pontos de extensão do baseline — as "costuras".
//
// Uma costura, aqui, é uma definição exportada à qual se pode acrescentar uma
// implementação sem editar o arquivo que a declara: uma `interface` ou uma
// `abstract class` exportada por um arquivo de produção dentro de uma
// arquitetura. É a definição mais mecânica que serve ao propósito, e é a mesma
// para os dois lados.
//
// PARA QUE ELE EXISTE. A Task 6 precisa de `seamsUsedOnlyByTheDrawnChange`: o
// backstop anti-acomodação, que verifica quais pontos de extensão do baseline a
// candidata sorteada usa e mais ninguém usa. Esse número não significa nada sem
// um inventário do baseline tirado ANTES do sorteio, e é este arquivo que o
// tira — na Task 3, com as duas arquiteturas verdes e nenhuma mudança
// implementada.
//
// POR QUE SÓ CONTAGENS, E NÃO OS NOMES DOS ARQUIVOS. Esta é uma restrição do
// MÉTODO e não da ferramenta. O `02-ddd` foi escrito por um agente proibido de
// ler o `01-clean` — é o reforço que o plano adotou para encolher o viés de "um
// autor escreve os dois lados". Um `results.json` com os nomes dos arquivos e
// das interfaces do outro lado quebraria essa proibição por via indireta, já
// que o agente lê o artefato que ele próprio gera. Então a Task 3 publica
// `{ total, byLayer }` e a Task 6 — onde a restrição já não se aplica, porque
// as duas implementações estão congeladas na tag `baseline` — acrescenta os
// nomes de que `seamsUsedOnlyByTheDrawnChange` precisa.
//
// O QUE ESTE NÚMERO NÃO É: uma medida de qualidade. Mais costuras não é melhor
// nem pior; é mais pontos onde uma mudança pode entrar sem edição, e o que
// interessa é quantos deles uma mudança específica usa.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARCHITECTURE_ROOTS, classify, type Architecture } from './layers.ts'

const SEAM_DECLARATION = /^export\s+(?:declare\s+)?(?:abstract\s+class|interface)\s+[A-Za-z_$]/gm

export interface SeamReport {
  /** Quantas costuras a arquitetura declara. */
  readonly total: number
  /** Quantas por camada, com as camadas ordenadas. */
  readonly byLayer: Readonly<Record<string, number>>
  /** Quantos arquivos de produção foram varridos para chegar nesses números. */
  readonly filesScanned: number
}

/**
 * Os arquivos de produção rastreados sob uma arquitetura.
 *
 * `git ls-files --cached --others --exclude-standard` e não uma glob: o que
 * conta é o que está no repositório, e uma pasta nova aparece aqui antes mesmo
 * de ser commitada. Os `.spec.ts` ficam de fora — uma interface declarada
 * dentro de um teste não é ponto de extensão de nada.
 */
function productionFilesOf(repositoryRoot: string, root: string): readonly string[] {
  const output = execFileSync(
    'git',
    ['-C', repositoryRoot, 'ls-files', '--cached', '--others', '--exclude-standard', root],
    { encoding: 'utf8' },
  )
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.endsWith('.ts') && !line.endsWith('.spec.ts'))
    .sort((left, right) => left.localeCompare(right))
}

export function measureSeams(repositoryRoot: string, architecture: Architecture): SeamReport {
  const files = productionFilesOf(repositoryRoot, ARCHITECTURE_ROOTS[architecture])
  const byLayer = new Map<string, number>()
  let total = 0

  for (const file of files) {
    const source = readFileSync(join(repositoryRoot, file), 'utf8')
    const found = source.match(SEAM_DECLARATION)?.length ?? 0
    if (found === 0) continue
    const classification = classify(file)
    const layer = classification === null ? 'unclassified' : classification.layer
    byLayer.set(layer, (byLayer.get(layer) ?? 0) + found)
    total += found
  }

  return {
    total,
    byLayer: Object.fromEntries(
      [...byLayer.entries()].sort(([left], [right]) => left.localeCompare(right)),
    ),
    filesScanned: files.length,
  }
}
