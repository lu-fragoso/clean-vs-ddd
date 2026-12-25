// Repositórios git sintéticos para testar o medidor ANTES de existir o que
// medir.
//
// A ideia inteira do arquivo: o diff é conhecido de antemão porque o conteúdo
// dos dois lados está escrito aqui embaixo. Não há "rodar e pinar o que sair" —
// cada número assertado em `medicao/medicao.spec.ts` é derivável lendo estas
// constantes, e quando ele deixar de bater é porque o medidor mudou, não porque
// o repositório mudou.
//
// Determinismo: autor, committer, mensagem e DATAS são fixos. Com conteúdo
// fixo, isso torna os próprios SHAs dos commits reproduzíveis — e o spec pina o
// SHA da baseline, que é a forma mais forte de dizer "a fixture é exatamente
// esta". `mkdtemp` usa sufixo aleatório, e isso é permitido: a proibição de
// aleatoriedade vale para caminhos que produzem artefato VERSIONADO, e um
// diretório temporário descartado ao fim do teste não é um.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

/** Datas fixas. Sem relógio em lugar nenhum. */
const BASELINE_DATE = '2026-01-01T00:00:00+00:00'
const CHANGE_DATE = '2026-01-02T00:00:00+00:00'
const AUTHOR_NAME = 'Fixture Author'
const AUTHOR_EMAIL = 'fixture@example.invalid'

export const BASELINE_REF = 'fixture/baseline'
export const CHANGED_REF = 'fixture/change'

// --------------------------------------------------------------------------
// `rules.ts`: o par de versões em que `myers` e `histogram` DISCORDAM.
//
// Esta não é uma curiosidade: é a única forma de provar por comportamento que
// `--diff-algorithm=histogram` está sendo passado de fato, e não herdado do
// padrão da máquina. O par foi encontrado por busca sobre reordenações
// plausíveis de um arquivo de regras, e o resultado é:
//
//     myers      →  9 adicionadas, 4 removidas
//     histogram  → 10 adicionadas, 5 removidas
//
// Mexer nestes blocos provavelmente destrói a divergência, e aí o teste do pino
// de algoritmo passa a não provar nada. Se precisar mexer, refaça a busca.
// --------------------------------------------------------------------------
function ruleBlock(name: string, body: string): readonly string[] {
  return [
    `export function ${name}(item: Item): Violation | null {`,
    `  ${body}`,
    '  return null',
    '}',
    '',
  ]
}

const RULE_BLOCKS = {
  allergy: ruleBlock('allergyConflict', "if (item.allergic) return 'ALLERGY_CONFLICT'"),
  interaction: ruleBlock('drugInteraction', "if (item.interacts) return 'DRUG_INTERACTION'"),
  duration: ruleBlock('maxDuration', "if (item.days > item.maxDays) return 'MAX_DURATION_EXCEEDED'"),
  license: ruleBlock('controlledLicense', "if (item.controlled) return 'CONTROLLED_LICENSE_REQUIRED'"),
  dose: ruleBlock('dailyDose', "if (item.dose > item.maxDose) return 'DAILY_DOSE_EXCEEDED'"),
} as const

const RULES_HEADER = ["import type { Item, Violation } from './types.ts'", '']

function rulesFile(order: ReadonlyArray<keyof typeof RULE_BLOCKS>): string {
  return [...RULES_HEADER, ...order.flatMap((key) => RULE_BLOCKS[key])].join('\n')
}

const RULES_BASELINE = rulesFile(['allergy', 'interaction', 'duration', 'license'])
const RULES_CHANGED = rulesFile(['allergy', 'interaction', 'license', 'dose', 'duration'])

/** Só `maxDuration` muda de código de erro — e só ele. Ver `change-breaking`. */
const RULES_BREAKING = rulesFile(['allergy', 'interaction', 'duration', 'license']).replace(
  "'MAX_DURATION_EXCEEDED'",
  "'DURATION_ABOVE_LIMIT'",
)

