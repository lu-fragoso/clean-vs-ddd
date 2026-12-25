// A regra de dependência medida: quantas regras estão declaradas, quantas têm
// fixture que as dispara, e quantas violações o código de verdade produz.
//
// A §6.4 do spec quer regra que quebra o build. O ponto cego dela está escrito
// no plano e no `.dependency-cruiser.js`: UM CONJUNTO DE REGRAS QUE NÃO PROÍBE
// NADA PASSA 100% E SEMPRE VAI PASSAR. Este módulo é a metade executável da
// resposta — ele descobre as regras declaradas e as fixtures negativas
// existentes a partir do disco, nunca de uma lista escrita à mão, para que
// acrescentar uma regra sem acrescentar a fixture dela quebre a suíte.
//
// A outra metade é `medicao/depcruise.spec.ts`, que roda cada fixture e exige
// que a regra NOMEADA dispare e que NENHUMA OUTRA dispare junto.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Onde as fixtures negativas moram, relativo à raiz do repositório. */
export const NEGATIVE_FIXTURES_DIRECTORY = join('medicao', 'fixtures', 'depcruise')

const CRUISE_RUNNER = join('medicao', 'metrics', 'cruise-runner.mjs')

interface DependencyCruiserRule {
  readonly name?: string
}

interface DependencyCruiserConfiguration {
  readonly forbidden?: readonly DependencyCruiserRule[]
}

/**
 * Lê `.dependency-cruiser.js` do disco.
 *
 * `createRequire` e não `import`: este módulo é consumido pelo vitest (ESM) e
 * pelo `yarn medir` (CommonJS, pelo require-hook do swc), e a configuração é
 * CommonJS nos dois casos.
 */
export function loadDependencyCruiserConfiguration(
  repositoryRoot: string,
): DependencyCruiserConfiguration {
  const require = createRequire(resolve(repositoryRoot, 'package.json'))
  // O cache do require é limpo para que um teste que reescreva a configuração
  // — a mutação deliberada, por exemplo — leia o arquivo novo e não o antigo.
  const configurationPath = require.resolve('./.dependency-cruiser.js')
  delete require.cache[configurationPath]
  return require(configurationPath) as DependencyCruiserConfiguration
}

/** Os nomes das regras declaradas, ordenados. */
export function declaredRuleNames(repositoryRoot: string): readonly string[] {
  const configuration = loadDependencyCruiserConfiguration(repositoryRoot)
  const names = (configuration.forbidden ?? []).map((rule, index) => {
    if (rule.name === undefined) {
      throw new Error(
        `forbidden[${index}] has no name. An unnamed rule cannot have a negative fixture, ` +
          'and a rule without a fixture is a rule nobody has ever seen fire.',
      )
    }
    return rule.name
  })
  const duplicates = names.filter((name, index) => names.indexOf(name) !== index)
  if (duplicates.length > 0) {
    throw new Error(
      `duplicate rule name(s): ${[...new Set(duplicates)].sort().join(', ')}. ` +
        'Two rules with one name make the fixture coverage count lie.',
    )
  }
  return [...names].sort((left, right) => left.localeCompare(right))
}

export interface NegativeFixture {
  /** A regra que esta fixture existe para derrubar. */
  readonly rule: string
  /** `clean`, `ddd` ou `cross` — só organização, não semântica. */
  readonly group: string
  /** Caminho absoluto do diretório a cruzar. */
  readonly directory: string
}

/**
 * As fixtures negativas existentes, descobertas no disco.
 *
 * O layout é `<base>/<grupo>/<nome-da-regra>/`, e o nome do diretório É o nome
 * da regra — é isso que faz a contagem de cobertura ser verificável em vez de
 * declarada.
 */
export function listNegativeFixtures(repositoryRoot: string): readonly NegativeFixture[] {
  const base = resolve(repositoryRoot, NEGATIVE_FIXTURES_DIRECTORY)
  const fixtures: NegativeFixture[] = []
  for (const group of readdirSync(base, { withFileTypes: true })) {
    if (!group.isDirectory()) continue
    const groupPath = join(base, group.name)
    for (const rule of readdirSync(groupPath, { withFileTypes: true })) {
      if (!rule.isDirectory()) continue
      fixtures.push({ rule: rule.name, group: group.name, directory: join(groupPath, rule.name) })
    }
  }
  return fixtures.sort((left, right) => left.rule.localeCompare(right.rule))
}

export interface CruiseViolation {
  readonly rule: string
  readonly from: string
  readonly to: string
}

export interface CruiseOutcome {
  /** Os módulos que entraram no grafo, ordenados. */
  readonly modules: readonly string[]
  /** As violações encontradas, ordenadas. */
  readonly violations: readonly CruiseViolation[]
}

/**
 * Cruza um diretório com as regras de verdade, as que estão em
 * `.dependency-cruiser.js`.
 *
 * Roda num processo filho — ver o cabeçalho de `cruise-runner.mjs` para o
 * porquê, que é uma incompatibilidade entre o pacote ESM-only e o require-hook
 * CommonJS deste repositório, e não uma preferência de estilo.
 */
export function cruiseDirectory(repositoryRoot: string, directory: string): CruiseOutcome {
  const stdout = execFileSync(
    process.execPath,
    [resolve(repositoryRoot, CRUISE_RUNNER), resolve(directory), resolve(repositoryRoot)],
    { encoding: 'utf8', cwd: repositoryRoot, maxBuffer: 64 * 1024 * 1024 },
  )
  return JSON.parse(stdout) as CruiseOutcome
}

/**
 * Cruza a partir de UM arquivo e devolve o fecho transitivo dele.
 *
 * É a mesma ferramenta e o mesmo conjunto de regras de `cruiseDirectory`, com
 * outra pergunta: não "o que este diretório viola" e sim "o que este arquivo
 * arrasta consigo". É assim que `isolation.<arch>.importClosureModules` e
 * `frameworkModulesInClosure` são contados — pelo grafo, e não por uma leitura
 * dos `import` do topo do arquivo, que pararia no primeiro nível.
 *
 * `node_modules` continua em `doNotFollow` e não em `exclude`: os pacotes
 * ficam no grafo como folha, que é o que permite CONTAR o framework no fecho.
 * Com `exclude`, o número de módulos de framework seria sempre zero — a mesma
 * armadilha que a Task 2 encontrou na regra de dependência.
 */
export function cruiseEntry(repositoryRoot: string, entry: string): CruiseOutcome {
  const stdout = execFileSync(
    process.execPath,
    [resolve(repositoryRoot, CRUISE_RUNNER), resolve(repositoryRoot), resolve(repositoryRoot), entry],
    { encoding: 'utf8', cwd: repositoryRoot, maxBuffer: 64 * 1024 * 1024 },
  )
  return JSON.parse(stdout) as CruiseOutcome
}

/** Os nomes das regras que dispararam, sem repetição e ordenados. */
export function violatedRuleNames(outcome: CruiseOutcome): readonly string[] {
  return [...new Set(outcome.violations.map((violation) => violation.rule))].sort((left, right) =>
    left.localeCompare(right),
  )
}
