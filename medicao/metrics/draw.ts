// O SORTEIO DA MUDANÇA #2, derivado em código a partir de dois arquivos
// versionados e de mais nada.
//
// As entradas são `docs/mudancas-lacradas.lock` — o lacre, o primeiro commit
// deste repositório depois do README — e `medicao/sorteio.json`, a resposta da
// rede drand para a rodada que o lacre pinou. Nenhum valor derivado é digitado
// em lugar nenhum: o `index` sai da `randomness` por aritmética, o id sorteado
// sai da posição no lacre, e os três `sha256` saem dos bytes dos arquivos
// revelados.
//
// POR QUE ISSO IMPORTA, e é a armadilha que este módulo existe para fechar: um
// `drawnId: "b"` escrito à mão no `results.json` seria um campo que nunca
// poderia divergir daquilo que ele afirma derivar, e publicaria uma mentira em
// silêncio se alguém trocasse a rodada. Aqui ele só pode sair do cálculo, e
// `medicao/draw.spec.ts` reconfere o cálculo offline — com a quebra
// construída, porque guarda sem falha construída é decoração.
//
// O PROCEDIMENTO É O DO LACRE, literalmente (`drawProcedure.steps`):
//   1. GET <api>/public/<round> — feito uma vez, por uma pessoa, e gravado em
//      `medicao/sorteio.json`.
//   2. gravar `round`, `randomness` e `chainHash` no artefato.
//   3. index = Number(BigInt('0x' + randomness) % 3n).
//   4. o id sorteado é `candidates.items[index].id`, na ordem a, b, c.
//   5. revelar os TRÊS textos e conferir o sha256 de cada um.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface LockCandidate {
  readonly id: string
  readonly file: string
  readonly sha256: string
}

export interface Lock {
  readonly candidates: {
    readonly hashAlgorithm: string
    readonly items: readonly LockCandidate[]
  }
  readonly drand: {
    readonly network: string
    readonly chainHash: string
    readonly api: string
    readonly round: number
    readonly observedRound: number
    readonly periodSeconds: number
    readonly genesisTime: number
  }
}

export interface Beacon {
  readonly round: number
  readonly randomness: string
  readonly signature: string
}

export interface DrawRecord {
  readonly method: string
  readonly network: string
  readonly chainHash: string
  readonly api: string
  readonly beacon: Beacon
}

export function readLock(repositoryRoot: string): Lock {
  return JSON.parse(
    readFileSync(join(repositoryRoot, 'docs', 'mudancas-lacradas.lock'), 'utf8'),
  ) as Lock
}

export function readDrawRecord(repositoryRoot: string): DrawRecord {
  return JSON.parse(readFileSync(join(repositoryRoot, 'medicao', 'sorteio.json'), 'utf8')) as DrawRecord
}

/**
 * `index = Number(BigInt('0x' + randomness) % 3n)`, o passo 3 do lacre.
 *
 * O módulo é a QUANTIDADE DE CANDIDATAS e não um `3` escrito aqui: se o pool
 * tivesse outro tamanho, um literal daria um índice errado em silêncio.
 */
export function drawIndex(randomness: string, candidateCount: number): number {
  if (!/^[0-9a-f]+$/.test(randomness)) {
    throw new Error(`the randomness of a drand round is lowercase hex; "${randomness}" is not`)
  }
  if (candidateCount < 1) throw new Error('a draw needs at least one candidate')
  return Number(BigInt(`0x${randomness}`) % BigInt(candidateCount))
}

export interface RevealedCandidate {
  readonly id: string
  readonly file: string
  /** O que o lacre diz. */
  readonly sha256Expected: string
  /** O que os bytes do arquivo revelado dizem hoje. */
  readonly sha256Actual: string
  readonly matches: boolean
}

/** O sha256 de cada texto revelado, recalculado dos BYTES do arquivo. */
export function verifyRevealedCandidates(
  repositoryRoot: string,
  lock: Lock,
): readonly RevealedCandidate[] {
  if (lock.candidates.hashAlgorithm !== 'sha256') {
    throw new Error(`the lock hashes with ${lock.candidates.hashAlgorithm}, which this does not`)
  }
  return lock.candidates.items.map((item) => {
    const actual = createHash('sha256').update(readFileSync(join(repositoryRoot, item.file))).digest('hex')
    return {
      id: item.id,
      file: item.file,
      sha256Expected: item.sha256,
      sha256Actual: actual,
      matches: actual === item.sha256,
    }
  })
}

