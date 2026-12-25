// `yarn medir` — o ponto de entrada do medidor.
//
// Ele produz `medicao/results.json`, o artefato versionado deste repositório,
// guardado no CI por `git diff --exit-code`. Duas execuções têm de produzir o
// arquivo byte a byte idêntico: sem relógio, sem aleatoriedade, globs
// ordenados, algoritmo de diff pinado e tags resolvidas para SHA.
//
// ESTADO NA TASK 3: as duas arquiteturas existem e passam na mesma tabela de
// conformidade, então o medidor tem o que medir pela primeira vez. Os três
// blocos ligados aqui são os que NÃO dependem de diff entre tags:
//
//   isolation      — o primeiro teste da §6.3, contado sobre os dois specs de
//                    R2 apontados por `medicao/pontos.json`;
//   dependencyRule — regras declaradas, regras com fixture negativa, violações
//                    e `filesUnclassified`, que tem de ser 0;
//   baselineSeams  — o inventário de pontos de extensão de que a métrica
//                    `seamsUsedOnlyByTheDrawnChange` da Task 6 vai precisar, e
//                    que só vale alguma coisa se for tirado ANTES do sorteio.
//
// POR QUE `baselineTagExists` NÃO É PRÉ-CONDIÇÃO AQUI, dito porque é um
// afrouxamento em relação à Task 1 e afrouxamento calado é como um guarda
// morre: a tag `baseline` é criada no FIM desta task, depois de o
// `results.json` existir e estar commitado. Exigi-la agora tornaria
// `yarn medir` impossível de rodar exatamente na task que o liga. Nenhum dos
// três blocos acima olha para um diff, então nenhum deles depende da tag. Ela
// volta a ser pré-condição na Task 4, junto com `change.open`, que é o
// primeiro bloco calculado por diff — e `medicao/preconditions.ts` continua
// lá, intacto e testado, para isso.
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
import { measureInfraSwapSide, type InfraSwapPoint } from './metrics/infra-swap.ts'
import { resolveRef } from './metrics/diff.ts'

const repositoryRoot = process.cwd()
const ARCHITECTURES: readonly Architecture[] = ['clean', 'ddd']

interface MeasurementPointsFile {
  readonly infraSwap: InfraSwapPoint
}

const infraSwapPoint = (
  JSON.parse(
    readFileSync(join(repositoryRoot, 'medicao', 'pontos.json'), 'utf8'),
  ) as MeasurementPointsFile
).infraSwap

requireAll(
  [
    architecturesExist(repositoryRoot),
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

const points = loadMeasurementPoints(repositoryRoot)
assertBothSidesExerciseTheSameRule(points)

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
// infraSwap — a troca de infraestrutura.
//
// A RESSALVA ESTÁ NO BLOCO, e ela foi escrita antes de o número existir: zero
// em `outsideInfraFilesChanged` é confirmação e não descoberta. Ver
// `medicao/metrics/infra-swap.ts` e `medicao/pontos.json`.
// ---------------------------------------------------------------------------

const infraSwap: Record<string, unknown> = {
  whatThisIs: infraSwapPoint.whatThisIs,
  driver: 'pg',
  orm: null,
  ormNote: [
    'SEM ORM, DE PROPÓSITO, e a escolha muda o resultado desta medição em',
    'relação a quem escolhesse TypeORM. Um ORM com decorator na entidade poria',
    'anotação de persistência dentro do domínio, que é a violação de',
    'ignorância de persistência que o DDD nomeia e que',
    '`ddd-no-orm-in-domain` já proibia antes de existir uma linha de',
    '`02-ddd/domain/`. O driver cru evita isso nos dois lados igualmente. O',
    'leitor tem direito de saber que esta foi uma escolha e não um dado.',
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
    'ali e parte do repositório no lado DDD (`nextIdentity`). Isso é',
    'diferença de MODELAGEM e aparece como um arquivo a mais de um lado; não',
    'é trabalho a mais.',
  ],
}

for (const architecture of ARCHITECTURES) {
  const point = infraSwapPoint.architectures[architecture]
  if (point === undefined) throw new Error(`no infra swap point for ${architecture}`)
  infraSwap[architecture] = measureInfraSwapSide(
    repositoryRoot,
    infraSwapPoint.from,
    architecture,
    point,
  )
}

const results = {
  notes: [
    'O ARTEFATO VERSIONADO deste repositório. Gerado por `yarn medir`, guardado',
    'no CI por `git diff --exit-code`. Nenhum número do README, do',
    '`medicao/README.md` ou do ADR pode existir sem campo correspondente aqui.',
    '',
    'ESTADO NESTE BRANCH: `measure/infra-swap`, saído da tag `baseline` e não',
    'da `main`. `isolation`, `dependencyRule` e `baselineSeams` descrevem a',
    'árvore deste branch; `infraSwap` mede a troca de persistência contra a',
    '`baseline`. `change.open` NÃO aparece aqui de propósito: ele é da `main`,',
    'e as três medições saem do mesmo ponto justamente para não se',
    'contaminarem. Os dois blocos se encontram no merge.',
    '',
    'A RESSALVA DO `infraSwap`, escrita antes de o número existir:',
    '`outsideInfraFilesChanged = 0` é confirmação de que a arquitetura tem',
    'porta de repositório, não descoberta. O bloco traz a ressalva inteira.',
    '',
    'CONTAGEM DE CAMADAS E DE REGRAS ENTRE ARQUITETURAS É COMPARÁVEL COMO',
    'CONTAGEM E NÃO COMO SEMÂNTICA. A camada `entities` do Clean e a camada',
    '`domain` do DDD ocupam a mesma posição e não são o mesmo objeto; quatro',
    'regras de um lado e quatro do outro não dizem que os dois são igualmente',
    'rígidos. O que se compara é "cada lado violou a sua própria regra',
    'declarada?" (0 nos dois) e "cada regra declarada tem fixture que a',
    'dispara?".',
    '',
    'ORDEM DE IMPLEMENTAÇÃO, registrada porque o plano a trata como',
    'contramedida de viés: o `01-clean` foi escrito na Task 2 e o `02-ddd` na',
    'Task 3, por AGENTES SEPARADOS, e o do `02-ddd` foi proibido de ler o',
    '`01-clean` — ele construiu a partir do glossário e da tabela de',
    'conformidade. A mudança #2 inverte a ordem.',
  ],
  schemaVersion: 1,
  architectures: ARCHITECTURES,
  conformanceCases: 13,
  isolation,
  dependencyRule,
  baselineSeams,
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
