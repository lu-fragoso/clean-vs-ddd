// O medidor, testado antes de existir o que medir.
//
// Toda asserção de contagem neste arquivo é um PINO LITERAL. Nenhuma é uma
// desigualdade, e isso não é preciosismo: uma regressão de 5 para 50 arquivos
// tocados passa verde em `toBeGreaterThan(1)`, e o repositório irmão já pagou
// seis vezes por essa lição. Quando um número aqui mudar, ou o medidor mudou ou
// a fixture mudou, e nos dois casos alguém tem de olhar.
//
// Os números saem da fixture, que está escrita por extenso em
// `medicao/fixtures/build-fixture-repository.ts`: o diff é conhecido de
// antemão porque os dois lados do diff estão lá.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  BASELINE_SPEC_FILES,
  BASELINE_TESTS_EXECUTED,
  buildFixtureRepository,
  type FixtureRepository,
} from './fixtures/build-fixture-repository.ts'
import {
  buildNumstatArguments,
  countFilesTouched,
  diffNumstat,
  parseNumstat,
  sumLines,
} from './metrics/diff.ts'
import { assertEverythingClassified, classify, classifyAll } from './metrics/layers.ts'
import {
  assertBothSidesExerciseTheSameRule,
  countArrangeStatements,
  countCollaboratorDoubles,
  loadMeasurementPoints,
  type IsolationPoint,
} from './metrics/isolation.ts'
import {
  assertSuiteActuallyRan,
  classifyReplayFailures,
  createVitestRunner,
  listSpecFilesAtRef,
  normalizeVitestReport,
  replayBaselineSuite,
} from './metrics/replay.ts'

const REPOSITORY_ROOT = process.cwd()

/**
 * O SHA do commit da baseline da fixture. Fixo porque conteúdo, autor,
 * committer, mensagem e datas são fixos — e pinar isto é a forma mais forte de
 * dizer "a fixture é exatamente esta". Se este número mudar, nenhum outro
 * número deste arquivo quer dizer o que dizia.
 */
const FIXTURE_BASELINE_COMMIT = '083bbee61e83c5f7e602cc5c091ce3835f1c0971'

/** As camadas tocadas pelo cenário `change`, literais e ordenadas. */
const CHANGE_LAYERS_TOUCHED = [
  'clean/adapters',
  'clean/entities',
  'clean/infrastructure',
  'clean/usecases',
]

function resolveRef(repository: string, ref: string): string {
  return execFileSync('git', ['-C', repository, 'rev-parse', `${ref}^{commit}`], {
    encoding: 'utf8',
  }).trim()
}

describe('fixture repository', () => {
  let fixture: FixtureRepository
  beforeAll(() => {
    fixture = buildFixtureRepository('change')
  })
  afterAll(() => fixture.cleanup())

  it('builds a byte-identical baseline commit on every run', () => {
    expect(resolveRef(fixture.path, fixture.baselineRef)).toBe(FIXTURE_BASELINE_COMMIT)
  })

  it('carries exactly the spec files the replay pins depend on', () => {
    expect(listSpecFilesAtRef(fixture.path, fixture.baselineRef)).toEqual([
      '01-clean/entities/rules.spec.ts',
      '01-clean/usecases/issue-prescription.spec.ts',
      '02-ddd/domain/rules.spec.ts',
    ])
    expect(listSpecFilesAtRef(fixture.path, fixture.baselineRef)).toHaveLength(BASELINE_SPEC_FILES)
  })
})

