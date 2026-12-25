// Contagem de arquivos tocados e linhas alteradas entre dois pontos da
// história, por `git diff --numstat`.
//
// Esta é a métrica mais fácil de produzir e a mais fácil de produzir errado.
// Três decisões estão pinadas aqui porque o padrão do git não é estável o
// bastante para sustentar um artefato versionado:
//
// 1. `--diff-algorithm=histogram`. `myers` e `histogram` repartem de formas
//    diferentes o que é linha adicionada e o que é linha removida para o MESMO
//    par de arquivos — `myers` minimiza a distância de edição, `histogram` não
//    promete isso. O padrão do git serve até alguém mudar `diff.algorithm` na
//    config global da máquina, e aí o número publicado muda sem nada no
//    repositório ter mudado. A flag explícita vence a config, e existe um teste
//    em `medicao/medicao.spec.ts` que prova isso contra uma fixture em que os
//    dois algoritmos discordam.
// 2. `-M`, detecção de renomeação. Sem ela, mover um arquivo de pasta conta
//    como um arquivo inteiro apagado e outro inteiro acrescentado, e uma
//    reorganização de pastas vira "a arquitetura X custou 400 linhas".
// 3. `-z`. A forma legível do numstat escreve renomeação como
//    `a/old.ts => b/new.ts`, com chaves de prefixo comum, e caminho com espaço
//    sai entre aspas. O `-z` entrega os caminhos crus, separados por NUL.
import { execFileSync } from 'node:child_process'

/** Uma entrada do `git diff --numstat`. */
export interface DiffEntry {
  /** Caminho do arquivo DEPOIS da mudança. */
  readonly path: string
  /** Caminho de antes, quando houve renomeação; `null` caso contrário. */
  readonly previousPath: string | null
  readonly added: number
  readonly removed: number
}

export interface DiffOptions {
  /** Raiz do repositório git a ser inspecionado. */
  readonly repository: string
  /** Ref de partida (tag, SHA ou branch). */
  readonly from: string
  /** Ref de chegada. */
  readonly to: string
  /** Quando verdadeiro, acrescenta `-w`: o par `addedIgnoringWhitespace`. */
  readonly ignoreWhitespace?: boolean
  /**
   * Caminhos a que o diff fica restrito, depois do `--`.
   *
   * ELE EXISTE POR UMA RAZÃO DE MÉTODO E NÃO DE CONVENIÊNCIA. As duas
   * arquiteturas vivem no mesmo repositório e as tags de ponta de uma mudança
   * são sequenciais: a tag do segundo lado contém também o trabalho do
   * primeiro. Sem restrição de caminho, o lado que fosse implementado por
   * último apareceria com o custo dos dois somado, e o número falaria da
   * ordem de implementação em vez da arquitetura.
   *
   * Aceita a sintaxe mágica do git, inclusive `:(exclude)`, que é como o
   * bloco `shared` conta o que não pertence a lado nenhum.
   */
  readonly pathspec?: readonly string[]
}

/**
 * Monta os argumentos do `git diff`. Exportado separadamente de propósito: o
 * teste que prova que os pinos do item 1 e do item 2 acima estão sendo passados
 * confere ESTA lista, além de conferir o efeito deles sobre uma fixture. Um
 * teste só de comportamento não distingue "a flag foi passada" de "o padrão da
 * máquina por acaso coincide"; um teste só de argumentos não distingue "a flag
 * foi passada" de "a flag foi passada e ignorada".
 */
export function buildNumstatArguments(options: DiffOptions): readonly string[] {
  const pathspec = options.pathspec ?? []
  return [
    'diff',
    '--numstat',
    '-z',
    '--diff-algorithm=histogram',
    '-M',
    ...(options.ignoreWhitespace === true ? ['-w'] : []),
    options.from,
    options.to,
    // O `--` só aparece quando há pathspec. Com ele e sem caminho nenhum, o
    // git diffa a árvore inteira do mesmo jeito — mas um argumento que não
    // muda nada é um argumento que alguém vai supor que faz alguma coisa.
    ...(pathspec.length === 0 ? [] : ['--', ...pathspec]),
  ]
}

