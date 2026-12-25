// Isolamento do domínio — o primeiro dos três testes da §6.3 do spec.
//
// A pergunta é: quanto custa exercitar UMA regra de domínio sem subir nada? Os
// quatro números são os da tabela do plano, e cada um vem com a limitação que o
// plano já declarou:
//
//   arrangeStatements           — statements antes do primeiro `expect(`.
//                                 GAMIFICÁVEL: um builder esconde o setup num
//                                 helper e derruba o número sem reduzir o
//                                 trabalho. É por isso que ele nunca aparece
//                                 sozinho.
//   importClosureModules        — fecho transitivo de imports pelo grafo do
//                                 depcruise. NÃO distingue um módulo de 10
//                                 linhas de um de 300.
//   frameworkModulesInClosure   — o mesmo fecho, filtrado por @nestjs, pg,
//                                 express e node:http. É binário na prática;
//                                 não mede QUÃO perto o framework chegou.
//   collaboratorDoublesRequired — quantos dublês o spec instancia. Um
//                                 colaborador grande conta igual a um pequeno.
//
// O GUARDA QUE IMPORTA MAIS QUE OS NÚMEROS: os dois lados têm de exercitar a
// MESMA regra. `assertBothSidesExerciseTheSameRule` recusa medir quando
// `rule` ou `expectedCode` divergem entre `clean` e `ddd` em
// `medicao/pontos.json`. Medir isolamento com cada lado exercitando uma regra
// diferente compararia duas coisas e chamaria o resultado de comparação — é a
// mesma falha que o `assertSameComposedView` do repositório irmão existe para
// impedir.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cruiseEntry } from './depcruise.ts'
import { classify, type Architecture } from './layers.ts'

export interface IsolationPoint {
  readonly specFile: string
  readonly rule: string
  readonly expectedCode: string
}

export interface MeasurementPoints {
  readonly isolation: Readonly<Record<string, IsolationPoint>>
}

export function loadMeasurementPoints(repositoryRoot: string): MeasurementPoints {
  return JSON.parse(
    readFileSync(join(repositoryRoot, 'medicao', 'pontos.json'), 'utf8'),
  ) as MeasurementPoints
}

/**
 * O guarda. Lança — não devolve `false` — porque o único uso correto dele é
 * parar a medição.
 */
export function assertBothSidesExerciseTheSameRule(points: MeasurementPoints): void {
  const architectures = ['clean', 'ddd'] as const
  const missing = architectures.filter((architecture) => points.isolation[architecture] === undefined)
  if (missing.length > 0) {
    throw new Error(
      `medicao/pontos.json has no isolation point for: ${missing.join(', ')}. ` +
        'Both sides are measured or neither is.',
    )
  }

  const clean = points.isolation['clean'] as IsolationPoint
  const ddd = points.isolation['ddd'] as IsolationPoint

  if (clean.rule !== ddd.rule) {
    throw new Error(
      `the isolation specs exercise different rules: clean=${clean.rule}, ddd=${ddd.rule}. ` +
        'Measuring isolation over two different rules compares two different things and calls ' +
        'the result a comparison.',
    )
  }
  if (clean.expectedCode !== ddd.expectedCode) {
    throw new Error(
      `the isolation specs expect different codes: clean=${clean.expectedCode}, ` +
        `ddd=${ddd.expectedCode}. Both sides must exercise R2 and produce DRUG_INTERACTION.`,
    )
  }
}

/** Comentários de linha e de bloco fora, para que eles não virem statements. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
}

const TEST_STRUCTURE = /^(describe|it|test|before(All|Each)|after(All|Each)|expect)\b/
const STATEMENT_START = /^(const|let|var|await|return|throw|new|[A-Za-z_$][\w$.]*\s*[=(])/

/**
 * Statements de arranjo: o que o spec precisa construir antes de afirmar
 * alguma coisa.
 *
 * A contagem é LINEAR e por linha de início de statement, sobre o texto até o
 * primeiro `expect(`. Ficam de fora os `import` — eles são contados, e melhor,
 * por `importClosureModules` — e as chamadas de estrutura do próprio framework
 * de teste (`describe`, `it`, os hooks), que são ritual e não arranjo.
 *
 * É uma heurística e está dito que é. O que ela tem de ter, e tem, é ser a
 * MESMA dos dois lados: o número só serve comparado com o outro.
 */