describe('diff metric', () => {
  let fixture: FixtureRepository
  beforeAll(() => {
    fixture = buildFixtureRepository('change')
  })
  afterAll(() => fixture.cleanup())

  it('pins the diff algorithm and rename detection in the arguments it builds', () => {
    const args = buildNumstatArguments({ repository: '.', from: 'a', to: 'b' })
    expect(args).toEqual(['diff', '--numstat', '-z', '--diff-algorithm=histogram', '-M', 'a', 'b'])
  })

  it('adds -w only when whitespace is to be ignored', () => {
    const args = buildNumstatArguments({
      repository: '.',
      from: 'a',
      to: 'b',
      ignoreWhitespace: true,
    })
    expect(args).toContain('-w')
    expect(buildNumstatArguments({ repository: '.', from: 'a', to: 'b' })).not.toContain('-w')
  })

  it('counts with histogram even when the repository config asks for myers', () => {
    // Esta é a falha nomeada no plano: "o padrão do git serve até alguém mudar
    // a config global da máquina". Aqui a config é mudada DE PROPÓSITO, e o
    // medidor tem de ignorá-la.
    execFileSync('git', ['-C', fixture.path, 'config', 'diff.algorithm', 'myers'])

    const entries = diffNumstat({
      repository: fixture.path,
      from: fixture.baselineRef,
      to: fixture.changedRef,
    })
    const rules = entries.find((entry) => entry.path === '01-clean/entities/rules.ts')

    // histogram → 10/5. myers → 9/4. A fixture foi construída para que os dois
    // discordem; se um dia eles coincidirem, este teste para de provar algo e
    // precisa de outra fixture.
    expect(rules).toEqual({
      path: '01-clean/entities/rules.ts',
      previousPath: null,
      added: 10,
      removed: 5,
    })
    expect(rules?.added).not.toBe(9)
  })

  it('detects renames even when the repository config turns rename detection off', () => {
    // `diff.renames` é `true` por padrão desde o git 2.9, e isso torna um teste
    // ingênuo de `-M` inútil: ele passaria igual com a flag e sem ela. Então a
    // config é desligada DE PROPÓSITO, do mesmo jeito que o teste do algoritmo
    // força `myers`. Sem isso, "o `-M` está sendo passado" seria uma afirmação
    // que nenhum teste consegue derrubar.
    execFileSync('git', ['-C', fixture.path, 'config', 'diff.renames', 'false'])

    const entries = diffNumstat({
      repository: fixture.path,
      from: fixture.baselineRef,
      to: fixture.changedRef,
    })
    expect(entries).toHaveLength(7)
    expect(
      entries.find((entry) => entry.path === '01-clean/adapters/prescription-presenter.ts'),
    ).toEqual({
      path: '01-clean/adapters/prescription-presenter.ts',
      previousPath: '01-clean/adapters/presenter.ts',
      added: 0,
      removed: 0,
    })
    // Uma renomeação conta como UM arquivo tocado, não como um apagado mais um
    // criado. É o que muda entre 6 e 7 arquivos de produção nesta fixture.
    expect(countFilesTouched(entries)).toEqual({ production: 6, test: 1 })

    // E a prova de que a flag muda mesmo o resultado: com a detecção desligada,
    // o mesmo diff tem uma entrada a mais e um arquivo de produção a mais.
    const withoutRenameDetection = parseNumstat(
      execFileSync(
        'git',
        [
          '-C',
          fixture.path,
          'diff',
          '--numstat',
          '-z',
          '--diff-algorithm=histogram',
          '--no-renames',
          fixture.baselineRef,
          fixture.changedRef,
        ],
        { encoding: 'utf8' },
      ),
    )
    expect(withoutRenameDetection).toHaveLength(8)
    expect(countFilesTouched(withoutRenameDetection)).toEqual({ production: 7, test: 1 })
  })

  it('counts the fixture diff to the exact file and line numbers', () => {
    const entries = diffNumstat({
      repository: fixture.path,
      from: fixture.baselineRef,
      to: fixture.changedRef,
    })

    expect(entries.map((entry) => `${entry.added}/${entry.removed} ${entry.path}`)).toEqual([
      '5/0 01-clean/adapters/in-memory-repository.ts',
      '0/0 01-clean/adapters/prescription-presenter.ts',
      '4/0 01-clean/entities/authorization.ts',
      '5/1 01-clean/entities/rules.spec.ts',
      '10/5 01-clean/entities/rules.ts',
      '1/1 01-clean/main.ts',
      '3/2 01-clean/usecases/issue-prescription.ts',
    ])
    expect(countFilesTouched(entries)).toEqual({ production: 6, test: 1 })
    expect(sumLines(entries)).toEqual({ added: 28, removed: 9 })
  })

  it('separates reformatting from real change through the -w pair', () => {
    const plain = sumLines(
      diffNumstat({
        repository: fixture.path,
        from: fixture.baselineRef,
        to: fixture.changedRef,
      }),
    )
    const ignoringWhitespace = sumLines(
      diffNumstat({
        repository: fixture.path,
        from: fixture.baselineRef,
        to: fixture.changedRef,
        ignoreWhitespace: true,
      }),
    )
    // `01-clean/main.ts` foi apenas reindentado: uma linha a mais dos dois
    // lados na contagem crua, zero na contagem que ignora espaço.
    expect(plain).toEqual({ added: 28, removed: 9 })
    expect(ignoringWhitespace).toEqual({ added: 27, removed: 8 })
  })

  it('parses the NUL-separated rename record instead of the arrow form', () => {
    const raw = '1\t0\tb/added.ts\x002\t0\tb/kept.ts\x000\t0\t\x00a/old.ts\x00b/new.ts\x00'
    expect(parseNumstat(raw)).toEqual([
      { path: 'b/added.ts', previousPath: null, added: 1, removed: 0 },
      { path: 'b/kept.ts', previousPath: null, added: 2, removed: 0 },
      { path: 'b/new.ts', previousPath: 'a/old.ts', added: 0, removed: 0 },
    ])
  })

  it('refuses a binary file instead of silently counting it as zero', () => {
    expect(() => parseNumstat('-\t-\tassets/logo.png\x00')).toThrow(/binary file/)
  })
})

