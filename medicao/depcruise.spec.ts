// O guarda da regra de dependência: cada regra declarada tem uma fixture que a
// derruba, e a contagem das duas coisas é igual.
//
// Isto existe por causa do ponto cego nº 4 da lista no `.dependency-cruiser.js`:
// **um conjunto de regras que não proíbe nada passa 100% e sempre vai passar.**
// É a falha que este projeto já encontrou quatro vezes, e `yarn lint:deps`
// verde não distingue "a arquitetura está correta" de "a regra está quebrada".
//
// A Task 2 encontrou exatamente essa falha DENTRO desta configuração, e vale
// registrar como: `options.exclude.path` listava `node_modules`, o que apaga os
// pacotes do grafo inteiro em vez de só não entrar neles. Com isso,
// `clean-no-framework-inside` não tinha como disparar nunca — o import de
// `@nestjs/common` não existia no resultado. A fixture foi escrita primeiro, viu-se
// verde o que tinha de ficar vermelho, e a configuração foi corrigida para
// `doNotFollow`. O teste `keeps node_modules in the graph` abaixo é o que
// impede a volta.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  cruiseDirectory,
  declaredRuleNames,
  listNegativeFixtures,
  violatedRuleNames,
  type CruiseOutcome,
  type NegativeFixture,
} from './metrics/depcruise.ts'

const REPOSITORY_ROOT = process.cwd()

/**
 * As regras declaradas, por extenso.
 *
 * Pino literal e não derivado: o conjunto de regras é o contrato arquitetural
 * deste repositório, e acrescentar ou remover uma é um ato deliberado que tem
 * de aparecer num diff de teste. As quatro do DDD entraram na Task 3.
 */
const DECLARED_RULES = [
  'clean-adapters-inward',
  'clean-entities-are-pure',
  'clean-no-framework-inside',
  'clean-usecases-inward',
  'ddd-application-boundaries',
  'ddd-domain-is-ignorant',
  'ddd-no-orm-in-domain',
  'ddd-service-is-the-edge',
  'no-cross-architecture',
  'no-orphan-layers',
  'nothing-imports-conformance',
]

/**
 * O que cada fixture tem de produzir, em número.
 *
 * `modules` está pinado junto com `violations` de propósito: uma fixture cujo
 * arquivo parou de ser lido — renomeado, com erro de sintaxe, fora do alcance
 * do extrator — produziria zero violações e zero módulos, e sem o pino de
 * módulos a falha apareceria como "a regra não disparou" em vez de "a fixture
 * sumiu". São diagnósticos diferentes.
 */
const EXPECTED_FIXTURE_OUTCOME: Readonly<Record<string, { modules: number; violations: number }>> =
  {
    'clean-adapters-inward': { modules: 2, violations: 1 },
    // Duas violações: esta fixture tem um arquivo para cada metade da regra —
    // importar outra camada e importar um pacote de node_modules.
    'clean-entities-are-pure': { modules: 4, violations: 2 },
    'clean-no-framework-inside': { modules: 2, violations: 1 },
    // Duas violações: o mesmo arquivo alcança `adapters/` e `infrastructure/`.
    'clean-usecases-inward': { modules: 3, violations: 2 },
    // Duas violações: o mesmo arquivo alcança `service/` e `infrastructure/`.
    'ddd-application-boundaries': { modules: 3, violations: 2 },
    // Duas violações: um arquivo para cada metade da regra — olhar para a
    // camada de aplicação e importar um pacote de node_modules.
    'ddd-domain-is-ignorant': { modules: 4, violations: 2 },
    'ddd-no-orm-in-domain': { modules: 2, violations: 1 },
    'ddd-service-is-the-edge': { modules: 2, violations: 1 },
    // Duas violações desde a Task 3: um sentido cada. Antes dela só existia
    // clean → ddd, e uma regra provada num sentido só é meia regra provada.
    'no-cross-architecture': { modules: 4, violations: 2 },
    'no-orphan-layers': { modules: 2, violations: 1 },
    'nothing-imports-conformance': { modules: 2, violations: 1 },
  }

let fixtures: readonly NegativeFixture[]
const outcomes = new Map<string, CruiseOutcome>()

beforeAll(() => {
  fixtures = listNegativeFixtures(REPOSITORY_ROOT)
  for (const fixture of fixtures) {
    outcomes.set(fixture.rule, cruiseDirectory(REPOSITORY_ROOT, fixture.directory))
  }
})

afterAll(() => outcomes.clear())

