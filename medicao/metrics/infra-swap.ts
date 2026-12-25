// A TROCA DE INFRAESTRUTURA, contada.
//
// A ressalva vem ANTES dos números, e ela estava escrita no plano antes de
// qualquer um deles existir:
//
//   `outsideInfraFilesChanged = 0` nos dois lados é ESPERADO e NÃO É
//   DESCOBERTA. Ele só confirma que as duas arquiteturas foram construídas com
//   porta de repositório, porque as duas mandam isso. Os números que carregam
//   informação são `infraFilesAdded` e `mappingLines`, onde se espera que o
//   DDD pague mais: reconstituir um agregado com objetos de valor e
//   invariantes é mais caro que hidratar uma entidade anêmica.
//
//   Se o número disser o contrário, publica-se o contrário.
//
// POR QUE `outsideInfraFiles` SAI COM OS CAMINHOS E NÃO SÓ COM A CONTAGEM: uma
// contagem maior que zero sem os nomes é uma acusação sem objeto. Com os
// nomes, o leitor decide sozinho se aquilo é a arquitetura falando ou o autor
// se atrapalhando — e, neste caso, um dos arquivos é o módulo de composição,
// que mora em camadas DIFERENTES nas duas arquiteturas por decisão de cada
// uma. Daí `compositionRootLayer` ser publicado ao lado.
//
// O QUE ESTA MÉTRICA NÃO SEPARA, repetido do plano: mapeamento essencial de
// verbosidade do autor. Duas implementações do mesmo mapeamento com estilos de
// quebra de linha diferentes produzem números diferentes. É por isso que
// `mappingLines` exclui linha em branco e linha de comentário — este
// repositório comenta muito, e contar comentário faria a métrica falar da
// prosa — e é por isso que `mappingLinesIncludingComments` sai ao lado, para
// que ninguém precise confiar no filtro.
import { execFileSync } from 'node:child_process'
import { diffNumstat, countFilesTouched, resolveRef, sumLines } from './diff.ts'
import { LAYERS, classify, type Architecture } from './layers.ts'

/** O ponto de medição de um lado, lido de `medicao/pontos.json`. */
export interface InfraSwapArchitecturePoint {
  readonly to: string
  readonly pathspec: readonly string[]
  /** A camada que, NESTA arquitetura, é a infraestrutura. */
  readonly infrastructureLayer: string
  /** Onde esta arquitetura põe a composição, e em que camada isso cai. */
  readonly compositionRootFile: string
  readonly compositionRootLayer: string
  /** Os arquivos que traduzem linha ↔ modelo. É daqui que sai `mappingLines`. */
  readonly mappingFiles: readonly string[]
  /** O SQL versionado. */
  readonly schemaFiles: readonly string[]
}

export interface InfraSwapPoint {
  /** A ressalva, copiada do ponto de medição para dentro do artefato. */
  readonly whatThisIs: readonly string[]
  readonly from: string
  readonly implementationOrder: readonly Architecture[]
  readonly architectures: Readonly<Record<string, InfraSwapArchitecturePoint>>
}

/** Um arquivo tocado, com o estado dele no diff e a camada a que pertence. */
export interface TouchedFile {
  readonly path: string
  /** `added`, `modified`, `renamed` ou `deleted`. */
  readonly status: string
  readonly layer: string
  readonly added: number
  readonly removed: number
  readonly test: boolean
}

const STATUS_NAMES: Readonly<Record<string, string>> = {
  A: 'added',
  M: 'modified',
  D: 'deleted',
  R: 'renamed',
  C: 'copied',
  T: 'typechange',
}

/**
 * O estado de cada arquivo entre duas refs.
 *
 * `--numstat` não distingue arquivo NOVO de arquivo editado — os dois saem
 * como um par de números —, e `infraFilesAdded` é exatamente sobre essa
 * distinção. `--name-status` responde isso, com os mesmos pinos de algoritmo e
 * de renomeação, e com `-z` pelo mesmo motivo: a forma legível escreve
 * renomeação com chaves de prefixo comum e põe caminho com espaço entre aspas.
 */