describe('layer classifier', () => {
  it('maps every layer of both architectures', () => {
    expect(classify('01-clean/entities/prescription.ts')).toEqual({
      architecture: 'clean',
      layer: 'entities',
    })
    expect(classify('02-ddd/application/issue-prescription-service.ts')).toEqual({
      architecture: 'ddd',
      layer: 'application',
    })
    // A composição é infraestrutura por função — é o lugar onde o framework
    // amarra tudo, e deixá-la sem camada faria o guarda acusar um arquivo que a
    // própria estrutura do plano manda existir ali.
    expect(classify('01-clean/main.ts')).toEqual({
      architecture: 'clean',
      layer: 'infrastructure',
    })
  })

  it('does not treat files outside the two architectures as unclassified', () => {
    const report = classifyAll([
      'conformance/runner.ts',
      'medicao/run.ts',
      'vitest.config.ts',
      '01-clean/entities/prescription.ts',
    ])
    expect(report.filesUnclassified).toBe(0)
    expect(report.layersTouched).toEqual(['clean/entities'])
  })

  it('reports exactly the layers the fixture change touches', () => {
    const fixture = buildFixtureRepository('change')
    try {
      const entries = diffNumstat({
        repository: fixture.path,
        from: fixture.baselineRef,
        to: fixture.changedRef,
      })
      const report = classifyAll(entries.map((entry) => entry.path))
      expect(report.layersTouched).toEqual(CHANGE_LAYERS_TOUCHED)
      expect(report.layersTouchedCount).toBe(4)
      expect(report.filesUnclassified).toBe(0)
      expect(() => assertEverythingClassified(report)).not.toThrow()
    } finally {
      fixture.cleanup()
    }
  })

  it('goes red when the fixture gains a file in a folder that is no layer', () => {
    // A falha é CONSTRUÍDA, não imaginada: a fixture `change-unclassified` é a
    // mesma de cima mais `01-clean/helpers/format.ts`. "helpers" não é camada
    // de nenhuma das duas arquiteturas, e por isso um arquivo ali não viola
    // regra de dependência nenhuma — não é nada. É esse silêncio que o guarda
    // existe para quebrar.
    const fixture = buildFixtureRepository('change-unclassified')
    try {
      const entries = diffNumstat({
        repository: fixture.path,
        from: fixture.baselineRef,
        to: fixture.changedRef,
      })
      const report = classifyAll(entries.map((entry) => entry.path))
      expect(report.filesUnclassified).toBe(1)
      expect(report.unclassifiedFiles).toEqual(['01-clean/helpers/format.ts'])
      expect(() => assertEverythingClassified(report)).toThrow(/match no layer glob/)
      expect(() => assertEverythingClassified(report)).toThrow(/01-clean\/helpers\/format\.ts/)
    } finally {
      fixture.cleanup()
    }
  })
})

