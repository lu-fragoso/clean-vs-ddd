// `yarn medir` — o ponto de entrada do medidor.
//
// Ele produz `medicao/results.json`, o artefato versionado deste repositório,
// guardado no CI por `git diff --exit-code`. Duas execuções têm de produzir o
// arquivo byte a byte idêntico: sem relógio, sem aleatoriedade, globs
// ordenados, algoritmo de diff pinado e tags resolvidas para SHA.
//
// ESTADO NA TASK 1: as peças do medidor existem e estão testadas contra
// fixtures (`medicao/metrics/`, `medicao/fixtures/`, `medicao/medicao.spec.ts`)
// — essa foi a ordem escolhida de propósito, medidor antes do que medir. O que
// ainda não existe é o OBJETO da medição: não há `01-clean/`, não há `02-ddd/`
// e não há tag `baseline`. Então este comando ainda não tem o que escrever, e
// diz isso em vez de gravar um `results.json` vazio com cara de sucesso.
//
// A Task 3 liga os blocos `isolation`, `dependencyRule` e `baselineSeams`; a
// Task 4 liga `change.open`; a Task 5, `infraSwap`; a Task 6, `change.sealed`,
// `draw` e `seamsUsedOnlyByTheDrawnChange`.
import { architecturesExist, baselineTagExists, requireAll } from './preconditions.ts'

const repositoryRoot = process.cwd()

requireAll([architecturesExist(repositoryRoot), baselineTagExists(repositoryRoot)], 'yarn medir')

process.stderr.write(
  'yarn medir: preconditions are satisfied but the measurement blocks are wired from Task 3 on.\n',
)
process.exit(1)
