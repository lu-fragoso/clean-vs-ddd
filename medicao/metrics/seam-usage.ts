// `seamsUsedOnlyByTheDrawnChange` — O BACKSTOP ANTI-ACOMODAÇÃO da Task 6.
//
// A AMEAÇA QUE O LACRE NÃO REMOVE, dita por extenso porque é a razão deste
// arquivo existir: o commit-antes prova que o texto das três candidatas é
// anterior à implementação, e prova que o autor não podia saber qual seria
// sorteada. Ele NÃO prova que o autor não acomodou as três de antemão —
// deixando, nas duas arquiteturas, pontos de extensão prontos para receber
// qualquer uma delas. Acomodar três é caro e visível; não é impossível.
//
// O INDÍCIO CONTADO. Uma costura do baseline que a candidata sorteada usa E
// QUE MAIS NADA NO BASELINE USA é uma costura que existia sem consumidor —
// isto é, um ponto de extensão que o repositório carregava sem precisar. Maior
// que zero vai publicado com o nome do arquivo. Zero é AUSÊNCIA DE EVIDÊNCIA
// de costura e não evidência de ausência: nada aqui prova nem desmente
// intenção, e o texto que publica o número diz isso.
//
// AS DUAS NÃO SORTEADAS ENTRAM COMO LINHA DE BASE, e sem elas o número da
// sorteada não teria com o que ser comparado. A diferença entre as três está
// declarada no próprio bloco publicado: a lista da sorteada é DERIVADA DO
// DIFF, e a das outras duas é DECLARADA PELO AUTOR a partir do texto revelado,
// porque elas não têm diff. Misturar as três sem dizer isso seria publicar uma
// comparação entre coisas medidas de formas diferentes.
//
// O CONTRAPESO QUE VALE MAIS QUE O NÚMERO: `newSeamsRequired`, as costuras que
// a candidata precisa CRIAR porque o baseline não as tem. O medidor confere,
// contra a árvore da tag `baseline`, que cada uma delas de fato NÃO existe
// lá — uma candidata que precisa abrir uma porta nova é uma candidata que não
// encontrou porta pronta.
import { execFileSync } from 'node:child_process'
import { ARCHITECTURE_ROOTS, classify, type Architecture } from './layers.ts'

const SEAM_DECLARATION = /^export\s+(?:declare\s+)?(?:abstract\s+class|interface)\s+([A-Za-z_$][\w$]*)/gm

export interface SeamDeclaration {
  readonly name: string
  readonly file: string
  readonly layer: string
}