describe('baseline suite replay', () => {
  const runner = createVitestRunner(REPOSITORY_ROOT)

  it('executes the pinned number of tests and reports no failure for a compatible change', () => {
    const fixture = buildFixtureRepository('change')
    try {
      const report = replayBaselineSuite({
        repository: fixture.path,
        baselineRef: fixture.baselineRef,
        changedRef: fixture.changedRef,
        touchedLayers: CHANGE_LAYERS_TOUCHED,
        runner,
        nodeModulesFrom: REPOSITORY_ROOT,
      })
      expect(report.compiles).toBe(true)
      expect(report.specFilesReplayed).toBe(BASELINE_SPEC_FILES)
      expect(report.testsExecuted).toBe(BASELINE_TESTS_EXECUTED)
      expect(report.failuresInTouchedLayers).toBe(0)
      expect(report.failuresOutsideTouchedLayers).toBe(0)
      expect(() => assertSuiteActuallyRan(report, BASELINE_TESTS_EXECUTED)).not.toThrow()
    } finally {
      fixture.cleanup()
    }
  })

  it('separates a failure in a touched layer from a failure outside it', () => {
    // O cenário `change-breaking` toca UMA camada (`entities`) e derruba um
    // teste de `usecases`. Esse segundo número é o sinal do limiar
    // pré-registrado: uma mudança de regra de domínio que quebra teste de outra
    // camada é precisamente o que a arquitetura em camadas existe para evitar.
    const fixture = buildFixtureRepository('change-breaking')
    try {
      const report = replayBaselineSuite({
        repository: fixture.path,
        baselineRef: fixture.baselineRef,
        changedRef: fixture.changedRef,
        touchedLayers: ['clean/entities'],
        runner,
        nodeModulesFrom: REPOSITORY_ROOT,
      })
      expect(report.compiles).toBe(true)
      expect(report.testsExecuted).toBe(BASELINE_TESTS_EXECUTED)
      expect(report.failuresInTouchedLayers).toBe(1)
      expect(report.failuresOutsideTouchedLayers).toBe(1)
      expect(report.failuresOutsideTouchedLayersFiles).toEqual([
        '01-clean/usecases/issue-prescription.spec.ts',
      ])
    } finally {
      fixture.cleanup()
    }
  })

  it('reports compiles:false instead of zero failures when the old suite cannot be collected', () => {
    // A mudança renomeia um arquivo que a suíte antiga importa. Um replay
    // ingênuo veria "nenhuma falha" num arquivo que nem chegou a rodar — a
    // forma mais severa de quebra reportada como sucesso.
    const fixture = buildFixtureRepository('change-removing-module')
    try {
      const report = replayBaselineSuite({
        repository: fixture.path,
        baselineRef: fixture.baselineRef,
        changedRef: fixture.changedRef,
        touchedLayers: ['clean/entities', 'clean/usecases'],
        runner,
        nodeModulesFrom: REPOSITORY_ROOT,
      })
      expect(report.compiles).toBe(false)
      expect(report.collectionFailures).toEqual(['01-clean/entities/rules.spec.ts'])
      expect(report.specFilesReplayed).toBe(BASELINE_SPEC_FILES)
      expect(report.testsExecuted).toBe(4)
      expect(report.failuresInTouchedLayers).toBe(0)
      expect(report.failuresOutsideTouchedLayers).toBe(0)
      // E o guarda não deixa passar: 4 não é o número pinado.
      expect(() => assertSuiteActuallyRan(report, BASELINE_TESTS_EXECUTED)).toThrow(
        /executed 4 tests, expected exactly 7/,
      )
    } finally {
      fixture.cleanup()
    }
  })

  it('goes red when the replay finds no spec file at all', () => {
    // A outra falha construída: a baseline sem nenhum `*.spec.ts`. O replay
    // devolve zero falhas, e zero falhas aqui tem cara de sucesso. É esse o
    // modo de falha que `assertSuiteActuallyRan` existe para pegar.
    const fixture = buildFixtureRepository('change-without-specs')
    try {
      const report = replayBaselineSuite({
        repository: fixture.path,
        baselineRef: fixture.baselineRef,
        changedRef: fixture.changedRef,
        touchedLayers: ['clean/entities', 'clean/usecases'],
        runner,
        nodeModulesFrom: REPOSITORY_ROOT,
      })
      expect(report.specFilesReplayed).toBe(0)
      expect(report.testsExecuted).toBe(0)
      expect(report.failuresInTouchedLayers).toBe(0)
      expect(report.failuresOutsideTouchedLayers).toBe(0)
      expect(() => assertSuiteActuallyRan(report, BASELINE_TESTS_EXECUTED)).toThrow(
        /executed ZERO tests/,
      )
    } finally {
      fixture.cleanup()
    }
  })
})

