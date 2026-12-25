// O medidor da troca de infraestrutura, testado contra uma árvore SINTÉTICA
// cujo diff é conhecido de antemão.
//
// Os números assertados aqui são deriváveis lendo as constantes deste arquivo:
// não há "rodar e pinar o que sair". Quando um deles deixar de bater é porque
// o medidor mudou, não porque o repositório mudou.
//
// PINOS LITERAIS, NUNCA DESIGUALDADE. Uma regressão de 5 para 50 passaria
// verde num `toBeGreaterThan(1)`, e este projeto já pagou por essa lição.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  countAddedLines,
  diffNameStatus,
  isEffectiveLine,
  measureInfraSwapSide,
  assertPointAgreesWithTheClassifier,
  type InfraSwapArchitecturePoint,
} from './infra-swap.ts'

// --------------------------------------------------------------------------
// O conteúdo da fixture. Cada contagem assertada lá embaixo sai daqui.
// --------------------------------------------------------------------------

/** 5 linhas efetivas, 10 no total: 3 de comentário e 2 em branco. */
const REPOSITORY_FILE = [
  '// um comentário de linha',
  '/* um bloco',
  ' * continuado */',
  '',
  'export class Repo {',
  '  load(): string {',
  '    return "row"',
  '  }',
  '',
  '}',
].join('\n')

const REPOSITORY_FILE_EFFECTIVE_LINES = 5
const REPOSITORY_FILE_TOTAL_LINES = 10

/** 3 linhas efetivas, 6 no total: 2 de comentário SQL e 1 em branco. */
const SCHEMA_FILE = [
  '-- o esquema',
  '-- idempotente',
  '',
  'CREATE SCHEMA IF NOT EXISTS clean;',
  'CREATE TABLE IF NOT EXISTS clean.t (',
  '  id text PRIMARY KEY);',
].join('\n')

const SCHEMA_FILE_EFFECTIVE_LINES = 3

const BASELINE_REF = 'fixture/before'
const SWAPPED_REF = 'fixture/after'
const ORPHAN_REF = 'fixture/orphan'

function run(repository: string, ...args: readonly string[]): string {
  return execFileSync('git', ['-C', repository, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Fixture Author',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture Author',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
      GIT_AUTHOR_DATE: '2026-01-01T00:00:00+00:00',
      GIT_COMMITTER_DATE: '2026-01-01T00:00:00+00:00',
    },
  })
}

function write(repository: string, path: string, content: string): void {
  const absolute = join(repository, path)
  mkdirSync(dirname(absolute), { recursive: true })
  writeFileSync(absolute, `${content}\n`, 'utf8')
}

let repository = ''

const POINT: InfraSwapArchitecturePoint = {
  to: SWAPPED_REF,
  pathspec: ['01-clean'],
  infrastructureLayer: 'infrastructure',
  compositionRootFile: '01-clean/infrastructure/wiring.ts',
  compositionRootLayer: 'infrastructure',
  mappingFiles: ['01-clean/infrastructure/postgres/repo.ts'],
  schemaFiles: ['01-clean/infrastructure/postgres/schema.sql'],
}

beforeAll(() => {
  repository = mkdtempSync(join(tmpdir(), 'infra-swap-fixture-'))
  run(repository, 'init', '--quiet', '--initial-branch=main')

  // Antes: duas camadas, nenhuma persistência.
  write(repository, '01-clean/entities/thing.ts', 'export const thing = 1')
  write(repository, '01-clean/infrastructure/wiring.ts', 'export const wiring = "memory"')
  run(repository, 'add', '.')
  run(repository, 'commit', '--quiet', '-m', 'before')
  run(repository, 'tag', BASELINE_REF)

  // Depois: dois arquivos novos de infraestrutura, um spec novo de
  // infraestrutura, a composição editada e UM arquivo fora da infraestrutura
  // editado — que é o caso que `outsideInfraFilesChanged` existe para pegar.
  write(repository, '01-clean/infrastructure/postgres/repo.ts', REPOSITORY_FILE)
  write(repository, '01-clean/infrastructure/postgres/schema.sql', SCHEMA_FILE)
  write(repository, '01-clean/infrastructure/postgres/repo.spec.ts', 'export const spec = 1')
  write(repository, '01-clean/infrastructure/wiring.ts', 'export const wiring = "postgres"')
  write(repository, '01-clean/entities/thing.ts', 'export const thing = 2')
  run(repository, 'add', '.')
  run(repository, 'commit', '--quiet', '-m', 'after')
  run(repository, 'tag', SWAPPED_REF)

  // E uma terceira ponta com um arquivo numa pasta que não é camada nenhuma.
  write(repository, '01-clean/helpers/orphan.ts', 'export const orphan = 1')
  run(repository, 'add', '.')
  run(repository, 'commit', '--quiet', '-m', 'orphan')
  run(repository, 'tag', ORPHAN_REF)
})

afterAll(() => {
  if (repository !== '') rmSync(repository, { recursive: true, force: true })
})

