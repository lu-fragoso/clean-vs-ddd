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
/**
 * Um caminho de `node_modules` colapsado no NOME DO PACOTE.
 *
 * `node_modules/@nestjs/common/index.js` vira `node_modules/@nestjs/common`. O
 * arquivo de entrada de um pacote é detalhe da publicação dele: ele muda numa
 * atualização de versão, e pode até ser outro arquivo em outro sistema
 * operacional, sem que o grafo DESTE repositório tenha mudado nada. Como o
 * `.json` é guardado por `git diff --exit-code`, deixar o caminho interno
 * dentro dele transformaria uma atualização de dependência num guarda
 * vermelho — e um guarda que fica vermelho por motivo errado é desligado.
 */
function collapsePackagePath(path: string): string {
  const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)(?:\/.*)?$/.exec(path)
  return match?.[1] ?? path
}

function normalise(raw: string): string {
  const parsed = JSON.parse(raw) as { modules?: readonly CruiseModule[] }
  const modules = [...(parsed.modules ?? [])]
    .map((module) => ({
      source: collapsePackagePath(module.source.replace(WINDOWS_SEPARATOR, '/')),
      dependencies: [
        ...new Set(
          (module.dependencies ?? []).map((dependency) =>
            collapsePackagePath(dependency.resolved.replace(WINDOWS_SEPARATOR, '/')),
          ),
        ),
      ].sort((left, right) => left.localeCompare(right)),
    }))
    .sort((left, right) => left.source.localeCompare(right.source))
  return `${JSON.stringify({ modules }, null, 2)}\n`
}

requireAll([architecturesExist(repositoryRoot)], 'yarn graph')

mkdirSync(outputDirectory, { recursive: true })

// POR QUE OS `.spec.ts` FICAM DE FORA DO GRAFO VERSIONADO.
//
// É o mesmo argumento que põe `.spec.ts` fora do `from` das regras do
// depcruise, e ele está escrito por extenso no `.dependency-cruiser.js`: a
// Regra da Dependência governa o CÓDIGO DE PRODUÇÃO — o que o sistema montado
// conhece. Um spec de `application/` que instancia o repositório em memória
// para exercitar o serviço não faz a camada de aplicação conhecer a
// infraestrutura em produção.
//
// Sem este filtro o grafo do `02-ddd` publica uma aresta
// `application --> infrastructure` que vem de um arquivo de teste, e qualquer
// leitor do README conclui, com razão, que a arquitetura está furada. O grafo
// passaria a dizer uma coisa que a regra não diz — que é exatamente o modo de
// falha "afirmação errada sobrevivendo na prosa" que este repositório tem um
// guarda inteiro para impedir.
//
// O que um teste importa NÃO fica sem medida: `isolation.<arch>.*` conta
// exatamente o fecho de imports dos specs, e é lá que esse número é comparado
// entre as duas arquiteturas.
// UMA OPÇÃO SÓ, E ELA REPETE O `exclude` DA CONFIGURAÇÃO. Uma opção de CLI do
// depcruise SUBSTITUI a da configuração, não se soma a ela — descoberto do
// jeito certo, vendo o resultado: a primeira versão disto passava também
// `--do-not-follow '\.spec\.ts$'`, o que apagou o `doNotFollow: node_modules`
// da configuração e fez o grafo do `02-ddd` sair com 300 KB de miolo do Nest
// em vez de cinco caixas. Por isso os três padrões originais estão repetidos
// aqui dentro: tirá-los seria desligá-los.
const WITHOUT_SPECS = [
  '--exclude',
  '\\.spec\\.ts$|^\\.yarn/|^\\.git/|^medicao/fixtures/depcruise/',
]

for (const [architecture, root] of Object.entries(ARCHITECTURE_ROOTS) as ReadonlyArray<
  [Architecture, string]
>) {
  writeFileSync(
    join(outputDirectory, `${architecture}.mmd`),
    depcruise([
      root,
      '--config',
      '.dependency-cruiser.js',
      ...WITHOUT_SPECS,
      '--output-type',
      'mermaid',
      '--collapse',
      COLLAPSE_PATTERN,
    ]),
    'utf8',
  )
  writeFileSync(
    join(outputDirectory, `${architecture}.json`),
    normalise(
      depcruise([
        root,
        '--config',
        '.dependency-cruiser.js',
        ...WITHOUT_SPECS,
        '--output-type',
        'json',
      ]),
    ),
    'utf8',
  )
}