describe('replay report normalisation', () => {
  const report = {
    startTime: 1764000000000,
    testResults: [
      {
        name: '/tmp/tree/02-ddd/domain/rules.spec.ts',
        status: 'passed',
        assertionResults: [{ fullName: 'ddd rules b', status: 'passed', duration: 3.14159 }],
      },
      {
        name: '/tmp/tree/01-clean/entities/rules.spec.ts',
        status: 'failed',
        assertionResults: [
          { fullName: 'clean rules b', status: 'failed', duration: 2.71828 },
          { fullName: 'clean rules a', status: 'passed', duration: 1.41421 },
        ],
      },
    ],
  }

  it('drops every duration and sorts by file and name', () => {
    const run = normalizeVitestReport(report, '/tmp/tree')
    expect(run.outcomes).toEqual([
      { file: '01-clean/entities/rules.spec.ts', name: 'clean rules a', status: 'passed' },
      { file: '01-clean/entities/rules.spec.ts', name: 'clean rules b', status: 'failed' },
      { file: '02-ddd/domain/rules.spec.ts', name: 'ddd rules b', status: 'passed' },
    ])
    expect(JSON.stringify(run)).not.toMatch(/duration|startTime|\d\.\d{3}/)
    expect(run.testsExecuted).toBe(3)
    expect(run.compiles).toBe(true)
  })

  it('counts a failure in a file outside the two architectures as outside the touched layers', () => {
    // Uma mudança de domínio que derruba a tabela de conformidade é o sinal
    // mais forte que esta métrica pode dar; esconder isso num balde "não
    // classificado" apagaria justamente esse sinal.
    const classified = classifyReplayFailures(
      [
        { file: '01-clean/entities/rules.spec.ts', name: 'a', status: 'failed' },
        { file: 'conformance/conformance.spec.ts', name: 'b', status: 'failed' },
        { file: '01-clean/entities/rules.spec.ts', name: 'c', status: 'passed' },
      ],
      ['clean/entities'],
    )
    expect(classified).toEqual({
      failuresInTouchedLayers: 1,
      failuresOutsideTouchedLayers: 1,
      failuresOutsideTouchedLayersFiles: ['conformance/conformance.spec.ts'],
    })
  })
})