/**
 * O arquivo `entities/rules.ts` deixa de existir: vira
 * `entities/prescription-rules.ts`. A suíte da baseline importa um MÓDULO que
 * sumiu, e aí ela nem coleta.
 *
 * É a forma mais severa de quebra e a mais fácil de reportar errado: um replay
 * ingênuo contaria "0 falhas" para um arquivo que nem chegou a rodar.
 *
 * Renomear o arquivo e não só o símbolo é deliberado, e foi verificado: com o
 * módulo no lugar e só o SÍMBOLO renomeado, o vite entrega `undefined` no lugar
 * do import ausente e a quebra vira falha de teste comum, não falha de coleta.
 * Só o módulo faltando produz o `compiles: false` que esta fixture existe para
 * construir.
 */
const USECASE_RENAMED_MODULE = `import { allergyConflict, drugInteraction, maxDuration } from '../entities/prescription-rules.ts'
import type { Item, Violation } from '../entities/types.ts'

export function issuePrescription(items: readonly Item[]): Violation | null {
  for (const item of items) {
    const violation = allergyConflict(item) ?? drugInteraction(item) ?? maxDuration(item)
    if (violation !== null) return violation
  }
  return null
}
`

const TYPES = `export interface Item {
  allergic: boolean
  interacts: boolean
  days: number
  maxDays: number
  controlled: boolean
  dose: number
  maxDose: number
}

export type Violation = string
`

const ITEM_LITERAL = `const base: Item = {
  allergic: false,
  interacts: false,
  days: 1,
  maxDays: 30,
  controlled: false,
  dose: 1,
  maxDose: 10,
}`

const USECASE_BASELINE = `import { allergyConflict, drugInteraction, maxDuration } from '../entities/rules.ts'
import type { Item, Violation } from '../entities/types.ts'

export function issuePrescription(items: readonly Item[]): Violation | null {
  for (const item of items) {
    const violation = allergyConflict(item) ?? drugInteraction(item) ?? maxDuration(item)
    if (violation !== null) return violation
  }
  return null
}
`

const USECASE_CHANGED = `import { allergyConflict, dailyDose, drugInteraction, maxDuration } from '../entities/rules.ts'
import type { Item, Violation } from '../entities/types.ts'

export function issuePrescription(items: readonly Item[]): Violation | null {
  for (const item of items) {
    const violation =
      allergyConflict(item) ?? dailyDose(item) ?? drugInteraction(item) ?? maxDuration(item)
    if (violation !== null) return violation
  }
  return null
}
`

const REPOSITORY_BASELINE = `import type { Item } from '../entities/types.ts'

const items: Item[] = []

export function save(item: Item): void {
  items.push(item)
}

export function all(): readonly Item[] {
  return items
}
`

const REPOSITORY_CHANGED = `import type { Item } from '../entities/types.ts'

const items: Item[] = []
const authorizations: string[] = []

export function save(item: Item): void {
  items.push(item)
}

export function saveAuthorization(authorizedBy: string): void {
  authorizations.push(authorizedBy)
}

export function all(): readonly Item[] {
  return items
}
`

const AUTHORIZATION = `export interface Authorization {
  authorizedBy: string
  authorizedOn: string
}
`

const PRESENTER = `import type { Violation } from '../entities/types.ts'

export function present(violation: Violation | null): { status: number } {
  return violation === null ? { status: 201 } : { status: 422 }
}
`

const CLEAN_MAIN = `import { issuePrescription } from './usecases/issue-prescription.ts'

export const port = 3100

export function bootstrap(): typeof issuePrescription {
  return issuePrescription
}
`

// A MESMA função, reindentada. Nenhum comportamento muda; nenhum símbolo muda.
//
// Está na fixture porque a tabela de métricas do plano diz, nesta linha, que
// "reformatação infla; por isso os dois números saem lado a lado". Sem um
// arquivo assim, `lines.added` e `lines.addedIgnoringWhitespace` dariam sempre
// o mesmo valor na fixture e o par `-w`/sem-`-w` nunca seria exercitado — um
// par de números que ninguém testa é um par de números que ninguém sabe se
// está sendo calculado.
const CLEAN_MAIN_REINDENTED = `import { issuePrescription } from './usecases/issue-prescription.ts'

export const port = 3100

export function bootstrap(): typeof issuePrescription {
    return issuePrescription
}
`

