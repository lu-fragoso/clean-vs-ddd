// `yarn medir` — o ponto de entrada do medidor.
//
// Ele produz `medicao/results.json`, o artefato versionado deste repositório,
// guardado no CI por `git diff --exit-code`. Duas execuções têm de produzir o
// arquivo byte a byte idêntico: sem relógio, sem aleatoriedade, globs
// ordenados, algoritmo de diff pinado e tags resolvidas para SHA.
//
// ESTADO NA TASK 6, a última: TODOS OS BLOCOS estão ligados. Eles são:
//
//   isolation      — o primeiro teste da §6.3, contado sobre os dois specs de
//                    R2 apontados por `medicao/pontos.json`;
//   dependencyRule — regras declaradas, regras com fixture negativa, violações
//                    e `filesUnclassified`, que tem de ser 0;
//   baselineSeams  — o inventário de pontos de extensão de que a métrica
//                    `seamsUsedOnlyByTheDrawnChange` da Task 6 vai precisar;
//   change.open    — o custo da mudança #1 nos dois lados, com o viés
//                    declarado em `contaminated: true`;
//   change.sealed  — o custo da mudança #2, a LACRADA E SORTEADA, que é a que
//                    carrega a conclusão do repositório;
//   draw           — o sorteio que escolheu qual das três candidatas virou a
//                    mudança #2, derivado do lacre e de `medicao/sorteio.json`;
//   seamsUsedOnly… — o backstop anti-acomodação, medido contra o inventário de
//                    costuras da TAG `baseline` e não da árvore de hoje;
//
//   infraSwap      — o custo de trocar a persistência de memória para
//                    Postgres nos dois lados, medido contra a `baseline` e
//                    NÃO contra a ponta da mudança #1. As três medições saem
//                    do mesmo ponto para não se contaminarem; é no merge que
//                    elas se encontram, e é por isso que este arquivo tem os
//                    dois blocos e o `measure/infra-swap` tinha um só.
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
import { measureInfraSwapSide, type InfraSwapPoint } from './metrics/infra-swap.ts'
import { deriveDraw } from './metrics/draw.ts'
import { reportCandidateSeams, seamsTouchedByDiff } from './metrics/seam-usage.ts'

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

/**
 * O MESMO PINO, PARA A MUDANÇA #2, e ele é um CAMPO PRÓPRIO mesmo valendo o
 * mesmo número.
 *
 * A suíte reaplicada é a mesma — os 19 `*.spec.ts` da tag `baseline` —, mas a
 * árvore sobre a qual ela roda não é: a ponta da mudança #2 tem um
 * `fixtures/seed.json` e uma tabela de conformidade diferentes dos da ponta da
 * mudança #1. Os dois pinos valerem 162 hoje é consequência de as duas pontas
 * deixarem a suíte antiga COLETAR inteira; um arquivo que não coletasse não
 * contribuiria com teste nenhum, e aí os dois números divergiriam.
 *
 * Por isso são duas constantes e não uma: no dia em que divergirem, quem
 * atualizar uma não vai mexer na outra sem perceber.
 */
const SEALED_SUITE_TESTS_REPLAYED = 162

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

interface SealedCandidateSide {
  readonly baselineSeamsUsed?: readonly string[]
  readonly newSeamsRequired: readonly string[]
}

interface SealedCandidate {
  readonly id: string
  readonly file: string
  readonly drawn: boolean
  readonly derivedFrom: 'diff' | 'declaration'
  readonly summary: string
  readonly architectures: Readonly<Record<string, SealedCandidateSide>>
  readonly declarationReason: readonly string[]
}

interface SealedCandidatesPoint {
  readonly whatThisIs: readonly string[]
  readonly criterion: readonly string[]
  readonly declarationNote: readonly string[]
  readonly items: readonly SealedCandidate[]
}

interface MeasurementPointsFile {
  readonly change: { readonly open: ChangePoint; readonly sealed: ChangePoint }
  readonly sealedCandidates: SealedCandidatesPoint
  readonly infraSwap: InfraSwapPoint
}

const points = loadMeasurementPoints(repositoryRoot)
assertBothSidesExerciseTheSameRule(points)