function git(repositoryRoot: string, args: readonly string[]): string {
  return execFileSync('git', ['-C', repositoryRoot, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

/**
 * Os arquivos de produção de uma arquitetura NA ÁRVORE DE UMA TAG.
 *
 * `git ls-tree` e não `git ls-files`: a comparação tem de ser contra o
 * baseline, e `ls-files` olha a árvore de trabalho — que hoje já tem as portas
 * que as duas mudanças acrescentaram. Medir a costura da sorteada contra o
 * inventário de hoje responderia "a porta que a mudança criou existe", que é
 * uma tautologia com cara de achado.
 */
function productionFilesAt(repositoryRoot: string, ref: string, root: string): readonly string[] {
  return git(repositoryRoot, ['ls-tree', '-r', '--name-only', ref, '--', root])
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('.ts') && !line.endsWith('.spec.ts'))
    .sort((left, right) => left.localeCompare(right))
}

function fileAt(repositoryRoot: string, ref: string, path: string): string {
  return git(repositoryRoot, ['show', `${ref}:${path}`])
}

/** Toda costura declarada por uma arquitetura na árvore de uma tag. */
export function listSeamsAt(
  repositoryRoot: string,
  ref: string,
  architecture: Architecture,
): readonly SeamDeclaration[] {
  const seams: SeamDeclaration[] = []
  for (const file of productionFilesAt(repositoryRoot, ref, ARCHITECTURE_ROOTS[architecture])) {
    const source = fileAt(repositoryRoot, ref, file)
    for (const match of source.matchAll(SEAM_DECLARATION)) {
      const name = match[1]
      if (name === undefined) continue
      const classification = classify(file)
      seams.push({ name, file, layer: classification === null ? 'unclassified' : classification.layer })
    }
  }
  return seams
}

/**
 * Quem consome uma costura na árvore de uma tag.
 *
 * O CRITÉRIO, e ele é estreito de propósito: um arquivo é consumidor quando
 * IMPORTA O MÓDULO que declara a costura E menciona o nome dela como palavra.
 * Só a menção do nome contaria um comentário que fala da interface, o que
 * inflaria o número de consumidores — e inflar consumidores é o lado perigoso
 * do erro, porque esconderia justamente a costura sem consumidor que esta
 * métrica existe para encontrar.
 */
export interface SeamConsumers {
  /** Importam o módulo E escrevem o nome da costura. */
  readonly byName: readonly string[]
  /**
   * Importam o módulo, escrevendo ou não o nome.
   *
   * ELE EXISTE PARA DESARMAR UMA LEITURA ERRADA do número de cima, e a leitura
   * errada é fácil: numa interface de SACO DE ATRIBUTOS — `PatientAttributes`,
   * `PrescribingContextAttributes` — o único arquivo que escreve o nome é a
   * fábrica declarada ao lado dela, porque todo o resto passa um objeto
   * literal e a tipagem estrutural aceita sem nomear o tipo. Zero em `byName`
   * ali não quer dizer "ponto de extensão sem consumidor"; quer dizer "ninguém
   * precisou escrever o nome". Os dois números publicados lado a lado é o que
   * permite distinguir os dois casos.
   */
  readonly byModule: readonly string[]
}

export function consumersOf(
  repositoryRoot: string,
  ref: string,
  seam: SeamDeclaration,
  files: readonly string[],
): SeamConsumers {
  const moduleName = seam.file.split('/').slice(-1)[0] ?? seam.file
  const asWord = new RegExp(`\\b${seam.name}\\b`)
  const byName: string[] = []
  const byModule: string[] = []
  for (const file of files) {
    if (file === seam.file) continue
    const source = fileAt(repositoryRoot, ref, file)
    if (!source.includes(`/${moduleName}'`) && !source.includes(`'./${moduleName}'`)) continue
    byModule.push(file)
    if (asWord.test(source)) byName.push(file)
  }
  const sorted = (list: string[]): readonly string[] =>
    list.sort((left, right) => left.localeCompare(right))
  return { byName: sorted(byName), byModule: sorted(byModule) }
}

export interface SeamUse {
  readonly name: string
  readonly declaredIn: string
  readonly layer: string
  /** Arquivos do baseline que importam o módulo E escrevem o nome. */
  readonly otherConsumersInBaseline: number
  readonly otherConsumerFiles: readonly string[]
  /** Arquivos do baseline que importam o módulo, nomeando a costura ou não. */
  readonly otherFilesImportingTheModule: number
  /** A costura que mais ninguém no baseline nomeava. É o indício. */
  readonly usedOnlyByThisChange: boolean
}

export interface CandidateSeamReport {
  readonly derivedFrom: 'diff' | 'declaration'
  readonly seamsUsed: readonly SeamUse[]
  readonly seamsUsedCount: number
  readonly seamsUsedOnlyByThisChange: number
  readonly seamsUsedOnlyByThisChangeFiles: readonly string[]
  readonly newSeamsRequired: readonly string[]
  readonly newSeamsRequiredCount: number
}

/**
 * O relatório de uma candidata num lado, contra o inventário do baseline.
 *
 * `usedNames` é a lista de costuras que a candidata usa — derivada do diff
 * quando ela é a sorteada, declarada pelo autor quando não é. `newNames` é a
 * lista de costuras que ela precisa CRIAR.
 *
 * Os dois guardas, e sem eles este relatório seria decorativo:
 *   - um nome em `usedNames` que não existe no baseline PARA a medição. Uma
 *     lista desatualizada publicaria zero costuras sem consumidor por não ter
 *     encontrado costura nenhuma;
 *   - um nome em `newNames` que JÁ EXISTE no baseline também para. "Precisa
 *     criar" e "já estava lá" são exatamente as duas coisas que esta métrica
 *     não pode confundir.
 */
export function reportCandidateSeams(options: {
  readonly repositoryRoot: string
  readonly baselineRef: string
  readonly architecture: Architecture
  readonly derivedFrom: 'diff' | 'declaration'
  readonly usedNames: readonly string[]
  readonly newNames: readonly string[]
}): CandidateSeamReport {
  const { repositoryRoot, baselineRef, architecture } = options
  const files = productionFilesAt(repositoryRoot, baselineRef, ARCHITECTURE_ROOTS[architecture])
  const seams = listSeamsAt(repositoryRoot, baselineRef, architecture)
  const byName = new Map(seams.map((seam) => [seam.name, seam]))

  const seamsUsed: SeamUse[] = []
  for (const name of [...options.usedNames].sort((left, right) => left.localeCompare(right))) {
    const seam = byName.get(name)
    if (seam === undefined) {
      throw new Error(
        `${name} is listed as a baseline seam of ${architecture} and the tree at ${baselineRef} ` +
          'declares no such interface. A stale list would publish "no seam without a consumer" ' +
          'by having found no seam at all.',
      )
    }
    const consumers = consumersOf(repositoryRoot, baselineRef, seam, files)
    seamsUsed.push({
      name: seam.name,
      declaredIn: seam.file,
      layer: seam.layer,
      otherConsumersInBaseline: consumers.byName.length,
      otherConsumerFiles: consumers.byName,
      otherFilesImportingTheModule: consumers.byModule.length,
      usedOnlyByThisChange: consumers.byName.length === 0,
    })
  }

  for (const name of options.newNames) {
    const existing = byName.get(name)
    if (existing !== undefined) {
      throw new Error(
        `${name} is listed as a seam ${architecture} would have to CREATE, and ${baselineRef} ` +
          `already declares it in ${existing.file}. "Had to open a new port" and "the port was ` +
          'already there" are the two things this metric must never confuse.',
      )
    }
  }

  const only = seamsUsed.filter((seam) => seam.usedOnlyByThisChange)
  return {
    derivedFrom: options.derivedFrom,
    seamsUsed,
    seamsUsedCount: seamsUsed.length,
    seamsUsedOnlyByThisChange: only.length,
    seamsUsedOnlyByThisChangeFiles: only.map((seam) => seam.declaredIn),
    newSeamsRequired: [...options.newNames].sort((left, right) => left.localeCompare(right)),
    newSeamsRequiredCount: options.newNames.length,
  }
}

/**
 * O CORPO de uma costura, do `export` até a chave que o fecha.
 *
 * Ele existe para que "a mudança usou esta costura" seja uma comparação entre
 * duas versões da MESMA declaração, e não entre dois arquivos. Um arquivo que
 * declara sete interfaces — `seed-data.ts` declara — faria qualquer edição
 * contar como uso das sete, e o número publicado falaria do tamanho do arquivo
 * em vez da mudança.
 */
function seamBody(source: string, name: string): string | null {
  const declaration = new RegExp(
    `^export\\s+(?:declare\\s+)?(?:abstract\\s+class|interface)\\s+${name}\\b`,
    'm',
  )
  const start = source.search(declaration)
  if (start < 0) return null
  const open = source.indexOf('{', start)
  if (open < 0) return null
  let depth = 0
  for (let at = open; at < source.length; at += 1) {
    const character = source[at]
    if (character === '{') depth += 1
    else if (character === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, at + 1)
    }
  }
  return source.slice(start)
}

/**
 * O corpo sem comentário e sem espaço variável.
 *
 * Reescrever o parágrafo acima de um campo não é usar a costura, e sem esta
 * normalização a métrica contaria prosa do autor. É o mesmo motivo pelo qual
 * `infraSwap.mappingLines` exclui comentário.
 */
function withoutProse(body: string): string {
  return body
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * As costuras do baseline que o diff de um lado EFETIVAMENTE mexeu.
 *
 * O CRITÉRIO, mecânico e repetível por quem rodar o mesmo `git diff`: uma
 * costura do baseline é usada pela mudança quando o CORPO dela, sem
 * comentários, é diferente na ponta da mudança. Acrescentar um campo a uma
 * interface, mudar uma assinatura, remover um membro — tudo isso é mexer no
 * ponto de extensão. Reescrever o comentário dela não é.
 *
 * O que ele NÃO pega: um consumidor que passa a usar uma interface sem que a
 * interface mude. É uma subcontagem, e a direção importa — ela torna o número
 * da sorteada MENOR, nunca maior, e portanto não é por ela que um indício de
 * acomodação escaparia.
 */
export function seamsTouchedByDiff(options: {
  readonly repositoryRoot: string
  readonly baselineRef: string
  readonly to: string
  readonly pathspec: readonly string[]
  readonly architecture: Architecture
}): readonly string[] {
  const { repositoryRoot, baselineRef, to, architecture } = options
  const changed = new Set(
    git(repositoryRoot, [
      'diff',
      '--name-only',
      '--diff-algorithm=histogram',
      '-M',
      `${baselineRef}..${to}`,
      '--',
      ...options.pathspec,
    ])
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  )

  const touched = new Set<string>()
  for (const seam of listSeamsAt(repositoryRoot, baselineRef, architecture)) {
    if (!changed.has(seam.file)) continue
    const before = seamBody(fileAt(repositoryRoot, baselineRef, seam.file), seam.name)
    let after: string | null = null
    try {
      after = seamBody(fileAt(repositoryRoot, to, seam.file), seam.name)
    } catch {
      // O arquivo deixou de existir na ponta: a costura foi levada junto, o
      // que é a forma mais forte de mexer nela.
      after = null
    }
    if (before === null) continue
    if (after === null || withoutProse(before) !== withoutProse(after)) touched.add(seam.name)
  }

  return [...touched].sort((left, right) => left.localeCompare(right))
}
