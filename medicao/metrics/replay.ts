// Replay da suíte do `baseline` sobre a árvore pós-mudança.
//
// "Testes quebrados" (§6.3 do spec) parece simples e não é. O que este módulo
// mede: pega a árvore DEPOIS da mudança, sobrescreve TODOS os `*.spec.ts` pelos
// da tag `baseline`, roda, e classifica cada falha pela camada do arquivo de
// teste. Três resultados distintos, e os três têm campo próprio:
//
//   - `failuresInTouchedLayers`  — esperado e inofensivo: a regra velha foi
//     substituída e o teste velho a afirmava.
//   - `failuresOutsideTouchedLayers` — ESTE é o sinal. Uma mudança de regra de
//     domínio que derruba um teste de outra camada é precisamente o que a
//     arquitetura em camadas existe para evitar.
//   - `compiles: false` — a suíte antiga nem constrói, porque a mudança removeu
//     um símbolo que ela usava. É a forma mais severa de quebra e NÃO pode ser
//     reportada como "0 falhas".
//
// E o guarda contra a métrica ficar verde pelo motivo errado: um replay que não
// encontrou arquivo nenhum reporta zero falhas com cara de sucesso. Por isso
// `assertSuiteActuallyRan` existe e por isso ela compara contra um número
// LITERAL, nunca contra `> 0`.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ARCHITECTURE_ROOTS, LAYERS, classify, type Architecture } from './layers.ts'

/** O resultado de um teste, sem nada que mude entre duas execuções. */
export interface TestOutcome {
  /** Caminho relativo à raiz da árvore testada, com `/`. */
  readonly file: string
  /** Nome completo (`describe` + `it`). */
  readonly name: string
  readonly status: string
}

export interface SuiteRun {
  /** `false` quando algum arquivo de teste nem chegou a ser coletado. */
  readonly compiles: boolean
  /** Quantos testes de fato executaram. Zero é sempre suspeito. */
  readonly testsExecuted: number
  readonly outcomes: readonly TestOutcome[]
  /** Arquivos que falharam na coleta, ordenados. */
  readonly collectionFailures: readonly string[]
}

/**
 * O relatório JSON do vitest traz `duration` em cada asserção e `startTime` no
 * topo. Nada disso entra no artefato versionado: um `results.json` com
 * milissegundo dentro falha o `git diff --exit-code` do CI em TODA execução, e
 * um guarda que falha sempre é removido por incômodo — que é como guardas
 * morrem. Esta função extrai `{file, name, status}`, ordena, e descarta tempo.
 */
export function normalizeVitestReport(report: unknown, root: string): SuiteRun {
  const parsed = report as {
    testResults?: ReadonlyArray<{
      name?: string
      status?: string
      assertionResults?: ReadonlyArray<{ fullName?: string; title?: string; status?: string }>
    }>
  }
  const files = parsed.testResults ?? []
  const normalizedRoot = resolve(root).replaceAll('\\', '/')

  const relativize = (absolute: string): string => {
    const normalized = resolve(absolute).replaceAll('\\', '/')
    return normalized.startsWith(`${normalizedRoot}/`)
      ? normalized.slice(normalizedRoot.length + 1)
      : normalized
  }

  const outcomes: TestOutcome[] = []
  const collectionFailures: string[] = []

  for (const file of files) {
    const relative = relativize(file.name ?? '')
    const assertions = file.assertionResults ?? []
    if (assertions.length === 0 && file.status === 'failed') {
      collectionFailures.push(relative)
      continue
    }
    for (const assertion of assertions) {
      outcomes.push({
        file: relative,
        name: assertion.fullName ?? assertion.title ?? '',
        status: assertion.status ?? 'unknown',
      })
    }
  }

  return {
    compiles: collectionFailures.length === 0,
    testsExecuted: outcomes.length,
    outcomes: [...outcomes].sort(
      (left, right) => left.file.localeCompare(right.file) || left.name.localeCompare(right.name),
    ),
    collectionFailures: [...collectionFailures].sort((left, right) => left.localeCompare(right)),
  }
}

/** Roda uma suíte num diretório e devolve o resultado já normalizado. */
export type SuiteRunner = (workingDirectory: string) => SuiteRun

/**
 * O runner de verdade: invoca o vitest instalado em `repositoryRoot` contra uma
 * árvore arbitrária, com o reporter JSON.
 *
 * O binário é resolvido por caminho explícito em vez de `npx`/`yarn dlx` porque
 * a medição não pode depender de resolução de rede nem da versão que estiver no
 * PATH; e o `--outputFile` evita ter de separar o JSON do que o vitest escreve
 * em stdout.
 */