const measurementPoints = JSON.parse(
  readFileSync(join(repositoryRoot, 'medicao', 'pontos.json'), 'utf8'),
) as MeasurementPointsFile
const changePoint = measurementPoints.change.open
const sealedPoint = measurementPoints.change.sealed
const sealedCandidates = measurementPoints.sealedCandidates
const infraSwapPoint = measurementPoints.infraSwap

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
    baselineTagExists(repositoryRoot, sealedPoint.from),
    ...ARCHITECTURES.map((architecture) =>
      measurementTagExists(
        repositoryRoot,
        sealedPoint.architectures[architecture]?.to ?? '<missing in pontos.json>',
      ),
    ),
    measurementTagExists(repositoryRoot, sealedPoint.replayAgainst),
    baselineTagExists(repositoryRoot, infraSwapPoint.from),
    ...ARCHITECTURES.map((architecture) =>
      measurementTagExists(
        repositoryRoot,
        infraSwapPoint.architectures[architecture]?.to ?? '<missing in pontos.json>',
      ),
    ),
  ],
  'yarn medir',
)

/**
 * Quantos casos a tabela de conformidade tinha na árvore de uma ref.
 *
 * ELE EXISTE PARA QUE `conformanceCasesAdded` NÃO SEJA UM LITERAL. Um número
 * escrito à mão ali seria um campo publicado que não deriva de nada: a tabela
 * poderia crescer, encolher ou ser reescrita, e o artefato continuaria dizendo
 * "5". É o mesmo modo de falha que este repositório já encontrou uma vez, num
 * campo que publicaria uma mentira em silêncio.
 */
