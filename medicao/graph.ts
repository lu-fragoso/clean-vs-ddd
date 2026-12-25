// `yarn graph` — gera os dois artefatos de grafo versionados.
//
// `medicao/grafo/<arch>.mmd`  — Mermaid, colapsado em nível de pasta, é o que
//                               o humano olha e o que o GitHub renderiza
//                               nativamente dentro do README.
// `medicao/grafo/<arch>.json` — o grafo completo em nível de módulo,
//                               normalizado, e é o que o guarda de CI compara
//                               de fato.
//
// Mermaid e não SVG porque SVG via graphviz é binário-ish, depende do graphviz
// instalado e muda de bytes entre versões da ferramenta — o que mata o
// `git diff --exit-code`. Um SVG, se gerado, é apresentação e não entra no
// guarda. A Task 1 verificou que `--output-type mermaid` existe na versão
// instalada, que era a condição para este desenho.
//
// A normalização do `.json` é o que torna o guarda possível: ficam apenas os
// módulos e suas dependências, com caminho relativo, separador `/` e chaves
// ordenadas. Fora ficam `optionsUsed`, `ruleSetUsed` e qualquer número de
// versão da ferramenta — campos que mudam quando o `dependency-cruiser` é
// atualizado, sem que o grafo do repositório tenha mudado nada.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ARCHITECTURE_ROOTS, type Architecture } from './metrics/layers.ts'
import { architecturesExist, requireAll } from './preconditions.ts'

const repositoryRoot = process.cwd()
const outputDirectory = join(repositoryRoot, 'medicao', 'grafo')

/** Colapso em nível de pasta: `01-clean/entities`, `02-ddd/domain`, etc. */
const COLLAPSE_PATTERN = '^(01-clean|02-ddd)/[^/]+'

const WINDOWS_SEPARATOR = /\\/g

function depcruise(args: readonly string[]): string {
  const binary = resolve(
    repositoryRoot,
    'node_modules',
    'dependency-cruiser',
    'bin',
    'dependency-cruiser.mjs',
  )
  return execFileSync(process.execPath, [binary, ...args], {
    encoding: 'utf8',
    cwd: repositoryRoot,
    maxBuffer: 64 * 1024 * 1024,
  })
}

interface CruiseModule {
  readonly source: string
  readonly dependencies?: ReadonlyArray<{ readonly resolved: string }>
}

/** Só módulos e arestas, ordenados dos dois lados. */
function normalise(raw: string): string {
  const parsed = JSON.parse(raw) as { modules?: readonly CruiseModule[] }
  const modules = [...(parsed.modules ?? [])]
    .map((module) => ({
      source: module.source.replace(WINDOWS_SEPARATOR, '/'),
      dependencies: [...(module.dependencies ?? [])]
        .map((dependency) => dependency.resolved.replace(WINDOWS_SEPARATOR, '/'))
        .sort((left, right) => left.localeCompare(right)),
    }))
    .sort((left, right) => left.source.localeCompare(right.source))
  return `${JSON.stringify({ modules }, null, 2)}\n`
}

requireAll([architecturesExist(repositoryRoot)], 'yarn graph')

mkdirSync(outputDirectory, { recursive: true })

for (const [architecture, root] of Object.entries(ARCHITECTURE_ROOTS) as ReadonlyArray<
  [Architecture, string]
>) {
  writeFileSync(
    join(outputDirectory, `${architecture}.mmd`),
    depcruise([
      root,
      '--config',
      '.dependency-cruiser.js',
      '--output-type',
      'mermaid',
      '--collapse',
      COLLAPSE_PATTERN,
    ]),
    'utf8',
  )
  writeFileSync(
    join(outputDirectory, `${architecture}.json`),
    normalise(depcruise([root, '--config', '.dependency-cruiser.js', '--output-type', 'json'])),
    'utf8',
  )
}
