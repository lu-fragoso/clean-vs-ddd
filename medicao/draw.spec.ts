// O SORTEIO, RECONFERIDO OFFLINE.
//
// Este arquivo roda dentro do `yarn test` e portanto no CI, e ele NÃO toca a
// rede. É a decisão do lacre, escrita lá: a verificação da ASSINATURA da
// rodada contra a chave pública da rede é script separado e opcional
// (`medicao/verificar-assinatura.mjs`), porque uma suíte que depende de rede
// fica vermelha por motivo que não é o dela.
//
// O QUE ELE CONFERE, e cada item fecha uma forma de publicar mentira em
// silêncio:
//
//   1. o `index` gravado em `results.json` DECORRE da `randomness` gravada —
//      não é um número digitado;
//   2. o `drawnId` é o candidato NAQUELA POSIÇÃO do lacre, com os itens na
//      ordem em que o lacre os lista;
//   3. o `sha256` dos TRÊS textos revelados bate com o do lacre, recalculado
//      dos bytes dos arquivos;
//   4. a rodada do `sorteio.json` é a rodada do lacre, e a rodada do lacre é
//      POSTERIOR à que estava corrente quando o lacre foi commitado.
//
// E as quebras construídas, porque guarda sem falha construída é decoração:
// uma `randomness` que dá outro índice, um texto revelado com um byte a mais,
// uma rodada trocada e uma cadeia trocada.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, rmSync, mkdtempSync, mkdirSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { deriveDraw, drawIndex, readLock, verifyRevealedCandidates } from './metrics/draw.ts'

const REPOSITORY_ROOT = process.cwd()
const lock = readLock(REPOSITORY_ROOT)
const results = JSON.parse(
  readFileSync(join(REPOSITORY_ROOT, 'medicao', 'results.json'), 'utf8'),
) as {
  draw: {
    round: number
    randomness: string
    chainHash: string
    index: number
    drawnId: string
    candidateIds: readonly string[]
    method: string
    revealed: ReadonlyArray<{
      id: string
      file: string
      sha256Recomputed: string
      sha256InLock: string
    }>
  }
}

/**
 * Uma cópia do repositório com um arquivo trocado, para as quebras.
 *
 * O lacre e o `sorteio.json` são dados de entrada do derivador, e a única
 * forma honesta de provar que ele os confere é alterá-los. Alterá-los no
 * repositório de verdade deixaria a suíte suja se um teste falhasse no meio;
 * uma cópia em `tmp` não deixa.
 */
const sandboxes: string[] = []
function sandboxWith(changes: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'cvd-draw-'))
  sandboxes.push(root)
  mkdirSync(join(root, 'docs', 'mudancas-lacradas'), { recursive: true })
  mkdirSync(join(root, 'medicao'), { recursive: true })
  cpSync(
    join(REPOSITORY_ROOT, 'docs', 'mudancas-lacradas'),
    join(root, 'docs', 'mudancas-lacradas'),
    { recursive: true },
  )
  for (const file of ['docs/mudancas-lacradas.lock', 'medicao/sorteio.json']) {
    cpSync(join(REPOSITORY_ROOT, file), join(root, file))
  }
  for (const [file, content] of Object.entries(changes)) {
    writeFileSync(join(root, file), content, 'utf8')
  }
  return root
}

afterAll(() => {
  for (const root of sandboxes) rmSync(root, { recursive: true, force: true })
})