/**
 * Lê a saída `-z` do numstat. O formato tem duas formas de registro:
 *
 *   "<add>\t<del>\t<caminho>\0"                      arquivo normal
 *   "<add>\t<del>\t\0<caminho antigo>\0<novo>\0"     renomeação
 *
 * Arquivo binário traz `-` no lugar dos números; aqui isso não deveria
 * acontecer, e se acontecer é melhor falhar alto do que contar zero.
 */
export function parseNumstat(raw: string): readonly DiffEntry[] {
  const tokens = raw.split('\0')
  const entries: DiffEntry[] = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token === undefined || token === '') continue

    const [addedText, removedText, inlinePath] = token.split('\t')
    if (addedText === undefined || removedText === undefined) {
      throw new Error(`unparseable numstat record: ${JSON.stringify(token)}`)
    }
    if (addedText === '-' || removedText === '-') {
      throw new Error(`binary file in diff, which the measurement cannot count: ${token}`)
    }

    const added = Number.parseInt(addedText, 10)
    const removed = Number.parseInt(removedText, 10)
    if (Number.isNaN(added) || Number.isNaN(removed)) {
      throw new Error(`non-numeric numstat record: ${JSON.stringify(token)}`)
    }

    if (inlinePath === undefined || inlinePath === '') {
      // Registro de renomeação: o caminho veio vazio e os dois próximos
      // tokens são o antes e o depois.
      const previousPath = tokens[index + 1]
      const path = tokens[index + 2]
      if (previousPath === undefined || path === undefined) {
        throw new Error(`truncated rename record in numstat: ${JSON.stringify(token)}`)
      }
      entries.push({ path, previousPath, added, removed })
      index += 2
      continue
    }

    entries.push({ path: inlinePath, previousPath: null, added, removed })
  }

  // Globs e saídas de ferramenta não têm ordem garantida; tudo que vira
  // contagem ou artefato versionado é ordenado antes.
  return [...entries].sort((left, right) => left.path.localeCompare(right.path))
}

/**
 * Resolve um nome de ref para o SHA do commit.
 *
 * O medidor GRAVA esse SHA no `results.json` de propósito: mover uma tag
 * depois de medir passa a quebrar o guarda do CI em vez de mudar um número em
 * silêncio. É a mesma razão de o plano proibir rebase depois de criar as tags.
 */
export function resolveRef(repository: string, ref: string): string {
  return execFileSync('git', ['-C', repository, 'rev-parse', `${ref}^{commit}`], {
    encoding: 'utf8',
  }).trim()
}

/** Roda o `git diff --numstat` com os pinos e devolve as entradas ordenadas. */
export function diffNumstat(options: DiffOptions): readonly DiffEntry[] {
  const raw = execFileSync('git', ['-C', options.repository, ...buildNumstatArguments(options)], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return parseNumstat(raw)
}

export interface LineCounts {
  readonly added: number
  readonly removed: number
}

export function sumLines(entries: readonly DiffEntry[]): LineCounts {
  return entries.reduce<LineCounts>(
    (total, entry) => ({ added: total.added + entry.added, removed: total.removed + entry.removed }),
    { added: 0, removed: 0 },
  )
}

/**
 * Um arquivo de teste é `*.spec.ts`. A separação importa porque "custou 11
 * arquivos" significa coisas diferentes conforme sejam 11 de produção ou 6 de
 * produção e 5 de teste.
 */
export function isTestFile(path: string): boolean {
  return path.endsWith('.spec.ts')
}

export interface FilesTouched {
  readonly production: number
  readonly test: number
}

/**
 * Conta arquivos tocados. Uma renomeação conta como UM arquivo tocado, não
 * dois — é o que `-M` entrega e é a leitura honesta: mover um arquivo é uma
 * edição, não uma criação mais uma exclusão.
 */
export function countFilesTouched(entries: readonly DiffEntry[]): FilesTouched {
  let production = 0
  let test = 0
  for (const entry of entries) {
    if (isTestFile(entry.path)) test += 1
    else production += 1
  }
  return { production, test }
}
