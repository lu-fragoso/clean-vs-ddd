// O GUARDA DE PROSA, rodando dentro do `yarn test` e portanto no CI.
//
// Ele é a resposta a "prosa é onde o `git diff --exit-code` não alcança", que
// já custou duas afirmações erradas publicadas no repositório irmão. O
// `results.json` é guardado por diff; o README, o `medicao/README.md` e o ADR
// não são, e um número pode envelhecer no texto sem que nada fique vermelho.
//
// TRÊS GUARDAS DO PRÓPRIO GUARDA, e sem eles ele é mais uma decoração verde:
//
//   1. divergência entre o que a prosa diz e o que o artefato diz;
//   2. caminho anotado que NÃO resolve no JSON;
//   3. contagem total de âncoras MENOR que um literal fixado — porque um regex
//      que parasse de casar passaria verde varrendo zero âncora, que é a pior
//      forma de verde que existe.
//
// E a fixture negativa: `medicao/fixtures/prose/anchor-that-lies.md`, um
// markdown com âncora deliberadamente errada, sobre o qual o guarda TEM que
// falhar. Um guarda sem falha construída é decoração, e este projeto já
// publicou um guarda que continuou verde depois que o comportamento guardado
// foi apagado.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  PROSE_FILES,
  asProse,
  extractAnchors,
  findMismatches,
  readProseFiles,
  readResults,
  resolvePath,
} from './prose-guard.ts'

const REPOSITORY_ROOT = process.cwd()
const results = readResults(REPOSITORY_ROOT)
const proseFiles = readProseFiles(REPOSITORY_ROOT)
const anchors = proseFiles.flatMap((file) => extractAnchors(file.file, file.markdown))

/**
 * O PISO LITERAL de âncoras. Nunca uma desigualdade contra zero.
 *
 * Se o regex parar de casar — uma mudança de formatação, uma crase trocada por
 * aspas, um espaço a mais onde o padrão não esperava —, a varredura devolve
 * zero divergências e o guarda fica verde sem ter conferido nada. Este número
 * é o que transforma esse silêncio em vermelho.
 *
 * Quando a prosa ganhar números novos de propósito, alguém sobe este literal
 * no mesmo commit. O que ele não pode é virar `> 0`.
 *
 * Subiu de 71 para 108 na Task 5, quando a seção da troca de infraestrutura
 * entrou no `medicao/README.md` com os números dela ancorados, e de 108 para
 * 259 na Task 6, quando entraram o ADR inteiro, a mudança sorteada, o sorteio
 * e o backstop anti-acomodação.
 */
const MINIMUM_ANCHORS = 259

/**
 * Quantos dos três arquivos de prosa existem hoje. `docs/adr-001-clean-ou-ddd.md`
 * entrou na Task 6, e com ele são três. O pino é literal pelo mesmo motivo que
 * o de cima: "ignorado porque não existe" e "ignorado porque sumiu" têm de ser
 * distinguíveis, e um ADR apagado por engano tem de ficar vermelho em vez de
 * ser varrido em silêncio.
 */
const PROSE_FILES_PRESENT = 3

describe('the prose guard scans what it says it scans', () => {
  it('knows the three files, and reads the ones that exist', () => {
    expect([...PROSE_FILES]).toEqual([
      'README.md',
      'medicao/README.md',
      'docs/adr-001-clean-ou-ddd.md',
    ])
    expect(proseFiles.map((file) => file.file)).toEqual([
      'README.md',
      'medicao/README.md',
      'docs/adr-001-clean-ou-ddd.md',
    ])
    expect(proseFiles).toHaveLength(PROSE_FILES_PRESENT)
  })

  it('finds at least the pinned number of anchors', () => {
    // O guarda do guarda nº 3. Um regex que parasse de casar passaria verde
    // com zero âncoras; este número é o que não deixa.
    expect(anchors.length).toBeGreaterThanOrEqual(MINIMUM_ANCHORS)
  })

  it('finds anchors in every prose file that exists', () => {
    // Um arquivo de prosa sem âncora nenhuma é prosa sem número conferido, e
    // isso é exatamente o estado que o guarda existe para impedir.
    for (const file of proseFiles) {
      expect(extractAnchors(file.file, file.markdown).length, file.file).toBeGreaterThan(0)
    }
  })
})