const CLEAN_RULES_SPEC_BASELINE = `import { describe, expect, it } from 'vitest'
import { allergyConflict, drugInteraction, maxDuration } from './rules.ts'
import type { Item } from './types.ts'

${ITEM_LITERAL}

describe('clean entities rules', () => {
  it('reports an allergy conflict', () => {
    expect(allergyConflict({ ...base, allergic: true })).toBe('ALLERGY_CONFLICT')
  })

  it('reports a drug interaction', () => {
    expect(drugInteraction({ ...base, interacts: true })).toBe('DRUG_INTERACTION')
  })

  it('reports an exceeded maximum duration', () => {
    expect(maxDuration({ ...base, days: 31 })).toBe('MAX_DURATION_EXCEEDED')
  })
})
`

const CLEAN_RULES_SPEC_CHANGED = `import { describe, expect, it } from 'vitest'
import { allergyConflict, dailyDose, drugInteraction, maxDuration } from './rules.ts'
import type { Item } from './types.ts'

${ITEM_LITERAL}

describe('clean entities rules', () => {
  it('reports an allergy conflict', () => {
    expect(allergyConflict({ ...base, allergic: true })).toBe('ALLERGY_CONFLICT')
  })

  it('reports a drug interaction', () => {
    expect(drugInteraction({ ...base, interacts: true })).toBe('DRUG_INTERACTION')
  })

  it('reports an exceeded maximum duration', () => {
    expect(maxDuration({ ...base, days: 31 })).toBe('MAX_DURATION_EXCEEDED')
  })

  it('reports an exceeded daily dose', () => {
    expect(dailyDose({ ...base, dose: 11 })).toBe('DAILY_DOSE_EXCEEDED')
  })
})
`

const CLEAN_USECASE_SPEC = `import { describe, expect, it } from 'vitest'
import type { Item } from '../entities/types.ts'
import { issuePrescription } from './issue-prescription.ts'

${ITEM_LITERAL}

describe('clean issue prescription', () => {
  it('accepts a prescription with no violation', () => {
    expect(issuePrescription([base])).toBeNull()
  })

  it('surfaces the exceeded maximum duration', () => {
    expect(issuePrescription([{ ...base, days: 31 }])).toBe('MAX_DURATION_EXCEEDED')
  })
})
`

const DDD_RULES = `import type { Item, Violation } from './types.ts'

export function allergyConflict(item: Item): Violation | null {
  if (item.allergic) return 'ALLERGY_CONFLICT'
  return null
}

export function drugInteraction(item: Item): Violation | null {
  if (item.interacts) return 'DRUG_INTERACTION'
  return null
}
`

const DDD_RULES_SPEC = `import { describe, expect, it } from 'vitest'
import { allergyConflict, drugInteraction } from './rules.ts'
import type { Item } from './types.ts'

${ITEM_LITERAL}

describe('ddd domain rules', () => {
  it('reports an allergy conflict', () => {
    expect(allergyConflict({ ...base, allergic: true })).toBe('ALLERGY_CONFLICT')
  })

  it('reports a drug interaction', () => {
    expect(drugInteraction({ ...base, interacts: true })).toBe('DRUG_INTERACTION')
  })
})
`

const DDD_APPLICATION = `import { allergyConflict, drugInteraction } from '../domain/rules.ts'
import type { Item, Violation } from '../domain/types.ts'

export function issuePrescription(items: readonly Item[]): Violation | null {
  for (const item of items) {
    const violation = allergyConflict(item) ?? drugInteraction(item)
    if (violation !== null) return violation
  }
  return null
}
`