export function countArrangeStatements(source: string): number {
  const clean = withoutComments(source)
  const firstAssertion = clean.indexOf('expect(')
  const arrange = firstAssertion === -1 ? clean : clean.slice(0, firstAssertion)

  let statements = 0
  for (const rawLine of arrange.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line.length === 0) continue
    if (line.startsWith('import ') || line.startsWith('export ')) continue
    if (TEST_STRUCTURE.test(line)) continue
    if (!STATEMENT_START.test(line)) continue
    statements += 1
  }
  return statements
}

const DOUBLE_NAME = /(Fake|Stub|Mock|Double|InMemory)[A-Za-z0-9_$]*/g

/**
 * Dublês de colaborador que o spec instancia.
 *
 * A detecção é por CONVENÇÃO DE NOME — `Fake`, `Stub`, `Mock`, `Double`,
 * `InMemory` —, e a limitação está declarada: um dublê batizado de outro jeito
 * não é contado, e o número é um piso e não um teto. A alternativa seria
 * inferir "colaborador substituído" de um grafo de tipos, que é
 * desproporcional para um número que o próprio plano já classifica como
 * grosseiro ("um colaborador grande conta igual a um pequeno").
 *
 * Zero tem significado e é o resultado esperado de um spec de domínio puro:
 * nenhum nome desses aparece porque nada foi substituído.
 */
export function countCollaboratorDoubles(source: string): number {
  const clean = withoutComments(source)
  const names = new Set<string>()
  for (const match of clean.matchAll(DOUBLE_NAME)) {
    const name = match[0]
    // Só conta se o nome for CONSTRUÍDO no spec: mencionar um tipo não é
    // instanciar um dublê.
    if (new RegExp(`(new\\s+${name}\\s*\\(|${name}\\s*\\()`).test(clean)) names.add(name)
  }
  return names.size
}

const FRAMEWORK = /(^|[\\/])(node_modules[\\/](@nestjs|pg|express)([\\/]|$)|node:http$)/

export interface IsolationReport {
  readonly specFile: string
  readonly rule: string
  readonly expectedCode: string
  readonly layer: string
  readonly arrangeStatements: number
  readonly importClosureModules: number
  readonly frameworkModulesInClosure: number
  readonly collaboratorDoublesRequired: number
}

export function measureIsolation(
  repositoryRoot: string,
  architecture: Architecture,
  point: IsolationPoint,
): IsolationReport {
  const source = readFileSync(resolve(repositoryRoot, point.specFile), 'utf8')

  // O ponteiro diz que o spec exercita a regra; esta checagem confere que o
  // arquivo ao menos menciona o código. É um guarda fraco e declarado como
  // tal — o forte é a suíte, que roda os dois specs em todo `yarn test`.
  if (!source.includes(point.expectedCode)) {
    throw new Error(
      `${point.specFile} never mentions ${point.expectedCode}, which medicao/pontos.json says ` +
        'it exercises. The measurement points at a file that measures something else.',
    )
  }

  const classification = classify(point.specFile)
  if (classification === null || classification.architecture !== architecture) {
    throw new Error(
      `${point.specFile} does not classify into ${architecture}. An isolation spec that slipped ` +
        'into another layer measures another thing and stays green.',
    )
  }

  const closure = cruiseEntry(repositoryRoot, point.specFile).modules
  const normalized = point.specFile.replaceAll('\\', '/')
  const reached = closure.filter((module) => module.replaceAll('\\', '/') !== normalized)

  return {
    specFile: normalized,
    rule: point.rule,
    expectedCode: point.expectedCode,
    layer: `${classification.architecture}/${classification.layer}`,
    arrangeStatements: countArrangeStatements(source),
    importClosureModules: reached.length,
    frameworkModulesInClosure: reached.filter((module) => FRAMEWORK.test(module)).length,
    collaboratorDoublesRequired: countCollaboratorDoubles(source),
  }
}