describe('every anchored number matches the versioned artifact', () => {
  it('finds no mismatch in the real prose', () => {
    const mismatches = findMismatches(anchors, results)

    // A mensagem é construída antes da asserção para que uma falha diga QUAL
    // número divergiu, em que arquivo, e o que o artefato de fato traz.
    expect(
      mismatches.map(
        (mismatch) =>
          `${mismatch.file} says ${mismatch.written} for medicao:${mismatch.path}, ` +
          `results.json says ${mismatch.actual}`,
      ),
    ).toEqual([])
  })

  it('resolves every anchored path inside results.json', () => {
    // O guarda do guarda nº 2, sobre a prosa de verdade: um campo renomeado
    // sem atualizar o texto quebra aqui pelo nome do caminho.
    for (const anchor of anchors) {
      expect(() => resolvePath(results, anchor.path), anchor.path).not.toThrow()
    }
  })
})

describe('the guard goes red on the fixture that lies', () => {
  const fixture = readFileSync(
    join(REPOSITORY_ROOT, 'medicao', 'fixtures', 'prose', 'anchor-that-lies.md'),
    'utf8',
  )

  it('extracts both of the fixture anchors', () => {
    // Se o regex parasse de casar, os dois testes seguintes passariam verdes
    // sem ter conferido nada — o modo de falha que a fixture existe para
    // tornar visível.
    expect(extractAnchors('fixture.md', fixture)).toEqual([
      {
        file: 'fixture.md',
        written: '9999',
        path: 'change.open.clean.filesTouched.production',
      },
      {
        file: 'fixture.md',
        written: '3',
        path: 'change.open.ddd.filesTouchedThatNeverExisted',
      },
    ])
  })

  it('reports the wrong number as a mismatch, naming both values', () => {
    const lying = extractAnchors('fixture.md', fixture).filter(
      (anchor) => anchor.path === 'change.open.clean.filesTouched.production',
    )
    const mismatches = findMismatches(lying, results)

    expect(mismatches).toHaveLength(1)
    expect(mismatches[0]?.written).toBe('9999')
    expect(mismatches[0]?.actual).not.toBe('9999')
  })

  it('throws on the anchor whose path does not resolve', () => {
    const broken = extractAnchors('fixture.md', fixture).filter(
      (anchor) => anchor.path === 'change.open.ddd.filesTouchedThatNeverExisted',
    )

    expect(() => findMismatches(broken, results)).toThrow(/does not resolve/)
    expect(() => findMismatches(broken, results)).toThrow(/filesTouchedThatNeverExisted/)
  })
})

describe('the anchor syntax itself', () => {
  it('reads a value, a path, and tolerates the line break between them', () => {
    expect(
      extractAnchors('x.md', 'O Clean tocou `19`\n<!-- medicao:change.open.clean.x -->\nfim.'),
    ).toEqual([{ file: 'x.md', written: '19', path: 'change.open.clean.x' }])
  })

  it('ignores a comment that is not an anchor and a number that has none', () => {
    expect(extractAnchors('x.md', 'O Clean tocou `19` arquivos.')).toEqual([])
    expect(extractAnchors('x.md', '`19` <!-- not an anchor -->')).toEqual([])
    // ESTA é a limitação declarada do guarda, exercitada para que ela seja uma
    // decisão e não um descuido: um número SEM âncora passa intacto. A
    // mitigação é de redação, não de ferramenta, e está escrita no
    // `medicao/README.md`.
  })

  it('renders a list of leaves as prose, and refuses an object', () => {
    expect(asProse(['clean/entities', 'clean/usecases'])).toBe('clean/entities, clean/usecases')
    expect(asProse(4)).toBe('4')
    expect(asProse(true)).toBe('true')
    // Ancorar um objeto inteiro faria o guarda comparar formatação em vez de
    // número, e uma falha dele deixaria de significar "a prosa mentiu".
    expect(() => asProse({ production: 19 })).toThrow(/no prose form/)
  })

  it('refuses a path that walks into a leaf', () => {
    expect(() => resolvePath(results, 'conformanceCases.nope')).toThrow(/not an object/)
  })
})
