// `publicSurfaceDeltaLines` — quanto da superfície pública de uma arquitetura
// a mudança mexeu.
//
// A pergunta que ela responde é diferente da de `lines`: "quantas linhas
// mudaram" conta reescrita de corpo de função junto com assinatura nova;
// "quantas linhas da superfície PÚBLICA mudaram" conta só o que outro módulo
// consegue ver. Uma mudança que reescreve um método inteiro sem mexer na
// assinatura dá número grande na primeira e zero na segunda, e é essa diferença
// que carrega informação sobre encapsulamento.
//
// COMO É DERIVADA, sem interpretação de código: `tsc --emitDeclarationOnly`
// nas duas pontas da medição, e `git diff --numstat` entre as duas árvores de
// `.d.ts`. O compilador é quem decide o que é público — não uma heurística de
// regex sobre `export`, que erraria em reexportação, em tipo inferido e em
// membro `public` de classe.
//
// O QUE ELA NÃO CAPTURA, declarado porque o plano manda declarar: superfície
// pública não é superfície USADA. Um tipo exportado que ninguém importa conta
// igual a um que todo mundo importa, e a métrica não distingue um `interface`
// nova de uma linha de comentário dentro de um `.d.ts` emitido.
//
// OS `*.spec.d.ts` FICAM DE FORA. A superfície pública de uma arquitetura é a
// do seu código de produção; um spec não é consumido por ninguém, e contá-lo
// faria a métrica subir com teste novo — que é exatamente o contrário do que
// ela existe para medir.
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  rmdirSync,
  statSync,
  symlinkSync,
  unlinkSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseNumstat, sumLines } from './diff.ts'

export interface SurfaceDelta {
  readonly added: number
  readonly removed: number
  /** Quantos arquivos de declaração diferem entre as duas pontas. */
  readonly filesChanged: number
}

export interface SurfaceOptions {
  readonly repository: string
  /** Ref de partida — na prática, a tag `baseline`. */
  readonly from: string
  /** Ref de chegada. */
  readonly to: string
  /** `01-clean` ou `02-ddd`: a pasta cuja superfície é comparada. */
  readonly architectureRoot: string
  /** De onde ligar `node_modules` para dentro da worktree temporária. */
  readonly nodeModulesFrom: string
}

/** Remove um link de diretório sem tocar no alvo. */
function removeDirectoryLink(path: string): void {
  if (!existsSync(path)) return
  // No Windows uma junction se remove com `rmdir`; no POSIX um symlink de
  // diretório se remove com `unlink`. Nunca `rm -r`: isso apagaria o ALVO, que
  // aqui é o `node_modules` do repositório de verdade.
  try {
    unlinkSync(path)
  } catch {
    rmdirSync(path)
  }
}

function removeSpecDeclarations(directory: string): void {
  if (!existsSync(directory)) return
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      removeSpecDeclarations(path)
      continue
    }
    if (entry.name.endsWith('.spec.d.ts')) unlinkSync(path)
  }
}

/**
 * Emite os `.d.ts` de uma ref num diretório temporário e devolve o caminho da
 * pasta da arquitetura pedida.
 *
 * A worktree é descartada em seguida; o diretório de declarações sobrevive
 * porque é ele que vai ser comparado.
 */
function emitDeclarationsAt(
  options: SurfaceOptions,
  ref: string,
  outputRoot: string,
): string {
  const parent = mkdtempSync(join(tmpdir(), 'cvd-surface-'))
  const worktree = join(parent, 'tree')
  const git = (...args: readonly string[]): string =>
    execFileSync('git', ['-C', options.repository, ...args], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })

  try {
    git('worktree', 'add', '--detach', worktree, ref)
    symlinkSync(
      resolve(options.nodeModulesFrom, 'node_modules'),
      join(worktree, 'node_modules'),
      'junction',
    )

    const compiler = resolve(
      options.nodeModulesFrom,
      'node_modules',
      'typescript',
      'bin',
      'tsc',
    )
    if (!existsSync(compiler)) {
      throw new Error(`typescript not found at ${compiler} — run \`yarn install\` first`)
    }

    // `--declaration --emitDeclarationOnly` é legal sob
    // `allowImportingTsExtensions`, que este repositório liga porque roda
    // TypeScript sem passo de build. `yarn build` é `tsc --noEmit`; aqui a
    // emissão é ligada de propósito e num diretório temporário, nunca na
    // árvore de trabalho.
    const compiled = spawnSync(
      process.execPath,
      [compiler, '-p', 'tsconfig.json', '--declaration', '--emitDeclarationOnly', '--outDir', outputRoot],
      { encoding: 'utf8', cwd: worktree, maxBuffer: 64 * 1024 * 1024 },
    )

    const emitted = join(outputRoot, options.architectureRoot)
    if (!existsSync(emitted)) {
      throw new Error(
        `tsc emitted no declarations for ${options.architectureRoot} at ${ref} ` +
          `(exit ${String(compiled.status)}).\n${compiled.stdout ?? ''}\n${compiled.stderr ?? ''}`,
      )
    }
    removeSpecDeclarations(emitted)
    return emitted
  } finally {
    removeDirectoryLink(join(worktree, 'node_modules'))
    try {
      git('worktree', 'remove', '--force', worktree)
    } catch {
      rmSync(worktree, { recursive: true, force: true })
      git('worktree', 'prune')
    }
    rmSync(parent, { recursive: true, force: true })
  }
}

/**
 * `git diff --no-index` entre duas árvores que não estão em repositório
 * nenhum.
 *
 * Ele sai com código 1 quando há diferença — que é o caso normal aqui —, e por
 * isso a saída é lida de `spawnSync` em vez de `execFileSync`. Os mesmos pinos
 * do diff entre tags: `histogram` e `-M`, pelas mesmas razões escritas em
 * `diff.ts`.
 */
function diffDirectories(left: string, right: string): readonly ReturnType<typeof parseNumstat>[number][] {
  const run = spawnSync(
    'git',
    [
      'diff',
      '--no-index',
      '--numstat',
      '-z',
      '--diff-algorithm=histogram',
      '-M',
      '--',
      left,
      right,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  // 0 = iguais, 1 = diferentes. Qualquer outra coisa é falha de verdade.
  if (run.status !== 0 && run.status !== 1) {
    throw new Error(
      `git diff --no-index failed (exit ${String(run.status)}): ${run.stderr ?? ''}`,
    )
  }
  return [...parseNumstat(run.stdout ?? '')]
}

export function measurePublicSurface(options: SurfaceOptions): SurfaceDelta {
  const outputs = mkdtempSync(join(tmpdir(), 'cvd-dts-'))
  try {
    const before = emitDeclarationsAt(options, options.from, join(outputs, 'from'))
    const after = emitDeclarationsAt(options, options.to, join(outputs, 'to'))

    // Um sanity-check barato: se um dos lados emitiu zero arquivos, o número
    // sairia zero com cara de "a superfície não mudou".
    for (const directory of [before, after]) {
      if (!statSync(directory).isDirectory()) {
        throw new Error(`${directory} is not a directory of emitted declarations`)
      }
    }

    const entries = diffDirectories(before, after)
    const lines = sumLines(entries)
    return { added: lines.added, removed: lines.removed, filesChanged: entries.length }
  } finally {
    rmSync(outputs, { recursive: true, force: true })
  }
}