describe('measurement points', () => {
  // `medicao/pontos.json` diz ao medidor QUAL arquivo ele mede. Sem guarda, um
  // arquivo renomeado deixaria o ponteiro apontando para o nada e a metrica de
  // isolamento sairia zerada com cara de resultado - a mesma classe de falha
  // que "o replay nao encontrou spec nenhum e reportou zero falhas".
  const points = JSON.parse(
    readFileSync(join(REPOSITORY_ROOT, 'medicao', 'pontos.json'), 'utf8'),
  ) as {
    isolation: Record<string, { specFile: string; rule: string; expectedCode: string }>
  }

  it('points both isolation specs at files that exist', () => {
    for (const architecture of ['clean', 'ddd']) {
      const point = points.isolation[architecture]
      expect(point, `medicao/pontos.json has no isolation.${architecture}`).toBeDefined()
      expect(existsSync(join(REPOSITORY_ROOT, point?.specFile ?? '')), architecture).toBe(true)
    }
  })

  it('keeps each isolation spec in the innermost layer of its own architecture', () => {
    // O classificador de camadas e o ponteiro de medicao tem de concordar: um
    // spec de isolamento que escorregasse para `usecases/` ou para
    // `application/` mediria outra coisa e continuaria verde.
    expect(classify(points.isolation['clean']?.specFile ?? '')).toEqual({
      architecture: 'clean',
      layer: 'entities',
    })
    expect(classify(points.isolation['ddd']?.specFile ?? '')).toEqual({
      architecture: 'ddd',
      layer: 'domain',
    })
  })

  it('exercises R2 on both sides, the rule the two architectures must share', () => {
    for (const architecture of ['clean', 'ddd']) {
      const point = points.isolation[architecture]
      expect(point?.rule, architecture).toBe('R2')
      expect(point?.expectedCode, architecture).toBe('DRUG_INTERACTION')
      // O ponteiro diz que o arquivo exercita R2; esta assercao confere que o
      // arquivo de fato menciona o codigo. E um guarda fraco de proposito - o
      // forte e a propria suite, que roda os dois specs em todo `yarn test`.
      const source = readFileSync(join(REPOSITORY_ROOT, point?.specFile ?? ''), 'utf8')
      expect(source, architecture).toContain('DRUG_INTERACTION')
    }
  })

  it('accepts the real pontos.json', () => {
    expect(() => assertBothSidesExerciseTheSameRule(loadMeasurementPoints(REPOSITORY_ROOT))).not.toThrow()
  })

  it('goes red when the two sides stop exercising the same rule', () => {
    // A FALHA CONSTRUIDA, e nao imaginada. Medir isolamento com cada lado
    // exercitando uma regra diferente compararia duas coisas e chamaria o
    // resultado de comparacao - e os numeros sairiam com cara de resultado.
    // E a mesma classe de falha que o `assertSameComposedView` do repositorio
    // irmao existe para impedir.
    const real = loadMeasurementPoints(REPOSITORY_ROOT)
    const cleanPoint = real.isolation['clean'] as IsolationPoint

    expect(() =>
      assertBothSidesExerciseTheSameRule({
        isolation: { clean: cleanPoint, ddd: { ...cleanPoint, rule: 'R3' } },
      }),
    ).toThrow(/different rules/)

    expect(() =>
      assertBothSidesExerciseTheSameRule({
        isolation: {
          clean: cleanPoint,
          ddd: { ...cleanPoint, expectedCode: 'MAX_DURATION_EXCEEDED' },
        },
      }),
    ).toThrow(/different codes/)

    // E quando um dos lados simplesmente nao esta la: zero medicoes tem cara
    // de sucesso, e e por isso que isto tambem lanca.
    expect(() =>
      assertBothSidesExerciseTheSameRule({ isolation: { clean: cleanPoint } }),
    ).toThrow(/no isolation point for: ddd/)
  })
})

