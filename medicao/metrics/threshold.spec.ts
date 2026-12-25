import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyThreshold,
  NOT_MATERIAL_VERDICT,
  type ThresholdInput,
} from './threshold.ts'

// `process.cwd()` e nao `import.meta.dirname`: o tsconfig emite CommonJS, e
// os outros tres specs deste diretorio ja resolvem assim.
const REPOSITORY_ROOT = process.cwd()

const lock = (): Record<string, unknown> =>
  JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'docs/mudancas-lacradas.lock'), 'utf8'))

const results = (): Record<string, any> =>
  JSON.parse(readFileSync(resolve(REPOSITORY_ROOT, 'medicao/results.json'), 'utf8'))

/** Um lado neutro: nenhum critério dispara contra outro igual a ele. */
const neutral: ThresholdInput = {
  layersTouchedCount: 4,
  filesTouchedProduction: 10,
  failuresOutsideTouchedLayers: 0,
}

describe('o limiar pré-registrado', () => {
  // O teste que importa mais que todos os outros deste arquivo. A frase do
  // caso não-material é a única coisa que impede alguém de, vendo um empate,
  // trocar "indistinguível" por algo que soe mais conclusivo. Ela está no
  // lacre, commitada antes de existir número, e aqui ela é conferida CONTRA O
  // LACRE — não contra uma constante que a própria pessoa poderia editar.
  it('uses the exact not-material sentence the lock registered', () => {
    const registered = (lock().preRegisteredThreshold as { notMaterial: readonly string[] })
      .notMaterial
    const joined = registered.join(' ')

    expect(joined).toContain(NOT_MATERIAL_VERDICT)
    expect(applyThreshold(neutral, neutral).verdict).toBe(NOT_MATERIAL_VERDICT)
  })

  it('declares nothing material when both sides look alike', () => {
    const verdict = applyThreshold(neutral, neutral)
    expect(verdict.material).toBe(false)
    expect(verdict.decidedBy).toEqual([])
    expect(verdict.criteria.map((c) => c.material)).toEqual([false, false, false])
  })

  // Os três critérios, um a um, cada um pelo seu próprio caminho. Um teste só
  // com os três disparando juntos passaria verde com dois deles quebrados.
  it('fires on a one-layer difference, which is the architectural signal', () => {
    const verdict = applyThreshold(neutral, { ...neutral, layersTouchedCount: 3 })
    expect(verdict.decidedBy).toEqual(['layersTouched'])
    expect(verdict.material).toBe(true)
  })

  it('fires at exactly 1,5x of production files, not only beyond it', () => {
    // A fronteira é `>=`, e é aqui que se verifica — um `>` passaria neste
    // caso e ninguém notaria até alguém medir exatamente 15 contra 10.
    const exactly = applyThreshold(neutral, { ...neutral, filesTouchedProduction: 15 })
    expect(exactly.decidedBy).toEqual(['filesTouchedRatio'])

    const justBelow = applyThreshold(neutral, { ...neutral, filesTouchedProduction: 14 })
    expect(justBelow.decidedBy).toEqual([])
  })

  it('does not care which side is the larger one', () => {
    const left = applyThreshold({ ...neutral, filesTouchedProduction: 20 }, neutral)
    const right = applyThreshold(neutral, { ...neutral, filesTouchedProduction: 20 })
    expect(left.decidedBy).toEqual(right.decidedBy)
    expect(left.verdict).toBe(right.verdict)
  })

  it('treats a leak on one side only as decisive by itself', () => {
    const verdict = applyThreshold(neutral, { ...neutral, failuresOutsideTouchedLayers: 1 })
    expect(verdict.decidedBy).toEqual(['failuresOutsideTouchedLayers'])
    const criterion = verdict.criteria.find((c) => c.id === 'failuresOutsideTouchedLayers')
    expect(criterion?.decisive).toBe(true)
  })

  // O caso que o repositório de fato encontrou: os dois lados vazaram para os
  // mesmos arquivos compartilhados. Vazar dos DOIS lados não diferencia nada,
  // e um critério escrito como "algum lado > 0" chamaria isso de material.
  it('stays silent when both sides leak, because that separates nothing', () => {
    const both = applyThreshold(
      { ...neutral, failuresOutsideTouchedLayers: 8 },
      { ...neutral, failuresOutsideTouchedLayers: 8 },
    )
    expect(both.decidedBy).toEqual([])
    expect(both.verdict).toBe(NOT_MATERIAL_VERDICT)
  })

  it('reports a side that touched no production file as an infinite ratio, not as a crash', () => {
    const verdict = applyThreshold({ ...neutral, filesTouchedProduction: 0 }, neutral)
    const criterion = verdict.criteria.find((c) => c.id === 'filesTouchedRatio')
    expect(criterion?.observed).toBe('10 contra 0')
    expect(criterion?.material).toBe(true)
  })

  it('names every criterion that fired, not just the first', () => {
    const verdict = applyThreshold(neutral, {
      layersTouchedCount: 2,
      filesTouchedProduction: 30,
      failuresOutsideTouchedLayers: 5,
    })
    expect(verdict.decidedBy).toEqual([
      'layersTouched',
      'filesTouchedRatio',
      'failuresOutsideTouchedLayers',
    ])
    expect(verdict.verdict).toContain('layersTouched')
    expect(verdict.verdict).toContain('failuresOutsideTouchedLayers')
  })
})

describe('o veredito publicado em results.json', () => {
  // A ponte entre o módulo e o artefato: o bloco publicado tem de ser o que
  // esta função produz a partir dos números publicados ao lado dele. Sem isto,
  // o `threshold` do artefato poderia ser editado à mão sem nada acusar.
  it('is what the threshold produces from the numbers published beside it', () => {
    const open = results().change.open
    const input = (architecture: 'clean' | 'ddd'): ThresholdInput => ({
      layersTouchedCount: open[architecture].layersTouchedCount,
      filesTouchedProduction: open[architecture].filesTouched.production,
      failuresOutsideTouchedLayers:
        open[architecture].baselineSuiteReplay.failuresOutsideTouchedLayers,
    })

    const recomputed = applyThreshold(input('clean'), input('ddd'))

    expect(open.threshold.verdict).toBe(recomputed.verdict)
    expect(open.threshold.material).toBe(recomputed.material)
    expect(open.threshold.decidedBy).toEqual(recomputed.decidedBy)
    expect(open.threshold.criteria).toEqual(recomputed.criteria)
  })

  it('records this verdict as the contaminated one, so nobody reads it as the conclusion', () => {
    const open = results().change.open
    expect(open.contaminated).toBe(true)
    expect(JSON.stringify(open.threshold.whatThisIs)).toContain('CONTAMINADA')
  })
})