export function diffNameStatus(
  repository: string,
  from: string,
  to: string,
  pathspec: readonly string[],
): ReadonlyMap<string, string> {
  const raw = execFileSync(
    'git',
    [
      '-C',
      repository,
      'diff',
      '--name-status',
      '-z',
      '--diff-algorithm=histogram',
      '-M',
      from,
      to,
      ...(pathspec.length === 0 ? [] : ['--', ...pathspec]),
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )

  const tokens = raw.split('\0').filter((token) => token !== '')
  const status = new Map<string, string>()
  for (let index = 0; index < tokens.length; index += 1) {
    const letter = tokens[index]
    if (letter === undefined) continue
    // `R100`, `C85`: a letra vem com o percentual de similaridade colado.
    const code = letter.charAt(0)
    const name = STATUS_NAMES[code]
    if (name === undefined) throw new Error(`unknown diff status: ${JSON.stringify(letter)}`)
    if (code === 'R' || code === 'C') {
      // Renomeação traz DOIS caminhos: o de antes e o de depois. O que conta
      // é o de depois, que é o que existe na ponta medida.
      const destination = tokens[index + 2]
      if (destination === undefined) throw new Error('truncated rename record in name-status')
      status.set(destination, name)
      index += 2
      continue
    }
    const path = tokens[index + 1]
    if (path === undefined) throw new Error('truncated record in name-status')
    status.set(path, name)
    index += 1
  }
  return status
}

/**
 * Uma linha CONTA para `mappingLines`?
 *
 * Linha em branco não conta, e comentário não conta. O filtro é deliberado e
 * tem custo declarado: ele é sintático, então uma string que comece com `//`
 * seria descartada por engano. Não há nenhuma nos arquivos medidos — foi
 * conferido —, e `mappingLinesIncludingComments` é publicado ao lado
 * justamente para que o leitor possa medir o tamanho do filtro em vez de
 * confiar nele.
 */
export function isEffectiveLine(line: string): boolean {
  const trimmed = line.trim()
  if (trimmed.length === 0) return false
  if (trimmed.startsWith('//')) return false
  if (trimmed.startsWith('/*') || trimmed.startsWith('*/')) return false
  if (trimmed.startsWith('*')) return false
  // `--` é comentário de SQL; `-- [` não existe em SQL e não aparece aqui.
  if (trimmed.startsWith('--')) return false
  return true
}

export interface AddedLineCounts {
  readonly effective: number
  readonly includingComments: number
}

/**
 * Conta as linhas ACRESCENTADAS em um conjunto de arquivos, entre duas refs.
 *
 * `--unified=0` porque contexto não é linha acrescentada, e o `+++` do
 * cabeçalho é descartado explicitamente — ele começa com `+` e não é conteúdo.
 */
export function countAddedLines(
  repository: string,
  from: string,
  to: string,
  files: readonly string[],
): AddedLineCounts {
  if (files.length === 0) return { effective: 0, includingComments: 0 }
  const raw = execFileSync(
    'git',
    [
      '-C',
      repository,
      'diff',
      '--unified=0',
      '--diff-algorithm=histogram',
      '-M',
      from,
      to,
      '--',
      ...files,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )

  let effective = 0
  let includingComments = 0
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('+') || line.startsWith('+++')) continue
    const content = line.slice(1)
    includingComments += 1
    if (isEffectiveLine(content)) effective += 1
  }
  return { effective, includingComments }
}

export interface InfraSwapSide {
  readonly to: { readonly ref: string; readonly commit: string }
  readonly pathspec: readonly string[]
  readonly filesTouched: { readonly production: number; readonly test: number }
  readonly lines: Readonly<Record<string, number>>
  readonly infrastructureLayer: string
  readonly compositionRootFile: string
  readonly compositionRootLayer: string
  readonly infraFilesAdded: { readonly production: number; readonly test: number }
  readonly infraFilesChanged: { readonly production: number; readonly test: number }
  readonly outsideInfraFilesChanged: number
  readonly outsideInfraFiles: readonly { readonly path: string; readonly layer: string }[]
  /**
   * Os mesmos caminhos, como lista de strings.
   *
   * Ele existe porque o guarda de prosa não ancora objeto — ancorar um objeto
   * inteiro faria o guarda comparar formatação em vez de conteúdo —, e os
   * nomes desses arquivos PRECISAM aparecer no `medicao/README.md` sob âncora:
   * é neles que está a única diferença relevante entre os dois lados nesta
   * medição.
   */
  readonly outsideInfraFilePaths: readonly string[]
  readonly mappingFiles: readonly string[]
  readonly mappingLines: number
  readonly mappingLinesIncludingComments: number
  readonly schemaFiles: readonly string[]
  readonly schemaLines: number
}

/** Classifica os arquivos tocados de um lado, com camada e estado. */
export function touchedFilesOf(
  repository: string,
  from: string,
  architecture: Architecture,
  point: InfraSwapArchitecturePoint,
): readonly TouchedFile[] {
  const entries = diffNumstat({ repository, from, to: point.to, pathspec: point.pathspec })
  const status = diffNameStatus(repository, from, point.to, point.pathspec)

  return entries
    .map((entry) => {
      const classification = classify(entry.path)
      if (classification === null) {
        throw new Error(
          `${entry.path} changed by the infrastructure swap and matches no layer glob. ` +
            'A folder that is no layer violates no dependency rule, which is why this stops the measurement.',
        )
      }
      if (classification.architecture !== architecture) {
        throw new Error(
          `${entry.path} is under ${classification.architecture} but was measured as part of ${architecture}. ` +
            'The pathspec in medicao/pontos.json is wrong.',
        )
      }
      return {
        path: entry.path,
        status: status.get(entry.path) ?? 'modified',
        layer: classification.layer,
        added: entry.added,
        removed: entry.removed,
        test: entry.path.endsWith('.spec.ts'),
      }
    })
    .sort((left, right) => left.path.localeCompare(right.path))
}

