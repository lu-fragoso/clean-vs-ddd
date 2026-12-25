// Classificador de camadas: de um caminho de arquivo para a camada a que ele
// pertence, nas duas arquiteturas.
//
// Este módulo é a fonte única da pergunta "de que camada é este arquivo?", e
// isso é deliberado: o `.dependency-cruiser.js` e o medidor PRECISAM concordar.
// Se a regra de dependência proíbe `entities/` de importar `infrastructure/` e
// o medidor acha que `entities/` é outra coisa, o número `layersTouched` fala
// de uma arquitetura que a ferramenta não está verificando.
//
// O ponto cego que este módulo existe para fechar está escrito no plano: uma
// pasta nova que ninguém classificou não viola nenhuma regra de dependência,
// porque não é nada. `filesUnclassified` é o guarda do próprio classificador e
// tem de ser 0 — e há um teste que acrescenta um arquivo numa pasta não mapeada
// e exige que ele fique vermelho.

export type Architecture = 'clean' | 'ddd'

export const ARCHITECTURE_ROOTS = {
  clean: '01-clean',
  ddd: '02-ddd',
} as const satisfies Record<Architecture, string>

/**
 * As camadas de cada arquitetura, na ordem de fora para dentro.
 *
 * Contagem de camadas entre arquiteturas é comparável COMO CONTAGEM e não como
 * semântica: a camada `entities` do Clean e a camada `domain` do DDD não são o
 * mesmo objeto, e nada neste arquivo afirma que sejam.
 */
export const LAYERS = {
  clean: ['entities', 'usecases', 'adapters', 'infrastructure'],
  ddd: ['domain', 'application', 'service', 'infrastructure'],
} as const satisfies Record<Architecture, readonly string[]>

export interface Classification {
  readonly architecture: Architecture
  readonly layer: string
}

const ARCHITECTURE_ENTRIES = Object.entries(ARCHITECTURE_ROOTS) as ReadonlyArray<
  [Architecture, string]
>

/**
 * Classifica um caminho relativo à raiz do repositório.
 *
 * Devolve `null` para qualquer coisa fora de `01-clean/` e `02-ddd/` — o
 * `conformance/`, o `medicao/` e os arquivos de raiz não são camadas de
 * arquitetura nenhuma, e tratá-los como "não classificados" transformaria o
 * guarda `filesUnclassified` num alarme permanente, que é como um guarda morre.
 *
 * Devolve `null` TAMBÉM para um arquivo dentro de uma arquitetura que não caia
 * em nenhuma camada: esse é o caso que o guarda existe para pegar, e quem
 * distingue os dois `null` é `classifyAll`, que só olha o que está sob as duas
 * raízes.
 */
export function classify(path: string): Classification | null {
  const normalized = path.replaceAll('\\', '/')
  for (const [architecture, root] of ARCHITECTURE_ENTRIES) {
    if (!normalized.startsWith(`${root}/`)) continue

    // `main.ts` na raiz da arquitetura é a composição — o lugar onde o
    // framework amarra tudo. Ele é infraestrutura por função, e deixá-lo sem
    // camada faria o guarda acusar um arquivo que a própria estrutura do plano
    // manda existir ali.
    if (normalized === `${root}/main.ts`) {
      return { architecture, layer: 'infrastructure' }
    }

    const segment = normalized.slice(root.length + 1).split('/')[0]
    if (segment === undefined) return null
    const layers: readonly string[] = LAYERS[architecture]
    if (!layers.includes(segment)) return null
    return { architecture, layer: segment }
  }
  return null
}

/** Um caminho está sob uma das duas arquiteturas? */
export function isInsideAnArchitecture(path: string): boolean {
  const normalized = path.replaceAll('\\', '/')
  return ARCHITECTURE_ENTRIES.some(([, root]) => normalized.startsWith(`${root}/`))
}

export interface LayerReport {
  /** Camadas tocadas, como `clean/entities`, ordenadas. */
  readonly layersTouched: readonly string[]
  /** Quantas camadas distintas foram tocadas. */
  readonly layersTouchedCount: number
  /** Arquivos sob uma arquitetura que não casam com nenhuma camada. DEVE ser 0. */
  readonly filesUnclassified: number
  /** Os caminhos desses arquivos, ordenados, para a mensagem de erro ser útil. */
  readonly unclassifiedFiles: readonly string[]
}

export function classifyAll(paths: readonly string[]): LayerReport {
  const layersTouched = new Set<string>()
  const unclassifiedFiles: string[] = []

  for (const path of paths) {
    if (!isInsideAnArchitecture(path)) continue
    const classification = classify(path)
    if (classification === null) {
      unclassifiedFiles.push(path.replaceAll('\\', '/'))
      continue
    }
    layersTouched.add(`${classification.architecture}/${classification.layer}`)
  }

  const sortedLayers = [...layersTouched].sort((left, right) => left.localeCompare(right))
  const sortedUnclassified = [...unclassifiedFiles].sort((left, right) => left.localeCompare(right))

  return {
    layersTouched: sortedLayers,
    layersTouchedCount: sortedLayers.length,
    filesUnclassified: sortedUnclassified.length,
    unclassifiedFiles: sortedUnclassified,
  }
}

/**
 * O guarda. Não é `expect` de teste: é usado pelo próprio medidor, para que uma
 * pasta nova dentro de `01-clean/` ou `02-ddd/` pare a medição em vez de sair
 * silenciosamente da conta de camadas.
 */
export function assertEverythingClassified(report: LayerReport): void {
  if (report.filesUnclassified === 0) return
  throw new Error(
    `${report.filesUnclassified} file(s) inside an architecture match no layer glob: ` +
      `${report.unclassifiedFiles.join(', ')}. ` +
      'Either move them into a layer or declare a new layer in medicao/metrics/layers.ts ' +
      'and in .dependency-cruiser.js — a folder that is not a layer violates no dependency rule.',
  )
}