describe('declared dependency rules', () => {
  it('holds the pinned set of rule names', () => {
    expect(declaredRuleNames(REPOSITORY_ROOT)).toEqual(DECLARED_RULES)
  })
})

describe('negative fixture coverage', () => {
  it('has exactly one fixture directory per declared rule', () => {
    // ESTA é a asserção que impede a §6.4 de virar decoração. Uma regra nova
    // sem fixture quebra aqui, e quebra pelo nome dela.
    expect(fixtures.map((fixture) => fixture.rule)).toEqual(DECLARED_RULES)
  })

  it('counts the same number of rules and of fixtures', () => {
    expect(fixtures).toHaveLength(DECLARED_RULES.length)
    // Pino literal: 4 do Clean + 4 do DDD + 3 transversais. Uma regra a mais
    // sem fixture, ou uma regra a menos, quebra aqui pelo número antes de
    // quebrar pelo nome.
    expect(declaredRuleNames(REPOSITORY_ROOT)).toHaveLength(11)
  })
})

describe('every negative fixture fires its own rule and no other', () => {
  for (const rule of DECLARED_RULES) {
    it(`fires ${rule}`, () => {
      const outcome = outcomes.get(rule)
      expect(outcome, `no cruise outcome for ${rule}`).toBeDefined()
      if (outcome === undefined) return

      // Pela regra NOMEADA, nunca por "houve alguma violação": uma fixture que
      // viola três coisas não prova nada sobre a regra que ela deveria testar.
      expect(violatedRuleNames(outcome)).toEqual([rule])

      const expected = EXPECTED_FIXTURE_OUTCOME[rule]
      expect(expected, `no pinned outcome for ${rule}`).toBeDefined()
      expect(outcome.violations).toHaveLength(expected?.violations ?? -1)
      expect(outcome.modules).toHaveLength(expected?.modules ?? -1)
    })
  }
})

describe('the framework rule can fire at all', () => {
  it('keeps node_modules in the graph instead of excluding it', () => {
    // O guarda contra a regressão que a Task 2 encontrou. Com `node_modules` em
    // `options.exclude.path`, o pacote some do grafo e esta violação deixa de
    // existir — `clean-no-framework-inside` passaria 100% e ia passar para
    // sempre. A asserção é sobre o ALVO da violação porque é ele que prova que
    // o pacote está no grafo, e não apenas que alguma coisa disparou.
    const outcome = outcomes.get('clean-no-framework-inside')
    expect(outcome?.violations).toHaveLength(1)
    expect(outcome?.violations[0]?.to).toMatch(/node_modules\/@nestjs\/common\//)
    expect(outcome?.modules.some((module) => module.includes('node_modules/@nestjs/common'))).toBe(
      true,
    )
  })
})

describe('the cross-architecture rule uses its back-reference', () => {
  it('forbids clean -> ddd while allowing clean -> clean', () => {
    // `to.pathNot: ['^$1/']` é uma retro-referência ao grupo de `from.path`. Se
    // ela não funcionasse, a regra proibiria TODO import entre arquivos de
    // arquitetura — e a fixture `no-orphan-layers`, que importa dentro do
    // próprio `01-clean/`, acusaria `no-cross-architecture` junto. É por isso
    // que as duas asserções moram no mesmo teste: uma sozinha não distingue a
    // retro-referência funcionando de ela sendo ignorada.
    expect(violatedRuleNames(outcomes.get('no-cross-architecture') ?? { modules: [], violations: [] })).toEqual([
      'no-cross-architecture',
    ])
    expect(violatedRuleNames(outcomes.get('no-orphan-layers') ?? { modules: [], violations: [] })).toEqual([
      'no-orphan-layers',
    ])
  })

  it('fires in both directions, not only clean -> ddd', () => {
    // Uma regra provada num sentido só é meia regra provada. A fixture carrega
    // os dois imports desde a Task 3, e a asserção é sobre a ORIGEM de cada
    // violação porque é ela que distingue os dois sentidos — "houve duas
    // violações" passaria verde com dois imports no mesmo sentido.
    const violations = outcomes.get('no-cross-architecture')?.violations ?? []
    expect(violations.map((violation) => `${violation.from} -> ${violation.to}`)).toEqual([
      '01-clean/infrastructure/wiring.ts -> 02-ddd/infrastructure/wiring.ts',
      '02-ddd/service/wiring.ts -> 01-clean/entities/leaf.ts',
    ])
  })
})