describe('telling an added file from an edited one', () => {
  it('reads the status letter of every changed path', () => {
    const status = diffNameStatus(repository, BASELINE_REF, SWAPPED_REF, ['01-clean'])
    expect([...status.entries()].sort((left, right) => left[0].localeCompare(right[0]))).toEqual([
      ['01-clean/entities/thing.ts', 'modified'],
      ['01-clean/infrastructure/postgres/repo.spec.ts', 'added'],
      ['01-clean/infrastructure/postgres/repo.ts', 'added'],
      ['01-clean/infrastructure/postgres/schema.sql', 'added'],
      ['01-clean/infrastructure/wiring.ts', 'modified'],
    ])
  })
})

describe('counting the lines that are mapping and not prose', () => {
  it('keeps code and drops blanks and comments, in TypeScript and in SQL', () => {
    expect(isEffectiveLine('export class Repo {')).toBe(true)
    expect(isEffectiveLine('')).toBe(false)
    expect(isEffectiveLine('   ')).toBe(false)
    expect(isEffectiveLine('// comentário')).toBe(false)
    expect(isEffectiveLine('/* bloco')).toBe(false)
    expect(isEffectiveLine(' * continuação')).toBe(false)
    expect(isEffectiveLine(' */')).toBe(false)
    expect(isEffectiveLine('-- comentário de SQL')).toBe(false)
    expect(isEffectiveLine('CREATE TABLE t ();')).toBe(true)
  })

  it('counts the added lines of a declared file, with and without the filter', () => {
    expect(countAddedLines(repository, BASELINE_REF, SWAPPED_REF, POINT.mappingFiles)).toEqual({
      effective: REPOSITORY_FILE_EFFECTIVE_LINES,
      includingComments: REPOSITORY_FILE_TOTAL_LINES,
    })
  })

  it('counts nothing when no file is declared, instead of counting everything', () => {
    // A QUEBRA CONSTRUÍDA: uma lista vazia de arquivos de mapeamento. Um
    // `git diff -- ` sem caminho nenhum diffa a árvore inteira, e
    // `mappingLines` passaria a ser o total do lado — um número plausível de
    // se ler e completamente errado.
    expect(countAddedLines(repository, BASELINE_REF, SWAPPED_REF, [])).toEqual({
      effective: 0,
      includingComments: 0,
    })
  })
})

describe('measuring one side of the infrastructure swap', () => {
  it('separates what changed inside infrastructure from what changed outside it', () => {
    const side = measureInfraSwapSide(repository, BASELINE_REF, 'clean', POINT)

    expect(side.filesTouched).toEqual({ production: 4, test: 1 })
    expect(side.infraFilesAdded).toEqual({ production: 2, test: 1 })
    expect(side.infraFilesChanged).toEqual({ production: 3, test: 1 })

    // O arquivo fora da infraestrutura sai COM O NOME. Uma contagem maior que
    // zero sem os nomes é acusação sem objeto.
    expect(side.outsideInfraFilesChanged).toBe(1)
    expect(side.outsideInfraFiles).toEqual([
      { path: '01-clean/entities/thing.ts', layer: 'entities' },
    ])
    expect(side.outsideInfraFilePaths).toEqual(['01-clean/entities/thing.ts'])

    expect(side.mappingLines).toBe(REPOSITORY_FILE_EFFECTIVE_LINES)
    expect(side.mappingLinesIncludingComments).toBe(REPOSITORY_FILE_TOTAL_LINES)
    expect(side.schemaLines).toBe(SCHEMA_FILE_EFFECTIVE_LINES)
    expect(side.compositionRootLayer).toBe('infrastructure')
  })

  it('refuses a declared infrastructure layer that is not a layer of that architecture', () => {
    // A QUEBRA CONSTRUÍDA. `infra` em vez de `infrastructure` não é erro de
    // digitação inofensivo: TODO arquivo cairia em "fora da infraestrutura" e
    // o número publicado seria alto, plausível e completamente falso.
    expect(() =>
      assertPointAgreesWithTheClassifier('clean', { ...POINT, infrastructureLayer: 'infra' }),
    ).toThrow(/is not a declared layer/)
  })

  it('refuses a composition root whose declared layer contradicts the classifier', () => {
    // A SEGUNDA QUEBRA CONSTRUÍDA. `compositionRootLayer` é a EXPLICAÇÃO
    // publicada ao lado do número; declarada errada, ela contradiz em silêncio
    // o que o classificador diz do mesmo arquivo.
    expect(() =>
      assertPointAgreesWithTheClassifier('clean', { ...POINT, compositionRootLayer: 'entities' }),
    ).toThrow(/contradict the published number/)

    expect(() =>
      assertPointAgreesWithTheClassifier('clean', {
        ...POINT,
        compositionRootFile: '01-clean/helpers/orphan.ts',
      }),
    ).toThrow(/matches no layer glob/)
  })

  it('stops the measurement when a changed file matches no layer', () => {
    // A QUEBRA CONSTRUÍDA, e é a mesma do guarda `filesUnclassified`: uma
    // pasta nova que ninguém classificou não viola regra de dependência
    // nenhuma, porque não é nada. Aqui ela também não poderia cair em "dentro"
    // nem em "fora" da infraestrutura sem alguém decidir em silêncio.
    expect(() =>
      measureInfraSwapSide(repository, BASELINE_REF, 'clean', { ...POINT, to: ORPHAN_REF }),
    ).toThrow(/matches no layer glob/)
  })
})