const DDD_SERVICE = `import { issuePrescription } from '../application/issue-prescription-service.ts'
import type { Item } from '../domain/types.ts'

export function post(items: readonly Item[]): { status: number } {
  return issuePrescription(items) === null ? { status: 201 } : { status: 422 }
}
`

const DDD_REPOSITORY = `import type { Item } from '../domain/types.ts'

const items: Item[] = []

export function save(item: Item): void {
  items.push(item)
}
`

const VITEST_CONFIG = `import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['**/*.spec.ts'] },
})
`

const GITIGNORE = 'node_modules/\n'

/** A árvore da tag `fixture/baseline`, caminho → conteúdo. */
const BASELINE_TREE: Readonly<Record<string, string>> = {
  '.gitignore': GITIGNORE,
  'vitest.config.ts': VITEST_CONFIG,
  '01-clean/entities/types.ts': TYPES,
  '01-clean/entities/rules.ts': RULES_BASELINE,
  '01-clean/entities/rules.spec.ts': CLEAN_RULES_SPEC_BASELINE,
  '01-clean/usecases/issue-prescription.ts': USECASE_BASELINE,
  '01-clean/usecases/issue-prescription.spec.ts': CLEAN_USECASE_SPEC,
  '01-clean/adapters/in-memory-repository.ts': REPOSITORY_BASELINE,
  '01-clean/adapters/presenter.ts': PRESENTER,
  '01-clean/main.ts': CLEAN_MAIN,
  '02-ddd/domain/types.ts': TYPES,
  '02-ddd/domain/rules.ts': DDD_RULES,
  '02-ddd/domain/rules.spec.ts': DDD_RULES_SPEC,
  '02-ddd/application/issue-prescription-service.ts': DDD_APPLICATION,
  '02-ddd/service/prescription-controller.ts': DDD_SERVICE,
  '02-ddd/infrastructure/in-memory-repository.ts': DDD_REPOSITORY,
}

/** Quantos testes a suíte da baseline executa. Pino literal, usado nos specs. */
export const BASELINE_TESTS_EXECUTED = 7

/** Quantos `*.spec.ts` a baseline tem. */
export const BASELINE_SPEC_FILES = 3

export type FixtureScenario =
  | 'change'
  | 'change-breaking'
  | 'change-unclassified'
  | 'change-removing-module'
  | 'change-without-specs'

export interface FixtureRepository {
  /** Raiz do repositório sintético. */
  readonly path: string
  readonly baselineRef: string
  readonly changedRef: string
  /** Apaga o diretório temporário. Chamar em `afterAll`. */
  readonly cleanup: () => void
}

function write(root: string, relative: string, content: string): void {
  const absolute = join(root, relative)
  mkdirSync(dirname(absolute), { recursive: true })
  // Sempre LF e sempre explícito: o repositório sintético não tem
  // `.gitattributes`, então quem garante o fim de linha é esta escrita mais o
  // `core.autocrlf=false` configurado abaixo.
  writeFileSync(absolute, content, { encoding: 'utf8' })
}

/**
 * Monta o repositório sintético do cenário pedido.
 *
 * Os três cenários, e o que cada um existe para provar:
 *
 * - `change` — a mudança "normal": cinco arquivos de produção em três camadas,
 *   um arquivo de teste, e uma RENOMEAÇÃO dentro de `adapters/`. A renomeação
 *   está aqui para provar que `-M` está ligado: sem ela, o mesmo diff reporta
 *   seis arquivos de produção em vez de cinco.
 * - `change-breaking` — a mudança toca UMA camada (`entities`) e quebra um
 *   teste de outra (`usecases`). É o cenário que dá sinal em
 *   `failuresOutsideTouchedLayers`, o campo decisivo do limiar pré-registrado.
 * - `change-unclassified` — igual ao `change`, mais um arquivo numa pasta que
 *   não é camada nenhuma. Existe para que o guarda `filesUnclassified = 0`
 *   tenha uma falha CONSTRUÍDA, e não imaginada.
 * - `change-removing-module` — a mudança renomeia um ARQUIVO que a suíte antiga
 *   importa. É o caso `compiles: false`, em que um replay ingênuo reportaria
 *   "0 falhas" para um arquivo que nem foi coletado.
 * - `change-without-specs` — a baseline não tem `*.spec.ts` nenhum. É a falha
 *   construída do guarda `assertSuiteActuallyRan`: um replay que não encontra
 *   arquivo nenhum reporta zero falhas com cara de sucesso.
 */