describe('isolation counters', () => {
  // As duas contagens heuristicas, sobre texto literal. Elas precisam ser as
  // MESMAS dos dois lados - e o unico jeito de alguem conferir o que elas
  // contam e ver um exemplo com a resposta escrita ao lado.
  it('counts arrange statements up to the first expect, ignoring imports and test structure', () => {
    const source = [
      "import { describe, expect, it } from 'vitest'",
      '',
      '// um comentario nao e um statement',
      "describe('x', () => {",
      "  it('y', () => {",
      '    const one = build()',
      '    const two = {',
      '      nested: 1,',
      '    }',
      '    await ready()',
      '    expect(one).toBe(two)',
      '    const afterTheAssertion = 3',
      '  })',
      '})',
    ].join('\n')

    // `const one`, `const two` e `await ready()`. A linha `nested: 1,` nao
    // comeca statement, o `import` e contado por `importClosureModules`, o
    // `describe`/`it` e ritual, e o que vem DEPOIS do primeiro `expect(` nao e
    // arranjo.
    expect(countArrangeStatements(source)).toBe(3)
  })

  it('counts a collaborator double only when the spec constructs it', () => {
    expect(countCollaboratorDoubles('const repository = new InMemoryRepository()')).toBe(1)
    expect(
      countCollaboratorDoubles('const a = new FakeClock()\nconst b = new StubMailer()'),
    ).toBe(2)
    // Mencionar o tipo nao e instanciar um dublê.
    expect(countCollaboratorDoubles('import type { FakeClock } from "./x.ts"')).toBe(0)
    expect(countCollaboratorDoubles('const prescription = Prescription.issue(order, context)')).toBe(
      0,
    )
  })
})

describe('the real architecture tree', () => {
  // O guarda de `dependencyRule.<arch>.filesUnclassified`, aplicado ao
  // repositorio DE VERDADE e nao a uma fixture.
  //
  // Ele fecha a metade que o depcruise nao alcanca. `no-orphan-layers` so ve
  // um arquivo orfao que TENHA alguma aresta no grafo; um arquivo sem import
  // nenhum numa pasta nao mapeada nao viola regra alguma, porque nao e nada.
  // As duas coisas juntas fecham o buraco; nenhuma delas sozinha fecha.
  // `--others` junto com `--cached`: uma pasta nova pega AQUI antes mesmo de
  // ser commitada. Um guarda que so olhasse o indice acusaria a falha um
  // commit depois de ela existir.
  const tracked = execFileSync('git', ['-C', REPOSITORY_ROOT, 'ls-files', '--cached', '--others', '--exclude-standard', '01-clean', '02-ddd'], {
    encoding: 'utf8',
  })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  it('classifies every tracked file under an architecture into exactly one layer', () => {
    const report = classifyAll(tracked)
    expect(report.unclassifiedFiles).toEqual([])
    expect(report.filesUnclassified).toBe(0)
    expect(() => assertEverythingClassified(report)).not.toThrow()
  })

  it('touches the four layers of each architecture and no others', () => {
    // Pino literal. Uma camada nova aparece aqui antes de aparecer em qualquer
    // numero publicado, e uma camada que sumisse tambem. A Task 3 acrescentou
    // as quatro do DDD, e foi este teste que ficou vermelho no momento em que
    // `02-ddd/` passou a existir — que e exatamente o servico dele.
    //
    // Quatro de um lado e quatro do outro e comparavel COMO CONTAGEM e nao
    // como semantica: `clean/entities` e `ddd/domain` estao a mesma distancia
    // da borda e nao sao o mesmo objeto. O `linguagem-ubiqua.md` registra o
    // mapeamento e a ressalva.
    expect(classifyAll(tracked).layersTouched).toEqual([
      'clean/adapters',
      'clean/entities',
      'clean/infrastructure',
      'clean/usecases',
      'ddd/application',
      'ddd/domain',
      'ddd/infrastructure',
      'ddd/service',
    ])
  })
})
