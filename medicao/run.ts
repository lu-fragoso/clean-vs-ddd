// `yarn medir` — o ponto de entrada do medidor.
//
// Ele produz `medicao/results.json`, o artefato versionado deste repositório,
// guardado no CI por `git diff --exit-code`. Duas execuções têm de produzir o
// arquivo byte a byte idêntico: sem relógio, sem aleatoriedade, globs
// ordenados, algoritmo de diff pinado e tags resolvidas para SHA.
//
// ESTADO NA TASK 4: entrou `change.open`, o primeiro bloco calculado por DIFF
// ENTRE TAGS, e com ele voltaram as pré-condições de tag. Os blocos ligados
// são:
//
//   isolation      — o primeiro teste da §6.3, contado sobre os dois specs de
//                    R2 apontados por `medicao/pontos.json`;
//   dependencyRule — regras declaradas, regras com fixture negativa, violações
//                    e `filesUnclassified`, que tem de ser 0;
//   baselineSeams  — o inventário de pontos de extensão de que a métrica
//                    `seamsUsedOnlyByTheDrawnChange` da Task 6 vai precisar;
//   change.open    — o custo da mudança #1 nos dois lados, com o viés
//                    declarado em `contaminated: true`.
//
// `infraSwap` entra na Task 5; `change.sealed`, `draw` e
// `seamsUsedOnlyByTheDrawnChange` na Task 6.
//
// O QUE `isolation` E `baselineSeams` MEDEM, dito porque é uma limitação real:
// eles são contados sobre a ÁRVORE DE TRABALHO, não sobre uma tag. Depois da
// mudança #1 eles descrevem o repositório pós-mudança, e não o baseline. É
// consistente — o artefato descreve o estado versionado junto com ele — e
// significa que esses números não são comparáveis entre execuções feitas em
// pontos diferentes da história. Repetido em `medicao/README.md`.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import {
  architecturesExist,
  baselineTagExists,
  measurementTagExists,
  requireAll,
} from './preconditions.ts'
import {
  cruiseEntry,
  declaredRuleNames,
  listNegativeFixtures,
  violatedRuleNames,
} from './metrics/depcruise.ts'
import {
  ARCHITECTURE_ROOTS,
  assertEverythingClassified,
  classifyAll,
  type Architecture,
} from './metrics/layers.ts'
import {
  assertBothSidesExerciseTheSameRule,
  loadMeasurementPoints,
  measureIsolation,
} from './metrics/isolation.ts'
import { measureSeams } from './metrics/seams.ts'
import { countFilesTouched, diffNumstat, resolveRef, sumLines } from './metrics/diff.ts'
import {
  assertSuiteActuallyRan,
  classifyReplayFailuresForArchitecture,
  createVitestRunner,
  replayBaselineSuite,
} from './metrics/replay.ts'
import { measurePublicSurface } from './metrics/surface.ts'
import { applyThreshold, type ThresholdInput } from './metrics/threshold.ts'

const repositoryRoot = process.cwd()
const ARCHITECTURES: readonly Architecture[] = ['clean', 'ddd']

/**
 * QUANTOS TESTES A SUÍTE DA `baseline` EXECUTA quando reaplicada sobre a
 * árvore pós-mudança. Pino LITERAL, nunca uma desigualdade.
 *
 * Um replay que não encontrasse arquivo nenhum reportaria zero falhas com cara
 * de sucesso, e um que encontrasse metade reportaria metade das falhas com a
 * mesma cara. `assertSuiteActuallyRan` compara contra este número e PARA a
 * medição quando ele muda — e quando ele mudar de verdade, alguém atualiza
 * esta linha de propósito, em vez de afrouxá-la para `> 0`.
 *
 * Ele fala da suíte da `baseline`, que não é a suíte de hoje: os specs que a
 * mudança #1 acrescentou não existem nela. Um arquivo da baseline que nem
 * consiga ser coletado contra a árvore nova não contribui com teste nenhum, e
 * esse caso aparece em `compiles: false` — por isso os dois campos são
 * publicados lado a lado.
 */
const BASELINE_SUITE_TESTS_REPLAYED = 162

interface ChangeArchitecturePoint {
  readonly to: string
  readonly pathspec: readonly string[]
}

interface ChangePoint {
  readonly contaminated: boolean
  readonly from: string
  readonly implementationOrder: readonly Architecture[]
  readonly architectures: Readonly<Record<string, ChangeArchitecturePoint>>
  readonly sharedPathspec: readonly string[]
  readonly replayAgainst: string
}

interface MeasurementPointsFile {
  readonly change: { readonly open: ChangePoint }
}