function conformanceCasesAt(ref: string): number {
  const raw = execFileSync('git', ['-C', repositoryRoot, 'show', `${ref}:fixtures/conformance.json`], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  return (JSON.parse(raw) as { cases: readonly unknown[] }).cases.length
}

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
// O CUSTO DE UMA MUDANÇA NOS DOIS LADOS.
//
// A mesma função serve `change.open` — a mudança #1, a aberta e contaminada —
// e `change.sealed` — a #2, a lacrada e sorteada. Medi-las com código
// diferente seria a forma mais discreta de as duas deixarem de ser
// comparáveis, e é a mesma razão pela qual a tabela de conformidade existe.
// ---------------------------------------------------------------------------

interface SideMeasurement {
  readonly filesTouched: ReturnType<typeof countFilesTouched>
  readonly lines: Readonly<Record<string, number>>
  readonly layersTouched: readonly string[]
  readonly layersTouchedCount: number
}

/** O diff de um lado, restrito aos caminhos daquele lado. */
function measureSide(from: string, to: string, pathspec: readonly string[]): SideMeasurement {
  const entries = diffNumstat({ repository: repositoryRoot, from, to, pathspec })
  const ignoringWhitespace = diffNumstat({
    repository: repositoryRoot,
    from,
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

interface ChangeMeta {
  readonly rules: readonly string[]
  readonly codes: readonly string[]
  readonly source: string
  readonly contaminationReason: readonly string[]
  readonly implementationOrderNote: string
  /** O pino literal de testes que o replay daquela mudança executa. */
  readonly expectedTestsReplayed: number
  readonly thresholdNote: readonly string[]
  readonly sharedNote: readonly string[]
}

function measureChange(point: ChangePoint, meta: ChangeMeta): Record<string, unknown> {
  const sides = new Map<Architecture, SideMeasurement>()
  for (const architecture of ARCHITECTURES) {
    const side = point.architectures[architecture]
    if (side === undefined) throw new Error(`no change point for ${architecture}`)
    sides.set(architecture, measureSide(point.from, side.to, side.pathspec))
  }

  // O replay, UMA vez, contra a ponta final — ver `replayAgainstNote` em
  // `medicao/pontos.json` para o porquê.
  const allTouchedLayers = [
    ...new Set(
      ARCHITECTURES.flatMap((architecture) => sides.get(architecture)?.layersTouched ?? []),
    ),
  ].sort((left, right) => left.localeCompare(right))

  const replay = replayBaselineSuite({
    repository: repositoryRoot,
    baselineRef: point.from,
    changedRef: point.replayAgainst,
    touchedLayers: allTouchedLayers,
    runner: createVitestRunner(repositoryRoot),
    nodeModulesFrom: repositoryRoot,
  })
  assertSuiteActuallyRan(replay, meta.expectedTestsReplayed)

  const shared = measureSide(point.from, point.replayAgainst, point.sharedPathspec)

  const change: Record<string, unknown> = {
    rules: meta.rules,
    codes: meta.codes,
    source: meta.source,
    contaminated: point.contaminated,
    contaminationReason: meta.contaminationReason,
    implementationOrder: point.implementationOrder,
    implementationOrderNote: meta.implementationOrderNote,
    from: { ref: point.from, commit: resolveRef(repositoryRoot, point.from) },
    conformanceCasesBefore: conformanceCasesAt(point.from),
    conformanceCasesAfter: conformanceCasesAt(point.replayAgainst),
    conformanceCasesAdded:
      conformanceCasesAt(point.replayAgainst) - conformanceCasesAt(point.from),
    baselineSuiteReplay: {
      replayedAgainst: {
        ref: point.replayAgainst,
        commit: resolveRef(repositoryRoot, point.replayAgainst),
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
    const side = point.architectures[architecture]
    const measured = sides.get(architecture)
    if (side === undefined || measured === undefined) {
      throw new Error(`no change measurement for ${architecture}`)
    }

    change[architecture] = {
      to: { ref: side.to, commit: resolveRef(repositoryRoot, side.to) },
      pathspec: side.pathspec,
      filesTouched: measured.filesTouched,
      lines: measured.lines,
      layersTouched: measured.layersTouched,
      layersTouchedCount: measured.layersTouchedCount,
      publicSurfaceDeltaLines: measurePublicSurface({
        repository: repositoryRoot,
        from: point.from,
        to: side.to,
        architectureRoot: ARCHITECTURE_ROOTS[architecture],
        nodeModulesFrom: repositoryRoot,
      }),
      baselineSuiteReplay: classifyReplayFailuresForArchitecture(
        replay.outcomes,
        architecture,
        measured.layersTouched,
      ),
    }
  }

  // O limiar pré-registrado, aplicado DEPOIS de os dois lados estarem medidos
  // e sem olhar para mais nada — ver `medicao/metrics/threshold.ts`. O veredito
  // é publicado com a conta inteira, e não só com a conclusão: quem discordar
  // precisa discordar de um critério nomeado, não de uma frase.
  const thresholdInputFor = (architecture: Architecture): ThresholdInput => {
    const measured = sides.get(architecture)
    const published = change[architecture] as
      | { readonly baselineSuiteReplay: { readonly failuresOutsideTouchedLayers: number } }
      | undefined
    if (measured === undefined || published === undefined) {
      throw new Error(`no threshold input for ${architecture}`)
    }
    return {
      layersTouchedCount: measured.layersTouchedCount,
      filesTouchedProduction: measured.filesTouched.production,
      failuresOutsideTouchedLayers: published.baselineSuiteReplay.failuresOutsideTouchedLayers,
    }
  }

  change['threshold'] = {
    whatThisIs: meta.thresholdNote,
    ...applyThreshold(thresholdInputFor('clean'), thresholdInputFor('ddd')),
  }

  change['shared'] = {
    whatThisIs: meta.sharedNote,
    pathspec: point.sharedPathspec,
    filesTouched: shared.filesTouched,
    lines: shared.lines,
  }

  return change
}

const SHARED_NOTE = [
  'O que a mudança mexeu e não pertence a lado nenhum: o seed, a tabela de',
  'conformidade, o contrato comum das duas fachadas e o glossário. Ele é',
  'medido à parte porque somá-lo a um dos dois lados inflaria aquele lado',
  'com um custo que os dois pagaram juntos — e escondê-lo faria a conta não',
  'fechar com o diff que qualquer leitor consegue rodar.',
]

const changeOpen = measureChange(changePoint, {
  rules: ['R7'],
  codes: ['SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED'],
  source: 'docs/mudanca-planejada.md',
  contaminationReason: [
    'O texto desta mudança está publicado no README deste repositório desde o',
    'primeiro commit, está na §6.2 do spec e está no plano de implementação.',
    'As duas arquiteturas foram escritas por quem a conhecia, e nada pode',
    'desfazer isso. Os números abaixo são publicáveis e comparáveis entre os',
    'dois lados; o que eles NÃO são é evidência limpa sobre custo de mudança.',
    'A conclusão do repositório se apoia na mudança #2, sorteada na Task 6.',
  ],
  implementationOrderNote:
    'Clean primeiro, DDD depois. A mudança #2 inverte, para que a vantagem de ' +
    'ser o segundo — já tendo pensado o problema uma vez — não caia sempre do ' +
    'mesmo lado.',
  expectedTestsReplayed: BASELINE_SUITE_TESTS_REPLAYED,
  thresholdNote: [
    'O limiar pré-registrado de `docs/mudancas-lacradas.lock`, aplicado por',
    '`medicao/metrics/threshold.ts`. Ele foi escrito antes de existir número',
    'nenhum, e é por isso que ele vale: decidir o que conta como diferença',
    'material depois de ver os números é escolher a régua pelo resultado.',
    '',
    'ESTE VEREDITO É SOBRE A MUDANÇA CONTAMINADA. Ele calibra o instrumento;',
    'a conclusão do repositório é a do `change.sealed`.',
  ],
  sharedNote: SHARED_NOTE,
})

const changeSealed = measureChange(sealedPoint, {
  rules: ['R8', 'R9', 'R10'],
  codes: [
    'UNCOVERED_WITHOUT_JUSTIFICATION',
    'UNNECESSARY_SUBSTITUTION_REASON',
    'SUBSTITUTION_REASON_TOO_SHORT',
  ],
  source: 'docs/mudancas-lacradas/b.md',
  contaminationReason: [
    'NÃO CONTAMINADA, e é o que separa esta mudança da #1. O texto dela foi',
    'escrito — junto com os outros dois do pool — antes de existir uma linha',
    'de implementação, e qual dos três seria implementado foi decidido por uma',
    'rodada da rede drand que ainda não existia quando o lacre foi commitado.',
    'Ver o bloco `draw`.',
    '',
    'O QUE CONTINUA SEM SER REMOVIDO: o autor conhece as três candidatas desde',
    'a Task 1. O contrapeso é `seamsUsedOnlyByTheDrawnChange`, que é indício',
    'contado e não prova de intenção.',
  ],
  implementationOrderNote:
    'DDD primeiro, Clean depois — o inverso da mudança #1. A alternância é a ' +
    'contramedida declarada contra a fluência desigual do autor: a vantagem de ' +
    'ser o segundo não pode cair sempre do mesmo lado.',
  expectedTestsReplayed: SEALED_SUITE_TESTS_REPLAYED,
  thresholdNote: [
    'O limiar pré-registrado de `docs/mudancas-lacradas.lock`, aplicado por',
    '`medicao/metrics/threshold.ts`. Ele foi escrito antes de existir número',
    'nenhum, e antes de o sorteio decidir qual das três candidatas seria',
    'implementada.',
    '',
    'ESTE É O VEREDITO QUE O ADR PUBLICA. `change.open` calibrou o',
    'instrumento; a conclusão do repositório é esta.',
  ],
  sharedNote: SHARED_NOTE,
})

// ---------------------------------------------------------------------------
// infraSwap — a troca de infraestrutura.
//
// A RESSALVA ESTÁ DENTRO DO BLOCO, e ela foi escrita antes de o número
// existir: zero em `outsideInfraFilesChanged` é confirmação de que a
// arquitetura tem porta de repositório, não descoberta. Ver
// `medicao/metrics/infra-swap.ts` e `medicao/pontos.json`.
//
// ELE É MEDIDO CONTRA A `baseline`, e não contra a ponta da mudança #1. A
// branch `measure/infra-swap` saiu da tag `baseline` de propósito, para que o
// custo da troca de persistência não viesse somado ao da mudança #1 — os dois
// efeitos seriam inseparáveis num diff só.
// ---------------------------------------------------------------------------

const infraSwap: Record<string, unknown> = {
  whatThisIs: infraSwapPoint.whatThisIs,
  driver: 'pg',
  orm: null,
  ormNote: [
    'SEM ORM, DE PROPÓSITO, e a escolha muda o resultado desta medição em',
    'relação a quem escolhesse TypeORM. Um ORM com decorator na entidade poria',
    'anotação de persistência dentro do domínio, que é a violação de',
    'ignorância de persistência que o DDD nomeia e que `ddd-no-orm-in-domain`',
    'já proibia antes de existir uma linha de `02-ddd/domain/`. O driver cru',
    'evita isso nos dois lados igualmente. O leitor tem direito de saber que',
    'esta foi uma escolha e não um dado.',
  ],
  from: {
    ref: infraSwapPoint.from,
    commit: resolveRef(repositoryRoot, infraSwapPoint.from),
  },
  implementationOrder: infraSwapPoint.implementationOrder,
  portsSwapped: ['PrescriptionRepository'],
  portsSwappedNote: [
    'A ÚNICA PORTA QUE ESCREVE é a de prescrição, e é a única trocada. As de',
    'paciente, medicamento, prescritor e interação continuam lendo',
    '`fixtures/seed.json` em memória nos DOIS lados: elas são dado de',
    'referência — o controle metodológico compartilhado —, e trocá-las por',
    'tabelas faria as duas implementações divergirem do seed sem acrescentar',
    'nada à comparação.',
    '',
    'O lado Clean trocou também o `IdentifierGenerator`, que é porta separada',
    'ali e parte do repositório no lado DDD (`nextIdentity`). Isso é diferença',
    'de MODELAGEM e aparece como um arquivo a mais de um lado; não é trabalho',
    'a mais.',
  ],
}

for (const architecture of ARCHITECTURES) {
  const infraPoint = infraSwapPoint.architectures[architecture]
  if (infraPoint === undefined) throw new Error(`no infra swap point for ${architecture}`)
  infraSwap[architecture] = measureInfraSwapSide(
    repositoryRoot,
    infraSwapPoint.from,
    architecture,
    infraPoint,
  )
}

// ---------------------------------------------------------------------------
// draw — o sorteio da mudança #2.
//
// Derivado em `medicao/metrics/draw.ts` a partir do lacre e de
// `medicao/sorteio.json`, e de mais nada. Nenhum valor abaixo é digitado: o
// `index` sai da `randomness` por aritmética, o `drawnId` sai da posição no
// lacre, e os três `sha256` saem dos bytes dos arquivos revelados.
// ---------------------------------------------------------------------------

const draw = deriveDraw(repositoryRoot)

const drawBlock = {
  whatThisIs: [
    'O SORTEIO DA MUDANÇA #2, o mecanismo inteiro em números conferíveis.',
    '',
    'A rodada foi pinada em `docs/mudancas-lacradas.lock`, que é o primeiro',
    'commit deste repositório depois do README — antes de existir uma linha de',
    'implementação. Quando o lacre foi escrito, a rodada corrente da rede era a',
    `${draw.observedRoundAtSealing}; a pinada foi a ${draw.round}, ${draw.roundsAhead} rodadas à frente, e`,
    'portanto um valor que ainda não existia e que o autor não tinha como',
    'escolher.',
    '',
    'COMO UM TERCEIRO CONFERE, hoje ou em cinco anos:',
    '  curl <api>/public/<round> e compare `randomness` com o que está aqui;',
    '  index = Number(BigInt("0x" + randomness) % 3n);',
    '  o id sorteado é `candidates.items[index].id` do lacre.',
    'A verificação da ASSINATURA contra a chave pública da rede é',
    '`medicao/verificar-assinatura.mjs`, script separado e opcional — ele',
    'depende de rede e por isso NÃO entra no CI.',
  ],
  method: draw.method,
  methodNote:
    draw.method === 'drand'
      ? 'A rede respondeu; o fallback manual do lacre não foi usado. Escolher ' +
        'manualmente e descrever como sorteio não era uma opção.'
      : 'FALLBACK MANUAL. A rede estava inacessível e a escolha foi do autor. ' +
        'Tudo o que o lacre garantia sobre imprevisibilidade cai aqui.',
  network: draw.network,
  chainHash: draw.chainHash,
  round: draw.round,
  roundTimeUtc: draw.roundTimeUtc,
  observedRoundAtSealing: draw.observedRoundAtSealing,
  roundsAhead: draw.roundsAhead,
  randomness: draw.randomness,
  signature: draw.signature,
  sha256OfSignature: draw.sha256OfSignature,
  sha256OfSignatureNote: [
    'A `randomness` de uma rodada do drand É o sha256 da assinatura dela. Os',
    'dois valores saem lado a lado em vez de um booleano "confere": um',
    'booleano que o medidor garante ser `true` nunca poderia ser `false`.',
    '',
    'O que esta igualdade prova: o número que decidiu o sorteio está amarrado',
    'à assinatura publicada. O que ela NÃO prova: que a assinatura é da rede —',
    'isso exige a chave pública e está em `medicao/verificar-assinatura.mjs`.',
  ],
  index: draw.index,
  drawnId: draw.drawnId,
  drawnFile: `docs/mudancas-lacradas/${draw.drawnId}.md`,
  candidateIds: draw.candidateIds,
  revealed: draw.revealed.map((candidate) => ({
    id: candidate.id,
    file: candidate.file,
    // AS DUAS STRINGS, e não um booleano "confere". Um booleano que o medidor
    // garante ser `true` — ele lança quando não é — nunca poderia aparecer
    // `false` aqui, e seria um campo publicado que não deriva de nada.
    // `sha256Recomputed` sai dos bytes do arquivo revelado e `sha256InLock`
    // sai do lacre; quem lê compara.
    sha256Recomputed: candidate.sha256Actual,
    sha256InLock: candidate.sha256Expected,
  })),
  revealedNote: [
    'OS TRÊS TEXTOS ESTÃO NO REPOSITÓRIO, inclusive os dois não sorteados.',
    'Esconder os perdedores tiraria do leitor a única forma de julgar se o',
    'pool era honesto — se as três atravessavam mesmo três camadas, se cada',
    'uma acrescentava dado persistido, e se elas estressavam partes',
    'diferentes do modelo.',
  ],
}

// ---------------------------------------------------------------------------
// seamsUsedOnlyByTheDrawnChange — o backstop anti-acomodação.
//
// Ver `medicao/metrics/seam-usage.ts` para a ameaça que ele endereça e para o
// que ele NÃO prova. Os três candidatos entram; a lista da sorteada é derivada
// do diff e a das outras duas é declarada pelo autor, e o campo `derivedFrom`
// de cada bloco diz qual é qual.
// ---------------------------------------------------------------------------

const seamsByCandidate: Record<string, unknown> = {}
for (const candidate of sealedCandidates.items) {
  // O rótulo tem de concordar com o método. `derivedFrom: "declaration"` numa
  // candidata que o medidor deriva do diff — ou o contrário — publicaria uma
  // medida com o nome da outra, e as três deixariam de ser comparáveis pelo
  // motivo que o próprio bloco existe para declarar.
  if (candidate.drawn !== (candidate.derivedFrom === 'diff')) {
    throw new Error(
      `candidate ${candidate.id} says drawn=${candidate.drawn} and derivedFrom=` +
        `"${candidate.derivedFrom}". The drawn candidate is derived from the diff and the ` +
        'others are declared; the label must say which one it is.',
    )
  }

  const perArchitecture: Record<string, unknown> = {}
  for (const architecture of ARCHITECTURES) {
    const declared = candidate.architectures[architecture]
    if (declared === undefined) {
      throw new Error(`candidate ${candidate.id} declares nothing for ${architecture}`)
    }

    const usedNames = candidate.drawn
      ? seamsTouchedByDiff({
          repositoryRoot,
          baselineRef: sealedPoint.from,
          to: sealedPoint.architectures[architecture]?.to ?? '<missing in pontos.json>',
          pathspec: sealedPoint.architectures[architecture]?.pathspec ?? [],
          architecture,
        })
      : (declared.baselineSeamsUsed ?? [])

    // O guarda do insumo: a candidata sorteada NÃO declara a lista — ela sai
    // do diff —, e as outras duas NÃO podem derivá-la, porque não têm diff.
    // Trocar um pelo outro publicaria uma medida com o rótulo da outra.
    if (candidate.drawn && declared.baselineSeamsUsed !== undefined) {
      throw new Error(
        `candidate ${candidate.id} is the drawn one and declares baselineSeamsUsed. ` +
          'The drawn candidate has a diff, and the diff is the measurement.',
      )
    }
    if (!candidate.drawn && declared.baselineSeamsUsed === undefined) {
      throw new Error(
        `candidate ${candidate.id} was not drawn and declares no baselineSeamsUsed. ` +
          'Without a diff there is nothing to derive, and an empty list by accident ' +
          'would publish zero seams without a consumer by having looked at nothing.',
      )
    }

    perArchitecture[architecture] = reportCandidateSeams({
      repositoryRoot,
      baselineRef: sealedPoint.from,
      architecture,
      derivedFrom: candidate.derivedFrom,
      usedNames,
      newNames: declared.newSeamsRequired,
    })
  }

  seamsByCandidate[candidate.id] = {
    drawn: candidate.drawn,
    file: candidate.file,
    summary: candidate.summary,
    derivedFrom: candidate.derivedFrom,
    declarationReason: candidate.declarationReason,
    ...perArchitecture,
  }
}

const seamsUsedOnlyByTheDrawnChange = {
  whatThisIs: sealedCandidates.whatThisIs,
  criterion: sealedCandidates.criterion,
  declarationNote: sealedCandidates.declarationNote,
  measuredAgainst: {
    ref: sealedPoint.from,
    commit: resolveRef(repositoryRoot, sealedPoint.from),
    note: [
      'O INVENTÁRIO É O DA TAG `baseline` E NÃO O DA ÁRVORE DE HOJE, e a',
      'diferença é o ponto. `baselineSeams`, mais acima neste arquivo, é',
      'medido sobre a árvore de trabalho e já inclui as portas que as duas',
      'mudanças e a troca de infraestrutura acrescentaram. Medir a costura da',
      'candidata sorteada contra esse inventário responderia "a porta que a',
      'mudança criou existe", que é uma tautologia com cara de achado.',
    ],
  },
  howToReadTheZero: [
    'ZERO É AUSÊNCIA DE EVIDÊNCIA DE COSTURA, não evidência de ausência.',
    'Nenhum número deste bloco prova nem desmente intenção: ele conta um',
    'indício, e é tudo o que um repositório de um autor só consegue oferecer.',
    '',
    'E MAIOR QUE ZERO TAMBÉM NÃO É PROVA. Uma interface de SACO DE ATRIBUTOS',
    '— `PatientAttributes`, `PrescribingContextAttributes` — tem zero',
    'consumidores por nome porque todo chamador passa um objeto literal e a',
    'tipagem estrutural aceita sem escrever o tipo. É por isso que',
    '`otherFilesImportingTheModule` sai ao lado de `otherConsumersInBaseline`:',
    'os dois números juntos distinguem "ninguém usa esta costura" de "ninguém',
    'precisou escrever o nome dela".',
  ],
  candidates: seamsByCandidate,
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
    'ESTADO: Task 5. `isolation`, `dependencyRule` e `baselineSeams` descrevem',
    'a árvore atual; `change.open` descreve o custo da mudança #1 nos dois',
    'lados; `infraSwap` descreve o custo de trocar memória por Postgres nos',
    'dois lados. `change.sealed`, `draw` e `seamsUsedOnlyByTheDrawnChange`',
    'entram na Task 6.',
    '',
    'AS DUAS MEDIÇÕES DE DIFF SAEM DO MESMO PONTO — a tag `baseline` — e por',
    'isso NÃO se somam nem se contaminam. `change.open` mede',
    '`baseline → measure/change-1/*` e `infraSwap` mede',
    '`baseline → measure/infra-swap/*`. As duas branches saíram da `baseline`',
    'e se encontram aqui, na `main`.',
    '',
    'A RESSALVA DO `infraSwap`, escrita antes de o número existir:',
    '`outsideInfraFilesChanged = 0` é confirmação de que a arquitetura tem',
    'porta de repositório, não descoberta. O bloco traz a ressalva inteira, e',
    'traz também os casos em que ela NÃO deu zero, com o nome dos arquivos.',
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
  draw: drawBlock,
  change: { open: changeOpen, sealed: changeSealed },
  seamsUsedOnlyByTheDrawnChange,
  infraSwap,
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
