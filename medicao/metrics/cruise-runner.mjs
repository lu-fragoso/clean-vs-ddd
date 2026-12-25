// O único pedaço de ESM puro do medidor, e ele existe por um motivo mecânico
// que vale escrever por extenso para ninguém "simplificar" isto de volta.
//
// `dependency-cruiser` 18 é ESM-only: o `package.json` dele só declara
// `exports.import`. O repositório roda TypeScript pelo require-hook do swc
// (`tools/swc-register.cjs`), que emite CommonJS — e o swc converte
// `await import('x')` em `require('x')`. O resultado, verificado na Task 2 em
// vez de suposto, é:
//
//     No "exports" main defined in .../node_modules/dependency-cruiser/package.json
//
// Então o medidor chama ESTE arquivo num processo filho (`node cruise-runner.mjs`)
// e lê JSON do stdout. Assim `medicao/metrics/depcruise.ts` continua sendo um
// módulo síncrono e normal, chamável tanto do vitest (ESM) quanto do
// `yarn medir` (CJS), sem que nenhum dos dois precise saber disso.
//
// POR QUE `baseDir` E NÃO `cwd`: as regras são ancoradas em `^01-clean/` e
// `^02-ddd/`. Para que uma fixture negativa seja avaliada pelas MESMAS regras
// que o repositório real, os caminhos dela precisam começar nesses prefixos —
// e `baseDir` é exatamente a opção que faz o depcruise cruzar e reportar a
// partir de outro diretório. Nenhuma regra é reescrita, copiada ou relaxada
// para a fixture: o `ruleSet` abaixo é o objeto que está em
// `.dependency-cruiser.js`, lido do disco.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { cruise } from 'dependency-cruiser'
import extractTsConfig from 'dependency-cruiser/config-utl/extract-ts-config'

const [, , baseDirectoryArgument, repositoryRootArgument, ...entryArguments] = process.argv

if (!baseDirectoryArgument || !repositoryRootArgument) {
  process.stderr.write('usage: node cruise-runner.mjs <baseDir> <repositoryRoot> [entry...]\n')
  process.exit(2)
}

// Sem entrada explícita, cruza o diretório inteiro — é o que as fixtures
// negativas precisam. COM entrada, cruza o fecho transitivo a partir daquele
// arquivo, que é o que a métrica de isolamento do domínio precisa: o conjunto
// de módulos que um spec arrasta consigo. São duas perguntas diferentes feitas
// à mesma ferramenta, e por isso elas compartilham este processo filho.
const entries = entryArguments.length > 0 ? entryArguments : ['.']

const repositoryRoot = resolve(repositoryRootArgument)
const baseDirectory = resolve(baseDirectoryArgument)

const require = createRequire(resolve(repositoryRoot, 'package.json'))
/** @type {import('dependency-cruiser').IConfiguration} */
const configuration = require('./.dependency-cruiser.js')

// O mesmo tsconfig que o `yarn lint:deps` usa. Ele entra porque
// `tsPreCompilationDeps` depende do compilador do TypeScript para enxergar
// import `type`-only, e import de tipo CONTA como violação neste repositório.
const tsConfig = extractTsConfig(resolve(repositoryRoot, 'tsconfig.json'))

const result = await cruise(
  entries,
  {
    ...configuration.options,
    ruleSet: { forbidden: configuration.forbidden },
    baseDir: baseDirectory,
    outputType: 'json',
    validate: true,
  },
  undefined,
  { tsConfig },
)

const parsed =
  typeof result.output === 'string'
    ? /** @type {import('dependency-cruiser').ICruiseResult} */ (JSON.parse(result.output))
    : result.output

process.stdout.write(
  JSON.stringify({
    modules: parsed.modules.map((module) => module.source).sort(),
    violations: (parsed.summary.violations ?? [])
      .map((violation) => ({
        rule: violation.rule.name,
        from: violation.from,
        to: violation.to,
      }))
      .sort((left, right) =>
        `${left.rule}|${left.from}|${left.to}`.localeCompare(
          `${right.rule}|${right.from}|${right.to}`,
        ),
      ),
  }),
)