const points = loadMeasurementPoints(repositoryRoot)
assertBothSidesExerciseTheSameRule(points)

const changePoint = (
  JSON.parse(
    readFileSync(join(repositoryRoot, 'medicao', 'pontos.json'), 'utf8'),
  ) as MeasurementPointsFile
).change.open

requireAll(
  [
    architecturesExist(repositoryRoot),
    baselineTagExists(repositoryRoot, changePoint.from),
    ...ARCHITECTURES.map((architecture) =>
      measurementTagExists(
        repositoryRoot,
        changePoint.architectures[architecture]?.to ?? '<missing in pontos.json>',
      ),
    ),
    measurementTagExists(repositoryRoot, changePoint.replayAgainst),
  ],
  'yarn medir',
)

/** Os arquivos rastreados sob uma arquitetura, ordenados. */
function trackedFilesOf(root: string): readonly string[] {
  return execFileSync(
    'git',
    ['-C', repositoryRoot, 'ls-files', '--cached', '--others', '--exclude-standard', root],
    { encoding: 'utf8' },
  )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .sort((left, right) => left.localeCompare(right))
}

const declaredRules = declaredRuleNames(repositoryRoot)
const fixtures = listNegativeFixtures(repositoryRoot)

if (declaredRules.length !== fixtures.length) {
  throw new Error(
    `${declaredRules.length} declared rules and ${fixtures.length} negative fixtures. ` +
      'A rule without a fixture is a rule nobody has ever seen fire.',
  )
}

const isolation: Record<string, unknown> = {}
const dependencyRule: Record<string, unknown> = {}
const baselineSeams: Record<string, unknown> = {}

for (const architecture of ARCHITECTURES) {
  const point = points.isolation[architecture]
  if (point === undefined) throw new Error(`no isolation point for ${architecture}`)
  isolation[architecture] = measureIsolation(repositoryRoot, architecture, point)

  const root = ARCHITECTURE_ROOTS[architecture]
  const layerReport = classifyAll(trackedFilesOf(root))
  assertEverythingClassified(layerReport)

  const outcome = cruiseEntry(repositoryRoot, root)
  const ownRules = declaredRules.filter((rule) => rule.startsWith(`${architecture}-`))
  const ownFixtures = fixtures.filter((fixture) => fixture.rule.startsWith(`${architecture}-`))
  const crossCuttingRules = declaredRules.filter(
    (rule) => !ARCHITECTURES.some((other) => rule.startsWith(`${other}-`)),
  )

  dependencyRule[architecture] = {
    rulesDeclared: ownRules.length,
    rulesWithNegativeFixture: ownFixtures.length,
    // As transversais valem para os dois lados e por isso aparecem nos dois,
    // somadas à parte: contá-las dentro de `rulesDeclared` faria parecer que
    // cada arquitetura declara sete regras próprias.
    crossCuttingRulesDeclared: crossCuttingRules.length,
    violations: outcome.violations.length,
    violatedRules: violatedRuleNames(outcome),
    filesUnclassified: layerReport.filesUnclassified,
    layersDeclared: layerReport.layersTouched.length,
  }

  baselineSeams[architecture] = measureSeams(repositoryRoot, architecture)
}

// ---------------------------------------------------------------------------
// change.open — a mudança #1, a de calibração.
// ---------------------------------------------------------------------------

interface SideMeasurement {
  readonly filesTouched: ReturnType<typeof countFilesTouched>
  readonly lines: Readonly<Record<string, number>>
  readonly layersTouched: readonly string[]
  readonly layersTouchedCount: number
}

/** O diff de um lado, restrito aos caminhos daquele lado. */
function measureSide(to: string, pathspec: readonly string[]): SideMeasurement {
  const entries = diffNumstat({ repository: repositoryRoot, from: changePoint.from, to, pathspec })
  const ignoringWhitespace = diffNumstat({
    repository: repositoryRoot,
    from: changePoint.from,
    to,
    pathspec,
    ignoreWhitespace: true,
  })

  const plain = sumLines(entries)
  const trimmed = sumLines(ignoringWhitespace)
  const layerReport = classifyAll(entries.map((entry) => entry.path))
  assertEverythingClassified(layerReport)

  return {
    filesTouched: countFilesTouched(entries),
    lines: {
      added: plain.added,
      removed: plain.removed,
      // Os dois pares saem LADO A LADO porque reformatação infla o primeiro.
      // Publicar só um deixaria quem lê sem saber se as linhas foram pensadas
      // ou reindentadas.
      addedIgnoringWhitespace: trimmed.added,
      removedIgnoringWhitespace: trimmed.removed,
    },
    layersTouched: layerReport.layersTouched,
    layersTouchedCount: layerReport.layersTouchedCount,
  }
}