export function createVitestRunner(repositoryRoot: string): SuiteRunner {
  const vitestEntry = resolve(repositoryRoot, 'node_modules', 'vitest', 'vitest.mjs')
  return (workingDirectory: string): SuiteRun => {
    if (!existsSync(vitestEntry)) {
      throw new Error(`vitest not found at ${vitestEntry} — run \`yarn install\` first`)
    }
    const reportDirectory = mkdtempSync(join(tmpdir(), 'cvd-replay-'))
    const reportFile = join(reportDirectory, 'report.json')
    const run = spawnSync(
      process.execPath,
      [
        vitestEntry,
        'run',
        '--root',
        workingDirectory,
        '--reporter=json',
        `--outputFile=${reportFile}`,
        // "Nenhum arquivo de teste encontrado" NÃO é um erro do vitest aqui: é
        // um resultado, e é o resultado mais perigoso que esta medição pode
        // produzir. Deixar o vitest morrer com código 1 e sem relatório
        // esconderia o caso atrás de uma exceção de infraestrutura; deixá-lo
        // reportar zero testes põe o caso na mão de `assertSuiteActuallyRan`,
        // que é quem tem a mensagem certa para ele.
        '--passWithNoTests',
      ],
      { encoding: 'utf8', cwd: repositoryRoot, maxBuffer: 64 * 1024 * 1024 },
    )
    if (!existsSync(reportFile)) {
      throw new Error(
        `vitest produced no JSON report (exit ${String(run.status)}).\n` +
          `${run.stdout ?? ''}\n${run.stderr ?? ''}`,
      )
    }
    const report: unknown = JSON.parse(readFileSync(reportFile, 'utf8'))
    rmSync(reportDirectory, { recursive: true, force: true })
    return normalizeVitestReport(report, workingDirectory)
  }
}

