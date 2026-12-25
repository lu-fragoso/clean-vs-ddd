// O GUARDA DE PROSA — a resposta direta a "prosa é onde o `git diff
// --exit-code` não alcança".
//
// O `medicao/results.json` é guardado por diff no CI. O `README.md`, o
// `medicao/README.md` e o ADR não são: um número pode envelhecer no texto sem
// que nada fique vermelho. Isso já custou duas afirmações erradas publicadas no
// repositório irmão, e é por isso que este arquivo existe.
//
// A FORMA. Todo número citado na prosa vem com uma âncora HTML invisível na
// renderização:
//
//     O Clean tocou `19` <!-- medicao:change.open.clean.filesTouched.production --> arquivos.
//
// O guarda varre os três arquivos, extrai os pares `(valor, caminho)`, resolve
// cada caminho dentro do `results.json` e falha se qualquer um divergir.
//
// OS GUARDAS DO PRÓPRIO GUARDA, sem os quais ele é mais uma decoração verde:
//
//   1. Falha se um caminho anotado NÃO EXISTIR no JSON — campo renomeado sem
//      atualizar a prosa.
//   2. Falha se a contagem total de âncoras encontradas for MENOR QUE UM
//      LITERAL FIXADO. Um regex que para de casar por causa de uma mudança de
//      formatação passaria verde com zero âncoras, que é a pior forma de
//      verde que existe.
//   3. Fixture negativa: um markdown com âncora deliberadamente errada, sobre
//      o qual o guarda TEM que falhar.
//
// O QUE ELE NÃO PEGA, e vai dito no `medicao/README.md` com estas palavras:
// afirmação qualitativa sem número. "O Clean absorveu a mudança com mais
// naturalidade" não tem âncora possível e passa intacta. A mitigação é de
// redação e não de ferramenta — o texto evita adjetivo de desempenho e, onde
// ele for inevitável, a frase seguinte traz o número ancorado que o sustenta.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * `<valor>` seguido de `<!-- medicao:caminho.no.json -->`.
 *
 * O valor vem em crase para que ele se destaque na renderização, e o que entra
 * na comparação é o conteúdo dela. Espaço entre os dois é opcional e qualquer
 * quantidade serve, porque o Prettier e o próprio editor quebram linha ali.
 */
const ANCHOR = /`([^`]+)`\s*<!--\s*medicao:([A-Za-z0-9_.[\]-]+)\s*-->/g

export interface ProseAnchor {
  /** O arquivo em que a âncora foi encontrada, relativo à raiz. */
  readonly file: string
  /** O texto que está entre crases, como escrito na prosa. */
  readonly written: string
  /** O caminho dentro de `results.json`. */
  readonly path: string
}

export function extractAnchors(file: string, markdown: string): readonly ProseAnchor[] {
  const anchors: ProseAnchor[] = []
  for (const match of markdown.matchAll(ANCHOR)) {
    const written = match[1]
    const path = match[2]
    if (written === undefined || path === undefined) continue
    anchors.push({ file, written, path })
  }
  return anchors
}

/** Lança quando o caminho não resolve — campo renomeado sem atualizar a prosa. */
export function resolvePath(results: unknown, path: string): unknown {
  let current: unknown = results
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object') {
      throw new Error(
        `medicao:${path} does not resolve in results.json: ` +
          `"${segment}" was asked of something that is not an object.`,
      )
    }
    const record = current as Record<string, unknown>
    if (!Object.hasOwn(record, segment)) {
      throw new Error(
        `medicao:${path} does not resolve in results.json: there is no "${segment}" there. ` +
          'A renamed field with stale prose is exactly what this guard exists to catch.',
      )
    }
    current = record[segment]
  }
  return current
}

/**
 * Como um valor do JSON vira texto comparável com o que está na prosa.
 *
 * Números e booleanos viram a forma literal deles. Lista vira os elementos
 * separados por `, ` — é o que permite ancorar `clean/adapters, clean/entities,
 * …` sem inventar um campo novo. Objeto NÃO tem forma de prosa: ancorar um
 * objeto inteiro seria citar uma estrutura, e aí o que falhasse seria a
 * formatação e não o número.
 */
export function asProse(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => asProse(item)).join(', ')
  if (value === null) return 'null'
  if (typeof value === 'object') {
    throw new Error(
      'an object has no prose form. Anchor a leaf field, or a list of leaves — ' +
        'anchoring a whole object would make the guard compare formatting instead of a number.',
    )
  }
  return String(value)
}

export interface ProseMismatch {
  readonly file: string
  readonly path: string
  readonly written: string
  readonly actual: string
}

/** Os pares que divergem, com o que a prosa diz e o que o artefato diz. */
export function findMismatches(
  anchors: readonly ProseAnchor[],
  results: unknown,
): readonly ProseMismatch[] {
  const mismatches: ProseMismatch[] = []
  for (const anchor of anchors) {
    const actual = asProse(resolvePath(results, anchor.path))
    if (actual !== anchor.written) {
      mismatches.push({
        file: anchor.file,
        path: anchor.path,
        written: anchor.written,
        actual,
      })
    }
  }
  return mismatches
}

/**
 * Os arquivos varridos. Lista LITERAL e não uma glob: um arquivo de prosa novo
 * tem de entrar aqui de propósito, e uma glob que deixasse de casar por causa
 * de um rename passaria verde varrendo nada.
 *
 * `docs/adr-001-clean-ou-ddd.md` entrou na Task 6 e é hoje o arquivo com mais
 * números ancorados dos três. `readProseFiles` ignora um arquivo que não
 * exista, e por isso `prose-guard.spec.ts` tem um pino literal do número de
 * arquivos efetivamente lidos: "ignorado porque não existe" e "ignorado porque
 * sumiu" têm de ser distinguíveis.
 */
export const PROSE_FILES = [
  'README.md',
  'medicao/README.md',
  'docs/adr-001-clean-ou-ddd.md',
] as const

export interface ProseFile {
  readonly file: string
  readonly markdown: string
}

export function readProseFiles(repositoryRoot: string): readonly ProseFile[] {
  const files: ProseFile[] = []
  for (const file of PROSE_FILES) {
    try {
      files.push({ file, markdown: readFileSync(join(repositoryRoot, file), 'utf8') })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
  }
  return files
}

export function readResults(repositoryRoot: string): unknown {
  return JSON.parse(readFileSync(join(repositoryRoot, 'medicao', 'results.json'), 'utf8'))
}