const sides = new Map<Architecture, SideMeasurement>()
for (const architecture of ARCHITECTURES) {
  const point = changePoint.architectures[architecture]
  if (point === undefined) throw new Error(`no change point for ${architecture}`)
  sides.set(architecture, measureSide(point.to, point.pathspec))
}

// O replay, UMA vez, contra a ponta final — ver `replayAgainstNote` em
// `medicao/pontos.json` para o porquê.
const allTouchedLayers = [
  ...new Set(ARCHITECTURES.flatMap((architecture) => sides.get(architecture)?.layersTouched ?? [])),
].sort((left, right) => left.localeCompare(right))

const replay = replayBaselineSuite({
  repository: repositoryRoot,
  baselineRef: changePoint.from,
  changedRef: changePoint.replayAgainst,
  touchedLayers: allTouchedLayers,
  runner: createVitestRunner(repositoryRoot),
  nodeModulesFrom: repositoryRoot,
})
assertSuiteActuallyRan(replay, BASELINE_SUITE_TESTS_REPLAYED)

const shared = measureSide(changePoint.replayAgainst, changePoint.sharedPathspec)

const changeOpen: Record<string, unknown> = {
  rule: 'R7',
  code: 'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
  source: 'docs/mudanca-planejada.md',
  contaminated: changePoint.contaminated,
  contaminationReason: [
    'O texto desta mudança está publicado no README deste repositório desde o',
    'primeiro commit, está na §6.2 do spec e está no plano de implementação.',
    'As duas arquiteturas foram escritas por quem a conhecia, e nada pode',
    'desfazer isso. Os números abaixo são publicáveis e comparáveis entre os',
    'dois lados; o que eles NÃO são é evidência limpa sobre custo de mudança.',
    'A conclusão do repositório se apoia na mudança #2, sorteada na Task 6.',
  ],
  implementationOrder: changePoint.implementationOrder,
  implementationOrderNote:
    'Clean primeiro, DDD depois. A mudança #2 inverte, para que a vantagem de ' +
    'ser o segundo — já tendo pensado o problema uma vez — não caia sempre do ' +
    'mesmo lado.',
  from: { ref: changePoint.from, commit: resolveRef(repositoryRoot, changePoint.from) },
  conformanceCasesAdded: 5,
  baselineSuiteReplay: {
    replayedAgainst: {
      ref: changePoint.replayAgainst,
      commit: resolveRef(repositoryRoot, changePoint.replayAgainst),
    },
    // `compiles` é do RUN e não de um lado: a suíte antiga é uma só, e ou ela
    // coleta ou não coleta. Repeti-lo dentro de cada arquitetura publicaria um
    // campo que nunca poderia diferir entre os dois.
    compiles: replay.compiles,
    collectionFailures: replay.collectionFailures,
    specFilesReplayed: replay.specFilesReplayed,
    testsExecuted: replay.testsExecuted,
  },
}

for (const architecture of ARCHITECTURES) {
  const point = changePoint.architectures[architecture]
  const side = sides.get(architecture)
  if (point === undefined || side === undefined) {
    throw new Error(`no change measurement for ${architecture}`)
  }

  changeOpen[architecture] = {
    to: { ref: point.to, commit: resolveRef(repositoryRoot, point.to) },
    pathspec: point.pathspec,
    filesTouched: side.filesTouched,
    lines: side.lines,
    layersTouched: side.layersTouched,
    layersTouchedCount: side.layersTouchedCount,
    publicSurfaceDeltaLines: measurePublicSurface({
      repository: repositoryRoot,
      from: changePoint.from,
      to: point.to,
      architectureRoot: ARCHITECTURE_ROOTS[architecture],
      nodeModulesFrom: repositoryRoot,
    }),
    baselineSuiteReplay: classifyReplayFailuresForArchitecture(
      replay.outcomes,
      architecture,
      side.layersTouched,
    ),
  }
}

// O limiar pré-registrado, aplicado DEPOIS de os dois lados estarem medidos
// e sem olhar para mais nada — ver `medicao/metrics/threshold.ts`. O veredito
// é publicado com a conta inteira, e não só com a conclusão: quem discordar
// precisa discordar de um critério nomeado, não de uma frase.
const thresholdInputFor = (architecture: Architecture): ThresholdInput => {
  const side = sides.get(architecture)
  const published = changeOpen[architecture] as
    | { readonly baselineSuiteReplay: { readonly failuresOutsideTouchedLayers: number } }
    | undefined
  if (side === undefined || published === undefined) {
    throw new Error(`no threshold input for ${architecture}`)
  }
  return {
    layersTouchedCount: side.layersTouchedCount,
    filesTouchedProduction: side.filesTouched.production,
    failuresOutsideTouchedLayers: published.baselineSuiteReplay.failuresOutsideTouchedLayers,
  }
}