/** Os `*.spec.ts` que existiam numa ref, ordenados. */
export function listSpecFilesAtRef(repository: string, ref: string): readonly string[] {
  const raw = execFileSync('git', ['-C', repository, 'ls-tree', '-r', '--name-only', '-z', ref], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return raw
    .split('\0')
    .filter((path) => path !== '' && path.endsWith('.spec.ts'))
    .sort((left, right) => left.localeCompare(right))
}

export interface FailureClassification {
  readonly failuresInTouchedLayers: number
  readonly failuresOutsideTouchedLayers: number
  /** Os arquivos de teste que falharam fora das camadas tocadas, ordenados. */
  readonly failuresOutsideTouchedLayersFiles: readonly string[]
}

/**
 * A classificação por ARQUITETURA, que é a que o `change.<id>` publica.
 *
 * Ela existe porque `classifyReplayFailures` responde a uma pergunta sobre uma
 * árvore inteira, e a comparação precisa de uma pergunta por lado. As três
 * caixas abaixo são contadas uma a uma, numa passada só, e cada falha cai em
 * exatamente uma delas:
 *
 *   `failuresInTouchedLayers` — esperado e inofensivo: a regra velha foi
 *     substituída e o teste velho a afirmava.
 *   `failuresInUntouchedLayersOfTheSameArchitecture` — ESTE é o sinal
 *     arquitetural. Uma mudança de regra de domínio que derruba um teste de
 *     outra camada da MESMA arquitetura é precisamente o que a arquitetura em
 *     camadas existe para evitar.
 *   `failuresInSharedSpecs` — specs que não pertencem a arquitetura nenhuma
 *     (`conformance/`, `fixtures/`, `medicao/`). Elas quebram igual para os
 *     dois lados, porque o que mudou é o controle compartilhado; publicá-las
 *     à parte é o que impede que esse custo comum pareça custo de um dos
 *     lados.
 *
 * Falhas nos specs da OUTRA arquitetura não entram em nenhuma das três: elas
 * são contadas do outro lado, e atribuí-las aqui faria o número de um lado
 * falar do trabalho do outro.
 *
 * `failuresOutsideTouchedLayers` é a soma das duas últimas, e é esse o campo
 * que o limiar pré-registrado do `docs/mudancas-lacradas.lock` lê. As duas
 * parcelas vão publicadas ao lado da soma, para que ninguém precise acreditar
 * nela.
 */
export interface ArchitectureFailureClassification {
  /**
   * AS CAMADAS DESTA ARQUITETURA QUE A MUDANÇA NÃO TOCOU, e este campo é o
   * mais importante do bloco.
   *
   * Ele existe porque `failuresInUntouchedLayersOfTheSameArchitecture` só pode
   * ser maior que zero se houver camada não tocada. Uma mudança que atravessa
   * as QUATRO camadas deixa este conjunto vazio, e aí aquele contador é
   * ZERO POR CONSTRUÇÃO — não porque a arquitetura segurou a mudança, mas
   * porque não sobrou camada onde a falha pudesse aparecer.
   *
   * Publicar a lista é o que separa as duas leituras. Sem ela, um zero
   * vacuoso teria exatamente a mesma cara de um zero informativo — que é a
   * classe de defeito que este repositório tem um guarda inteiro para
   * impedir.
   */
  readonly untouchedLayers: readonly string[]
  readonly failuresInTouchedLayers: number
  readonly failuresInUntouchedLayersOfTheSameArchitecture: number
  readonly failuresInSharedSpecs: number
  readonly failuresOutsideTouchedLayers: number
  readonly failuresOutsideTouchedLayersFiles: readonly string[]
}

/**
 * Classifica cada falha pela camada do ARQUIVO DE TESTE, não pela camada do
 * código que a falha acusa — é o arquivo de teste que diz de que camada era a
 * expectativa que deixou de valer.
 *
 * Falha num arquivo de teste fora das duas arquiteturas (`conformance/`,
 * `medicao/`) conta como FORA das camadas tocadas: é exatamente o caso de uma
 * mudança de domínio derrubando a tabela de conformidade, e esconder isso
 * apagaria o sinal mais forte que esta métrica pode dar.
 */
export function classifyReplayFailures(
  outcomes: readonly TestOutcome[],
  touchedLayers: readonly string[],
): FailureClassification {
  const touched = new Set(touchedLayers)

  let inside = 0
  let outside = 0
  const outsideFiles = new Set<string>()

  for (const outcome of outcomes) {
    if (outcome.status !== 'failed') continue
    const classification = classify(outcome.file)
    const key =
      classification === null ? null : `${classification.architecture}/${classification.layer}`
    if (key !== null && touched.has(key)) {
      inside += 1
      continue
    }
    outside += 1
    outsideFiles.add(outcome.file)
  }

  return {
    failuresInTouchedLayers: inside,
    failuresOutsideTouchedLayers: outside,
    failuresOutsideTouchedLayersFiles: [...outsideFiles].sort((left, right) =>
      left.localeCompare(right),
    ),
  }
}

/**
 * Classifica as falhas de UM replay do ponto de vista de UMA arquitetura.
 *
 * `touchedLayers` vem no formato `clean/entities` e é só o da arquitetura
 * pedida; passar as camadas das duas faria o lado A considerar "tocada" uma
 * camada que só o lado B mexeu.
 */
export function classifyReplayFailuresForArchitecture(
  outcomes: readonly TestOutcome[],
  architecture: Architecture,
  touchedLayers: readonly string[],
): ArchitectureFailureClassification {
  const touched = new Set(touchedLayers)
  const ownRoot = `${ARCHITECTURE_ROOTS[architecture]}/`

  let inTouched = 0
  let inUntouchedSameArchitecture = 0
  let inShared = 0
  const outsideFiles = new Set<string>()

  for (const outcome of outcomes) {
    if (outcome.status !== 'failed') continue
    const file = outcome.file.replaceAll('\\', '/')
    const classification = classify(file)

    if (classification === null) {
      // Fora das duas arquiteturas: controle compartilhado.
      inShared += 1
      outsideFiles.add(file)
      continue
    }
    if (!file.startsWith(ownRoot)) continue // é da outra arquitetura.

    if (touched.has(`${classification.architecture}/${classification.layer}`)) {
      inTouched += 1
      continue
    }
    inUntouchedSameArchitecture += 1
    outsideFiles.add(file)
  }

  const untouchedLayers = LAYERS[architecture]
    .map((layer) => `${architecture}/${layer}`)
    .filter((layer) => !touched.has(layer))
    .sort((left, right) => left.localeCompare(right))

  return {
    untouchedLayers,
    failuresInTouchedLayers: inTouched,
    failuresInUntouchedLayersOfTheSameArchitecture: inUntouchedSameArchitecture,
    failuresInSharedSpecs: inShared,
    failuresOutsideTouchedLayers: inUntouchedSameArchitecture + inShared,
    failuresOutsideTouchedLayersFiles: [...outsideFiles].sort((left, right) =>
      left.localeCompare(right),
    ),
  }
}

export interface ReplayOptions {
  readonly repository: string
  /** Ref cuja suíte de testes é reaplicada — na prática, a tag `baseline`. */
  readonly baselineRef: string
  /** Ref da árvore de produção sobre a qual a suíte antiga roda. */
  readonly changedRef: string
  /** Camadas tocadas pela mudança, no formato `clean/entities`. */
  readonly touchedLayers: readonly string[]
  readonly runner: SuiteRunner
  /**
   * De onde ligar `node_modules` para dentro da worktree temporária.
   * Normalmente a raiz do próprio repositório.
   */
  readonly nodeModulesFrom: string
}

export interface ReplayReport extends SuiteRun, FailureClassification {
  /** Quantos `*.spec.ts` da baseline foram reaplicados. */
  readonly specFilesReplayed: number
}

/** Remove um link de diretório sem tocar no alvo. */
function removeDirectoryLink(path: string): void {
  if (!existsSync(path)) return
  // No Windows, uma junction se remove com `rmdir`; no POSIX, um symlink de
  // diretório se remove com `unlink`. Nunca `rm -r`: isso apagaria o ALVO,
  // que aqui é o `node_modules` do repositório de verdade.
  try {
    unlinkSync(path)
  } catch {
    rmdirSync(path)
  }
}

/**
 * Prepara uma worktree no estado pós-mudança, sobrescreve todos os `*.spec.ts`
 * pelos da baseline, roda a suíte e classifica as falhas.
 *
 * Usa `git worktree` em vez de mexer na árvore de trabalho real por um motivo
 * prático e um metodológico: o prático é que medir não pode sujar o repositório
 * de quem mede; o metodológico é que a árvore medida precisa ser exatamente a
 * de uma ref, e não "a ref mais o que estava aberto no editor".
 */
export function replayBaselineSuite(options: ReplayOptions): ReplayReport {
  const parent = mkdtempSync(join(tmpdir(), 'cvd-worktree-'))
  const worktree = join(parent, 'tree')
  const git = (...args: readonly string[]): string =>
    execFileSync('git', ['-C', options.repository, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })

  try {
    git('worktree', 'add', '--detach', worktree, options.changedRef)

    // `node_modules` por link em vez de cópia: são centenas de megabytes e a
    // worktree é descartada em seguida. `'junction'` é ignorado fora do
    // Windows, onde um symlink de diretório já basta e não pede privilégio.
    symlinkSync(
      resolve(options.nodeModulesFrom, 'node_modules'),
      join(worktree, 'node_modules'),
      'junction',
    )

    // Fora os specs da baseline, nenhum spec sobrevive: o replay é sobre a
    // suíte ANTIGA inteira, e deixar um spec novo rodando junto mediria outra
    // coisa.
    for (const spec of listSpecFilesAtRef(options.repository, options.changedRef)) {
      const absolute = join(worktree, spec)
      if (existsSync(absolute)) unlinkSync(absolute)
    }

    const baselineSpecs = listSpecFilesAtRef(options.repository, options.baselineRef)
    if (baselineSpecs.length > 0) {
      execFileSync(
        'git',
        ['-C', worktree, 'checkout', options.baselineRef, '--', ...baselineSpecs],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      )
    }

    const run = options.runner(worktree)
    return {
      ...run,
      ...classifyReplayFailures(run.outcomes, options.touchedLayers),
      specFilesReplayed: baselineSpecs.length,
    }
  } finally {
    removeDirectoryLink(join(worktree, 'node_modules'))
    try {
      git('worktree', 'remove', '--force', worktree)
    } catch {
      rmSync(worktree, { recursive: true, force: true })
      git('worktree', 'prune')
    }
    rmSync(parent, { recursive: true, force: true })
  }
}

/**
 * O guarda do replay. Compara contra um número LITERAL esperado, nunca contra
 * uma desigualdade: uma regressão de 40 testes para 4 passa verde em
 * `toBeGreaterThan(1)`, e o repositório irmão já pagou por essa lição.
 */
export function assertSuiteActuallyRan(run: SuiteRun, expectedTestsExecuted: number): void {
  if (run.testsExecuted === 0) {
    throw new Error(
      'the replayed suite executed ZERO tests. A replay that found no spec file reports ' +
        'zero failures and looks like success; it is not. Check that the baseline ref has ' +
        '*.spec.ts files and that they were copied into the work tree.',
    )
  }
  if (run.testsExecuted !== expectedTestsExecuted) {
    throw new Error(
      `the replayed suite executed ${run.testsExecuted} tests, expected exactly ` +
        `${expectedTestsExecuted}. If the suite legitimately grew, update the pinned number ` +
        'on purpose — do not relax it into an inequality.',
    )
  }
}