describe('the index follows from the randomness, offline', () => {
  it('recomputes the published index from the published randomness', () => {
    expect(drawIndex(results.draw.randomness, results.draw.candidateIds.length)).toBe(
      results.draw.index,
    )
  })

  it('reads the drawn id at that position of the lock, in the order the lock lists', () => {
    expect(lock.candidates.items.map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(lock.candidates.items[results.draw.index]?.id).toBe(results.draw.drawnId)
    expect(results.draw.candidateIds).toEqual(['a', 'b', 'c'])
  })

  it('is the modulo of a 256 bit integer and not of a truncated one', () => {
    // A ARMADILHA ESPECÍFICA DESTE CÁLCULO. `parseInt(randomness, 16)` cabe
    // num `double` e perde os bits de baixo, que são precisamente os que o
    // módulo lê. Os dois valores abaixo diferem só no último nibble e caem em
    // índices diferentes; um cálculo que usasse `Number` daria o mesmo índice
    // para os dois.
    const base = 'f'.repeat(63)
    expect(drawIndex(`${base}0`, 3)).not.toBe(drawIndex(`${base}1`, 3))
    expect(drawIndex('0'.repeat(64), 3)).toBe(0)
    expect(drawIndex(`${'0'.repeat(63)}1`, 3)).toBe(1)
    expect(drawIndex(`${'0'.repeat(63)}2`, 3)).toBe(2)
    expect(drawIndex(`${'0'.repeat(63)}3`, 3)).toBe(0)
  })

  it('takes the modulo of the candidate count, not of a literal three', () => {
    // Um `3n` escrito dentro do derivador daria índice fora da lista se o pool
    // mudasse de tamanho, e o erro apareceria como "candidato indefinido" num
    // lugar distante daqui.
    expect(drawIndex(`${'0'.repeat(63)}5`, 4)).toBe(1)
    expect(drawIndex(`${'0'.repeat(63)}5`, 2)).toBe(1)
    expect(() => drawIndex('nonsense', 3)).toThrow(/lowercase hex/)
  })
})

describe('the three revealed texts hash to what the lock says', () => {
  it('matches all three, recomputed from the bytes on disk', () => {
    const verified = verifyRevealedCandidates(REPOSITORY_ROOT, lock)
    expect(verified.map((candidate) => `${candidate.id}:${candidate.matches}`)).toEqual([
      'a:true',
      'b:true',
      'c:true',
    ])
  })

  it('publishes the two hashes side by side, recomputed and from the lock', () => {
    // DUAS STRINGS E NÃO UM BOOLEANO. Um `matchesLock: true` que o medidor
    // garante — ele lança quando não bate — nunca poderia aparecer `false`, e
    // seria um campo publicado que não deriva de nada. Com as duas, quem lê
    // compara; e aqui o teste compara as duas contra o lacre em disco.
    for (const candidate of lock.candidates.items) {
      const published = results.draw.revealed.find((entry) => entry.id === candidate.id)
      expect(published?.sha256InLock, candidate.id).toBe(candidate.sha256)
      expect(published?.sha256Recomputed, candidate.id).toBe(candidate.sha256)
      expect(published?.file, candidate.id).toBe(candidate.file)
    }
  })

  it('reveals the two that were not drawn, and not only the winner', () => {
    // Esconder os perdedores tiraria do leitor a única forma de julgar se o
    // pool era honesto. Este teste é o que impede isso de acontecer por
    // descuido numa limpeza futura.
    expect(results.draw.revealed).toHaveLength(3)
    const notDrawn = results.draw.revealed.filter((entry) => entry.id !== results.draw.drawnId)
    expect(notDrawn).toHaveLength(2)
    for (const entry of notDrawn) {
      expect(readFileSync(join(REPOSITORY_ROOT, entry.file), 'utf8').length).toBeGreaterThan(1000)
    }
  })

  it('goes red when a revealed text gains a single byte', () => {
    // A QUEBRA CONSTRUÍDA. Um espaço a mais no fim do arquivo muda o sha256, e
    // o derivador tem de parar em vez de publicar um sorteio sobre um texto
    // que não é o lacrado.
    const original = readFileSync(join(REPOSITORY_ROOT, 'docs', 'mudancas-lacradas', 'b.md'), 'utf8')
    const root = sandboxWith({ 'docs/mudancas-lacradas/b.md': `${original} ` })

    expect(() => deriveDraw(root)).toThrow(/does not hash to what the/)
    expect(
      createHash('sha256')
        .update(readFileSync(join(root, 'docs', 'mudancas-lacradas', 'b.md')))
        .digest('hex'),
    ).not.toBe(lock.candidates.items[1]?.sha256)
  })
})

describe('the beacon is the one the lock pinned', () => {
  it('publishes the pinned round, and the round is ahead of the observed one', () => {
    expect(results.draw.round).toBe(lock.drand.round)
    expect(results.draw.chainHash).toBe(lock.drand.chainHash)
    expect(lock.drand.round).toBeGreaterThan(lock.drand.observedRound)
    expect(lock.drand.round - lock.drand.observedRound).toBe(6000)
  })

  it('records the draw as a draw and not as a manual choice', () => {
    // O fallback do lacre existe e é honesto; o que não é opção é escolher
    // manualmente e CHAMAR de sorteio. Se um dia ele for usado, este teste
    // quebra e alguém escreve a limitação em vez de a esconder.
    expect(results.draw.method).toBe('drand')
  })

  it('goes red when the recorded round is not the pinned one', () => {
    const record = JSON.parse(
      readFileSync(join(REPOSITORY_ROOT, 'medicao', 'sorteio.json'), 'utf8'),
    ) as { beacon: { round: number } }
    const root = sandboxWith({
      'medicao/sorteio.json': JSON.stringify({
        ...record,
        beacon: { ...record.beacon, round: record.beacon.round + 1 },
      }),
    })

    expect(() => deriveDraw(root)).toThrow(/A different round is a different draw/)
  })

  it('goes red when the recorded chain is not the pinned one', () => {
    const record = JSON.parse(
      readFileSync(join(REPOSITORY_ROOT, 'medicao', 'sorteio.json'), 'utf8'),
    ) as { chainHash: string }
    const root = sandboxWith({
      'medicao/sorteio.json': JSON.stringify({ ...record, chainHash: 'f'.repeat(64) }),
    })

    expect(() => deriveDraw(root)).toThrow(/different chain hash/)
  })

  it('goes red when the pinned round already existed at sealing time', () => {
    // O mecanismo inteiro depende disto: um valor que já existia quando o
    // lacre foi commitado é um valor que o autor poderia ter lido antes de
    // escolher o pool.
    const asText = readFileSync(join(REPOSITORY_ROOT, 'docs', 'mudancas-lacradas.lock'), 'utf8')
    const tampered = JSON.parse(asText) as { drand: { observedRound: number; round: number } }
    tampered.drand.observedRound = tampered.drand.round + 1
    const root = sandboxWith({ 'docs/mudancas-lacradas.lock': JSON.stringify(tampered) })

    expect(() => deriveDraw(root)).toThrow(/a round the author could have read/)
  })
})

describe('the randomness is bound to the signature, offline', () => {
  it('is sha256 of the signature, as drand defines it', () => {
    const derived = deriveDraw(REPOSITORY_ROOT)
    expect(derived.sha256OfSignature).toBe(derived.randomness)
  })

  it('goes red when randomness and signature stop agreeing', () => {
    // A QUEBRA CONSTRUÍDA. Trocar um nibble da assinatura quebra a igualdade,
    // e o derivador tem de parar: um dos dois campos foi editado, e sortear
    // sobre um número editado não é sortear.
    const record = JSON.parse(
      readFileSync(join(REPOSITORY_ROOT, 'medicao', 'sorteio.json'), 'utf8'),
    ) as { beacon: { signature: string } }
    const signature = record.beacon.signature
    const flipped = `${signature.slice(0, -1)}${signature.endsWith('a') ? 'b' : 'a'}`
    const root = sandboxWith({
      'medicao/sorteio.json': JSON.stringify({
        ...record,
        beacon: { ...record.beacon, signature: flipped },
      }),
    })

    expect(() => deriveDraw(root)).toThrow(/not sha256 of the recorded signature/)
  })

  it('does not claim to prove that the signature came from the network', () => {
    // O QUE ESTA IGUALDADE NÃO PROVA, exercitado para que a limitação seja uma
    // decisão e não um descuido: qualquer par (assinatura, sha256 dela) passa
    // nela. Só a chave pública da rede distingue a assinatura verdadeira, e
    // essa verificação é `medicao/verificar-assinatura.mjs`, fora do CI.
    const invented = Buffer.from('not a drand signature at all', 'utf8')
    const digest = createHash('sha256').update(invented).digest('hex')
    const record = JSON.parse(
      readFileSync(join(REPOSITORY_ROOT, 'medicao', 'sorteio.json'), 'utf8'),
    ) as { beacon: Record<string, unknown> }
    const root = sandboxWith({
      'medicao/sorteio.json': JSON.stringify({
        ...record,
        beacon: { ...record.beacon, signature: invented.toString('hex'), randomness: digest },
      }),
    })

    // Passa pela igualdade e muda o sorteio: é exatamente por isso que a
    // verificação de assinatura existe, e por isso que ela está documentada em
    // vez de omitida.
    const derived = deriveDraw(root)
    expect(derived.sha256OfSignature).toBe(derived.randomness)
    expect(derived.drawnId).not.toBe(results.draw.drawnId)
  })
})

describe('the whole derivation, end to end and offline', () => {
  it('reproduces every field the artifact publishes about the draw', () => {
    const derived = deriveDraw(REPOSITORY_ROOT)

    expect(derived.round).toBe(results.draw.round)
    expect(derived.randomness).toBe(results.draw.randomness)
    expect(derived.chainHash).toBe(results.draw.chainHash)
    expect(derived.index).toBe(results.draw.index)
    expect(derived.drawnId).toBe(results.draw.drawnId)
  })

  it('derives the drawn id instead of reading it from anywhere', () => {
    // O campo que mais facilmente seria digitado à mão. Com a randomness do
    // sorteio e os três ids, o resultado é `b`; com uma randomness diferente,
    // é outro — e nada no repositório grava `b` como uma escolha.
    const ids = lock.candidates.items.map((item) => item.id)
    expect(ids[drawIndex(results.draw.randomness, 3)]).toBe('b')
    expect(ids[drawIndex(`${'0'.repeat(63)}0`, 3)]).toBe('a')
    expect(ids[drawIndex(`${'0'.repeat(63)}2`, 3)]).toBe('c')
  })
})