changeOpen['threshold'] = {
  whatThisIs: [
    'O limiar pré-registrado de `docs/mudancas-lacradas.lock`, aplicado por',
    '`medicao/metrics/threshold.ts`. Ele foi escrito antes de existir número',
    'nenhum, e é por isso que ele vale: decidir o que conta como diferença',
    'material depois de ver os números é escolher a régua pelo resultado.',
    '',
    'ESTE VEREDITO É SOBRE A MUDANÇA CONTAMINADA. Ele calibra o instrumento;',
    'a conclusão do repositório é a do `change.sealed`, na Task 6.',
  ],
  ...applyThreshold(thresholdInputFor('clean'), thresholdInputFor('ddd')),
}

changeOpen['shared'] = {
  whatThisIs: [
    'O que a mudança mexeu e não pertence a lado nenhum: o seed, a tabela de',
    'conformidade, o contrato comum das duas fachadas e o glossário. Ele é',
    'medido à parte porque somá-lo a um dos dois lados inflaria aquele lado',
    'com um custo que os dois pagaram juntos — e escondê-lo faria a conta não',
    'fechar com o diff que qualquer leitor consegue rodar.',
  ],
  pathspec: changePoint.sharedPathspec,
  filesTouched: shared.filesTouched,
  lines: shared.lines,
}

const conformanceCases = (
  JSON.parse(readFileSync(join(repositoryRoot, 'fixtures', 'conformance.json'), 'utf8')) as {
    cases: readonly unknown[]
  }
).cases.length

const results = {
  notes: [
    'O ARTEFATO VERSIONADO deste repositório. Gerado por `yarn medir`, guardado',
    'no CI por `git diff --exit-code`. Nenhum número do README, do',
    '`medicao/README.md` ou do ADR pode existir sem campo correspondente aqui.',
    '',
    'ESTADO: Task 4. `isolation`, `dependencyRule` e `baselineSeams` descrevem',
    'a árvore atual; `change.open` descreve o custo da mudança #1 nos dois',
    'lados. `infraSwap` entra na Task 5, e `change.sealed`, `draw` e',
    '`seamsUsedOnlyByTheDrawnChange` na Task 6.',
    '',
    '`change.open` ESTÁ CONTAMINADO POR DESENHO e o próprio bloco diz por quê.',
    'Ele existe para calibrar o instrumento, não para carregar a conclusão.',
    '',
    'CONTAGEM DE CAMADAS E DE REGRAS ENTRE ARQUITETURAS É COMPARÁVEL COMO',
    'CONTAGEM E NÃO COMO SEMÂNTICA. A camada `entities` do Clean e a camada',
    '`domain` do DDD ocupam a mesma posição e não são o mesmo objeto; quatro',
    'regras de um lado e quatro do outro não dizem que os dois são igualmente',
    'rígidos. O que se compara é "cada lado violou a sua própria regra',
    'declarada?" (0 nos dois) e "cada regra declarada tem fixture que a',
    'dispara?".',
    '',
    '`isolation` E `baselineSeams` SÃO MEDIDOS SOBRE A ÁRVORE DE TRABALHO e',
    'não sobre uma tag. Depois da mudança #1 eles descrevem o repositório',
    'pós-mudança; os números do baseline estão no `results.json` do commit da',
    'tag `baseline`, que é onde um terceiro vai buscá-los.',
    '',
    'ORDEM DE IMPLEMENTAÇÃO, registrada porque o plano a trata como',
    'contramedida de viés: o `01-clean` foi escrito na Task 2 e o `02-ddd` na',
    'Task 3, por AGENTES SEPARADOS, e o do `02-ddd` foi proibido de ler o',
    '`01-clean` — ele construiu a partir do glossário e da tabela de',
    'conformidade. A mudança #1 foi implementada na ordem Clean → DDD; a',
    'mudança #2 inverte.',
  ],
  schemaVersion: 1,
  architectures: ARCHITECTURES,
  conformanceCases,
  isolation,
  dependencyRule,
  baselineSeams,
  change: { open: changeOpen },
}

// Chaves na ordem de inserção, duas casas de indentação e uma quebra final: o
// mesmo formato em toda execução, que é o que o `git diff --exit-code` do CI
// compara.
writeFileSync(
  join(repositoryRoot, 'medicao', 'results.json'),
  `${JSON.stringify(results, null, 2)}\n`,
  'utf8',
)

process.stdout.write('yarn medir: medicao/results.json written.\n')
