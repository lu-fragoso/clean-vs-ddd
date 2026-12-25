/** O limiar pré-registrado, aplicado em código.
 *
 *  Ele foi escrito em `docs/mudancas-lacradas.lock` ANTES de existir número
 *  nenhum, e o motivo está lá: decidir o que conta como diferença material
 *  depois de ver os números é escolher a régua pelo resultado.
 *
 *  Este módulo existe para que a aplicação do limiar também não seja uma
 *  escolha feita depois. Os três critérios viram três funções, o veredito sai
 *  delas, e o `results.json` publica a conta inteira — não só a conclusão.
 *
 *  **As frases de veredito são copiadas LITERALMENTE do lock.** Um teste
 *  confere que a frase publicada é a que está lá, para que ninguém a suavize
 *  depois de ver um resultado que não gostou.
 */

/** O recorte de um lado que o limiar precisa. Deliberadamente mínimo: o
 *  limiar não enxerga linhas nem superfície pública, e não deve enxergar —
 *  tamanho não é arquitetura. */
export interface ThresholdInput {
  readonly layersTouchedCount: number
  readonly filesTouchedProduction: number
  readonly failuresOutsideTouchedLayers: number
}

export interface CriterionResult {
  readonly id: 'layersTouched' | 'filesTouchedRatio' | 'failuresOutsideTouchedLayers'
  readonly rule: string
  readonly observed: string
  readonly material: boolean
  /** Só o terceiro critério é decisivo sozinho. */
  readonly decisive: boolean
}

export interface ThresholdVerdict {
  readonly source: string
  readonly criteria: readonly CriterionResult[]
  readonly material: boolean
  readonly decidedBy: readonly string[]
  readonly verdict: string
}

/** Copiada literalmente de `preRegisteredThreshold.notMaterial` do lock. */
export const NOT_MATERIAL_VERDICT = 'indistinguível ao ruído de estilo de um autor só'

const LOCK = 'docs/mudancas-lacradas.lock'

const LAYERS_MIN_DIFFERENCE = 1
const FILES_MIN_RATIO = 1.5

/** `a` e `b` são os dois lados; a ordem entre eles não importa para nenhum dos
 *  três critérios, e isso é de propósito: um limiar que dependesse de qual
 *  arquitetura vem primeiro já embutiria uma preferência. */
export function applyThreshold(a: ThresholdInput, b: ThresholdInput): ThresholdVerdict {
  const layersDifference = Math.abs(a.layersTouchedCount - b.layersTouchedCount)

  const files = [a.filesTouchedProduction, b.filesTouchedProduction]
  const smallest = Math.min(...files)
  const largest = Math.max(...files)
  // Divisão por zero não é um caso teórico: uma mudança que não toca arquivo
  // de produção de um dos lados é exatamente o achado mais forte possível, e
  // devolver `Infinity` em silêncio o esconderia atrás de um número.
  const filesRatio = smallest === 0 ? (largest === 0 ? 1 : Number.POSITIVE_INFINITY) : largest / smallest

  const outside = [a.failuresOutsideTouchedLayers, b.failuresOutsideTouchedLayers]
  const oneLeakedAndTheOtherDidNot =
    (outside[0] > 0 && outside[1] === 0) || (outside[1] > 0 && outside[0] === 0)

  const criteria: readonly CriterionResult[] = [
    {
      id: 'layersTouched',
      rule: `diferença absoluta >= ${LAYERS_MIN_DIFFERENCE}`,
      observed: `|${a.layersTouchedCount} - ${b.layersTouchedCount}| = ${layersDifference}`,
      material: layersDifference >= LAYERS_MIN_DIFFERENCE,
      decisive: false,
    },
    {
      id: 'filesTouchedRatio',
      rule: `razão (maior / menor) >= ${FILES_MIN_RATIO}`,
      observed:
        smallest === 0
          ? `${largest} contra 0`
          : `${largest} / ${smallest} = ${filesRatio.toFixed(3)}`,
      material: filesRatio >= FILES_MIN_RATIO,
      decisive: false,
    },
    {
      id: 'failuresOutsideTouchedLayers',
      rule: 'um lado > 0 e o outro == 0',
      observed: `${outside[0]} contra ${outside[1]}`,
      material: oneLeakedAndTheOtherDidNot,
      decisive: oneLeakedAndTheOtherDidNot,
    },
  ]

  const decidedBy = criteria.filter((c) => c.material).map((c) => c.id)

  return {
    source: `${LOCK} → preRegisteredThreshold`,
    criteria,
    material: decidedBy.length > 0,
    decidedBy,
    // A frase do caso não-material é a do lock, palavra por palavra. No caso
    // material a frase nomeia QUAIS critérios dispararam, porque "material"
    // sozinho mandaria o leitor procurar o motivo na tabela.
    verdict:
      decidedBy.length > 0
        ? `diferença material pelo(s) critério(s): ${decidedBy.join(', ')}`
        : NOT_MATERIAL_VERDICT,
  }
}