export function buildFixtureRepository(scenario: FixtureScenario): FixtureRepository {
  const root = mkdtempSync(join(tmpdir(), 'cvd-fixture-'))
  const git = (args: readonly string[], date?: string): string =>
    execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env:
        date === undefined
          ? process.env
          : {
              ...process.env,
              GIT_AUTHOR_DATE: date,
              GIT_COMMITTER_DATE: date,
              GIT_AUTHOR_NAME: AUTHOR_NAME,
              GIT_AUTHOR_EMAIL: AUTHOR_EMAIL,
              GIT_COMMITTER_NAME: AUTHOR_NAME,
              GIT_COMMITTER_EMAIL: AUTHOR_EMAIL,
            },
    })

  git(['init', '-q', '--initial-branch=main', '.'])
  git(['config', 'user.name', AUTHOR_NAME])
  git(['config', 'user.email', AUTHOR_EMAIL])
  // Sem isto, uma máquina com `core.autocrlf=true` gravaria blobs diferentes e
  // as contagens de linha deixariam de bater. É a mesma razão de o repositório
  // de verdade ter `.gitattributes` desde cedo.
  git(['config', 'core.autocrlf', 'false'])
  git(['config', 'commit.gpgsign', 'false'])

  for (const [path, content] of Object.entries(BASELINE_TREE)) {
    if (scenario === 'change-without-specs' && path.endsWith('.spec.ts')) continue
    write(root, path, content)
  }
  git(['add', '-A'])
  git(['commit', '-q', '-m', 'baseline'], BASELINE_DATE)
  git(['tag', '-a', BASELINE_REF, '-m', 'baseline'], BASELINE_DATE)

  if (scenario === 'change-breaking') {
    write(root, '01-clean/entities/rules.ts', RULES_BREAKING)
  } else if (scenario === 'change-removing-module') {
    git(['mv', '01-clean/entities/rules.ts', '01-clean/entities/prescription-rules.ts'])
    write(root, '01-clean/usecases/issue-prescription.ts', USECASE_RENAMED_MODULE)
  } else if (scenario === 'change-without-specs') {
    write(root, '01-clean/entities/rules.ts', RULES_CHANGED)
    write(root, '01-clean/usecases/issue-prescription.ts', USECASE_CHANGED)
  } else {
    write(root, '01-clean/entities/rules.ts', RULES_CHANGED)
    write(root, '01-clean/entities/authorization.ts', AUTHORIZATION)
    write(root, '01-clean/entities/rules.spec.ts', CLEAN_RULES_SPEC_CHANGED)
    write(root, '01-clean/usecases/issue-prescription.ts', USECASE_CHANGED)
    write(root, '01-clean/adapters/in-memory-repository.ts', REPOSITORY_CHANGED)
    write(root, '01-clean/main.ts', CLEAN_MAIN_REINDENTED)
    git(['mv', '01-clean/adapters/presenter.ts', '01-clean/adapters/prescription-presenter.ts'])
    if (scenario === 'change-unclassified') {
      write(root, '01-clean/helpers/format.ts', 'export const format = (value: string): string => value\n')
    }
  }

  git(['add', '-A'])
  git(['commit', '-q', '-m', 'change'], CHANGE_DATE)
  git(['tag', '-a', CHANGED_REF, '-m', 'change'], CHANGE_DATE)

  return {
    path: root,
    baselineRef: BASELINE_REF,
    changedRef: CHANGED_REF,
    cleanup: () => {
      rmSync(root, { recursive: true, force: true })
    },
  }
}