export interface DrawOutcome {
  readonly method: string
  readonly network: string
  readonly chainHash: string
  readonly round: number
  readonly randomness: string
  readonly signature: string
  /**
   * `sha256(signature)`, recalculado dos bytes da assinatura.
   *
   * No drand a `randomness` de uma rodada É o sha256 da assinatura dela. Este
   * campo é publicado AO LADO da `randomness` em vez de um booleano "confere":
   * um booleano que o derivador garante ser `true` nunca poderia ser `false`, e
   * publicá-lo seria publicar um campo que não deriva de nada. Duas strings
   * lado a lado, qualquer leitor compara.
   */
  readonly sha256OfSignature: string
  readonly index: number
  readonly drawnId: string
  readonly candidateIds: readonly string[]
  readonly revealed: readonly RevealedCandidate[]
  readonly roundTimeUtc: string
  readonly observedRoundAtSealing: number
  readonly roundsAhead: number
}

/**
 * O sorteio inteiro, derivado.
 *
 * Os guardas que ele impõe, e cada um fecha uma forma de publicar número
 * errado em silêncio:
 *   - a rodada do `sorteio.json` É a rodada do lacre. Uma rodada diferente
 *     seria outro sorteio com cara de ser o mesmo;
 *   - a cadeia do `sorteio.json` É a cadeia do lacre. A `randomness` de outra
 *     rede é um número válido que não quer dizer nada aqui;
 *   - a rodada pinada é POSTERIOR à observada quando o lacre foi commitado.
 *     Se não fosse, o valor já existiria e o mecanismo inteiro cairia;
 *   - os três sha256 batem.
 */
export function deriveDraw(repositoryRoot: string): DrawOutcome {
  const lock = readLock(repositoryRoot)
  const record = readDrawRecord(repositoryRoot)

  if (record.beacon.round !== lock.drand.round) {
    throw new Error(
      `medicao/sorteio.json holds round ${record.beacon.round} and the lock pinned ` +
        `${lock.drand.round}. A different round is a different draw.`,
    )
  }
  if (record.chainHash !== lock.drand.chainHash) {
    throw new Error(
      'medicao/sorteio.json holds a different chain hash than the lock. The randomness of ' +
        'another network is a valid number that means nothing here.',
    )
  }
  if (lock.drand.round <= lock.drand.observedRound) {
    throw new Error(
      `the lock pinned round ${lock.drand.round} and had already observed ` +
        `${lock.drand.observedRound}. A round that already existed when the lock was committed ` +
        'is a round the author could have read.',
    )
  }

  const revealed = verifyRevealedCandidates(repositoryRoot, lock)
  const mismatched = revealed.filter((candidate) => !candidate.matches)
  if (mismatched.length > 0) {
    throw new Error(
      `the revealed text of ${mismatched.map((c) => c.id).join(', ')} does not hash to what the ` +
        'lock says. The seal is broken and no number below means anything.',
    )
  }

  // A `randomness` É o sha256 da assinatura — é assim que o drand a define.
  // Confere-se offline, sem a chave pública da rede, e o que ela prova é que o
  // número que decidiu o sorteio está amarrado à assinatura publicada. O que
  // ela NÃO prova é que a assinatura é da rede: isso exige a chave pública e
  // está em `medicao/verificar-assinatura.mjs`.
  const sha256OfSignature = createHash('sha256')
    .update(Buffer.from(record.beacon.signature, 'hex'))
    .digest('hex')
  if (sha256OfSignature !== record.beacon.randomness) {
    throw new Error(
      `the recorded randomness is not sha256 of the recorded signature: ${sha256OfSignature} ` +
        `against ${record.beacon.randomness}. One of the two was edited.`,
    )
  }

  const candidateIds = lock.candidates.items.map((item) => item.id)
  const index = drawIndex(record.beacon.randomness, candidateIds.length)
  const drawn = lock.candidates.items[index]
  if (drawn === undefined) throw new Error(`no candidate at index ${index}`)

  // `genesisTime + (round - 1) * periodSeconds`, a conta que o próprio lacre
  // escreve. Nenhum relógio: o instante sai da rodada, e a mesma rodada dá o
  // mesmo instante em qualquer execução.
  const roundTimeUtc = new Date(
    (lock.drand.genesisTime + (lock.drand.round - 1) * lock.drand.periodSeconds) * 1000,
  ).toISOString()

  return {
    method: record.method,
    network: record.network,
    chainHash: record.chainHash,
    round: record.beacon.round,
    randomness: record.beacon.randomness,
    signature: record.beacon.signature,
    sha256OfSignature,
    index,
    drawnId: drawn.id,
    candidateIds,
    revealed,
    roundTimeUtc,
    observedRoundAtSealing: lock.drand.observedRound,
    roundsAhead: lock.drand.round - lock.drand.observedRound,
  }
}