/**
 * As DUAS declarações de `medicao/pontos.json` que não são derivadas de nada,
 * conferidas contra o classificador de camadas.
 *
 * Sem este guarda, `infrastructureLayer` e `compositionRootLayer` seriam
 * afirmações do autor publicadas como medição. Um `infrastructureLayer`
 * escrito errado — `infra` em vez de `infrastructure` — faria TODOS os
 * arquivos caírem em "fora da infraestrutura" e produziria um número alto,
 * plausível e completamente falso; um `compositionRootLayer` escrito errado
 * publicaria a explicação errada ao lado do número certo. Os dois têm falha
 * construída em `infra-swap.spec.ts`.
 */
export function assertPointAgreesWithTheClassifier(
  architecture: Architecture,
  point: InfraSwapArchitecturePoint,
): void {
  const layers: readonly string[] = LAYERS[architecture]
  if (!layers.includes(point.infrastructureLayer)) {
    throw new Error(
      `infrastructureLayer "${point.infrastructureLayer}" is not a declared layer of ${architecture} ` +
        `(${layers.join(', ')}). Every file would land outside it and the number would be high and false.`,
    )
  }

  const classification = classify(point.compositionRootFile)
  if (classification === null) {
    throw new Error(
      `compositionRootFile "${point.compositionRootFile}" matches no layer glob. ` +
        'A composition root that is in no layer explains nothing.',
    )
  }
  if (classification.architecture !== architecture) {
    throw new Error(
      `compositionRootFile "${point.compositionRootFile}" is under ${classification.architecture}, ` +
        `not under ${architecture}.`,
    )
  }
  if (classification.layer !== point.compositionRootLayer) {
    throw new Error(
      `compositionRootLayer says "${point.compositionRootLayer}" and the layer classifier says ` +
        `"${classification.layer}" for ${point.compositionRootFile}. The published explanation would ` +
        'contradict the published number.',
    )
  }
}

export function measureInfraSwapSide(
  repository: string,
  from: string,
  architecture: Architecture,
  point: InfraSwapArchitecturePoint,
): InfraSwapSide {
  assertPointAgreesWithTheClassifier(architecture, point)
  const touched = touchedFilesOf(repository, from, architecture, point)
  const entries = diffNumstat({ repository, from, to: point.to, pathspec: point.pathspec })
  const ignoringWhitespace = diffNumstat({
    repository,
    from,
    to: point.to,
    pathspec: point.pathspec,
    ignoreWhitespace: true,
  })
  const plain = sumLines(entries)
  const trimmed = sumLines(ignoringWhitespace)

  const inside = touched.filter((file) => file.layer === point.infrastructureLayer)
  const outside = touched.filter((file) => file.layer !== point.infrastructureLayer)
  const added = inside.filter((file) => file.status === 'added')

  const mapping = countAddedLines(repository, from, point.to, point.mappingFiles)
  const schema = countAddedLines(repository, from, point.to, point.schemaFiles)

  return {
    to: { ref: point.to, commit: resolveRef(repository, point.to) },
    pathspec: point.pathspec,
    filesTouched: countFilesTouched(entries),
    lines: {
      added: plain.added,
      removed: plain.removed,
      addedIgnoringWhitespace: trimmed.added,
      removedIgnoringWhitespace: trimmed.removed,
    },
    infrastructureLayer: point.infrastructureLayer,
    compositionRootFile: point.compositionRootFile,
    compositionRootLayer: point.compositionRootLayer,
    infraFilesAdded: {
      production: added.filter((file) => !file.test).length,
      test: added.filter((file) => file.test).length,
    },
    infraFilesChanged: {
      production: inside.filter((file) => !file.test).length,
      test: inside.filter((file) => file.test).length,
    },
    outsideInfraFilesChanged: outside.length,
    outsideInfraFiles: outside.map((file) => ({ path: file.path, layer: file.layer })),
    outsideInfraFilePaths: outside.map((file) => file.path),
    mappingFiles: point.mappingFiles,
    mappingLines: mapping.effective,
    mappingLinesIncludingComments: mapping.includingComments,
    schemaFiles: point.schemaFiles,
    schemaLines: schema.effective,
  }
}
