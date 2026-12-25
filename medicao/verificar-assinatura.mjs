// Verificação da RODADA DO SORTEIO contra a rede drand. Script separado,
// opcional, e FORA DO CI.
//
//     node medicao/verificar-assinatura.mjs
//
// POR QUE ELE NÃO ESTÁ NA SUÍTE. O lacre decidiu isso antes de existir
// implementação, e a razão está escrita lá: esta verificação depende de REDE, e
// uma suíte que depende de rede fica vermelha por motivo que não é o dela — o
// CI acusaria "o sorteio está errado" quando o que houve foi um DNS lento. O
// que entra no CI é `medicao/draw.spec.ts`, que reconfere offline que o índice
// decorre da aleatoriedade gravada e que os três textos revelados batem com os
// hashes do lacre.
//
// O QUE ESTE SCRIPT ACRESCENTA ao que a suíte já confere:
//
//   1. que a rede responde HOJE o mesmo que `medicao/sorteio.json` gravou. É a
//      verificação que qualquer terceiro consegue repetir, hoje ou em cinco
//      anos, e é a razão de a rodada ter sido pinada num beacon público;
//   2. que a `randomness` é o sha256 da assinatura — isso a suíte já faz,
//      repetido aqui para o script ser auto-contido;
//   3. que a ASSINATURA é da rede, contra a chave pública da cadeia. Esta
//      última exige uma biblioteca de curva BLS, que este repositório NÃO
//      instala: ela não tem nada a ver com comparar duas arquiteturas, e
//      acrescentá-la só para um script opcional seria uma dependência a mais no
//      `yarn install` de quem clona.
//
// Para rodar o item 3, instale a biblioteca FORA do repositório e aponte o
// caminho dela:
//
//     npm i --no-save @noble/curves
//     BLS_FROM=./node_modules/@noble/curves node medicao/verificar-assinatura.mjs
//
// A cadeia é a `quicknet`, esquema `bls-unchained-g1-rfc9380`: a assinatura
// está em G1 (48 bytes) e a chave pública em G2 (96 bytes), e a mensagem
// assinada é o sha256 do número da rodada em big-endian de 8 bytes.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const lock = JSON.parse(readFileSync(join(root, 'docs', 'mudancas-lacradas.lock'), 'utf8'))
const record = JSON.parse(readFileSync(join(root, 'medicao', 'sorteio.json'), 'utf8'))

let failures = 0
/**
 * Um item de verificação. Anotado por JSDoc porque `yarn build` é
 * `tsc --noEmit` sobre o repositório INTEIRO, `.mjs` incluído — um script que
 * o compilador não olha é um script que apodrece sem ninguém ver.
 *
 * @param {string} label
 * @param {boolean} ok
 * @param {string} [detail]
 */
const check = (label, ok, detail) => {
  process.stdout.write(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail === undefined ? '' : ` — ${detail}`}\n`)
  if (!ok) failures += 1
}

check(
  'the recorded round is the one the lock pinned',
  record.beacon.round === lock.drand.round,
  `${record.beacon.round} against ${lock.drand.round}`,
)
check(
  'the recorded chain is the one the lock pinned',
  record.chainHash === lock.drand.chainHash,
)

const digest = createHash('sha256').update(Buffer.from(record.beacon.signature, 'hex')).digest('hex')
check('randomness is sha256 of the signature', digest === record.beacon.randomness, digest)

const url = `${lock.drand.api}/public/${lock.drand.round}`
process.stdout.write(`\nGET ${url}\n`)
/** @type {{ randomness: string, signature: string }} */
let live
try {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  live = /** @type {{ randomness: string, signature: string }} */ (await response.json())
} catch (error) {
  process.stdout.write(
    `\nthe network did not answer (${String(error)}).\n` +
      'Nothing above is invalidated by that: the offline checks stand, and\n' +
      '`medicao/draw.spec.ts` runs them in CI. Try again when there is a network.\n',
  )
  process.exit(failures === 0 ? 0 : 1)
}

check('the network still answers the same randomness', live.randomness === record.beacon.randomness)
check('the network still answers the same signature', live.signature === record.beacon.signature)

const blsFrom = process.env['BLS_FROM']
if (blsFrom === undefined) {
  process.stdout.write(
    '\nskipped: the BLS signature check against the public key of the chain.\n' +
      'It needs a curve library this repository deliberately does not install.\n' +
      'To run it:  npm i --no-save @noble/curves && BLS_FROM=./node_modules/@noble/curves node medicao/verificar-assinatura.mjs\n',
  )
} else {
  // `pathToFileURL`, e não a string crua: no Windows um caminho absoluto como
  // `C:\...` é lido pelo loader de ESM como um protocolo chamado `c:`, e o
  // import falha com `ERR_UNSUPPORTED_ESM_URL_SCHEME`. Encontrado rodando.
  const { pathToFileURL } = await import('node:url')
  const { resolve } = await import('node:path')
  const { bls12_381 } = await import(
    pathToFileURL(resolve(blsFrom, 'bls12-381.js')).href
  )
  // A mensagem de uma rodada UNCHAINED é o sha256 do número da rodada em
  // big-endian de 8 bytes — e só isso. Numa cadeia encadeada entraria também a
  // assinatura anterior; `quicknet` não é encadeada, e é por isso que uma
  // rodada futura pode ser conferida sem reconstruir a história inteira.
  const roundBytes = Buffer.alloc(8)
  roundBytes.writeBigUInt64BE(BigInt(lock.drand.round))
  const message = createHash('sha256').update(roundBytes).digest()

  // `shortSignatures` e não `longSignatures`: em `bls-unchained-g1-rfc9380` a
  // assinatura está em G1 (48 bytes) e a chave pública em G2 (96 bytes) — o
  // inverso do esquema clássico. Trocar os dois faz a verificação devolver
  // `false` sem erro nenhum, que é a forma mais silenciosa de este script
  // mentir.
  const DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_'
  const hashed = bls12_381.shortSignatures.hash(message, DST)
  const valid = bls12_381.shortSignatures.verify(
    Buffer.from(record.beacon.signature, 'hex'),
    hashed,
    Buffer.from(lock.drand.publicKey, 'hex'),
  )
  check('the signature verifies against the public key of the chain', valid === true)

  // A QUEBRA CONSTRUÍDA, aqui dentro: a mesma assinatura contra a mensagem da
  // rodada SEGUINTE tem de falhar. Sem ela, um `verify` que devolvesse `true`
  // para qualquer coisa passaria despercebido — e este script existe
  // justamente para ser o que não passa despercebido.
  const nextRound = Buffer.alloc(8)
  nextRound.writeBigUInt64BE(BigInt(lock.drand.round + 1))
  const wrong = bls12_381.shortSignatures.verify(
    Buffer.from(record.beacon.signature, 'hex'),
    bls12_381.shortSignatures.hash(createHash('sha256').update(nextRound).digest(), DST),
    Buffer.from(lock.drand.publicKey, 'hex'),
  )
  check('the same signature does NOT verify for the next round', wrong === false)
}

process.stdout.write(
  failures === 0
    ? '\nthe draw is the round the lock pinned, and the round is what the network says.\n'
    : `\n${failures} check(s) failed.\n`,
)
process.exit(failures === 0 ? 0 : 1)
