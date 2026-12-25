// VIOLA `nothing-imports-conformance`. O arquivo está fora das duas
// arquiteturas porque a regra vale para QUALQUER origem que não seja o próprio
// `conformance/`, e um arquivo neutro é o que a prova com menos ruído.
import { runConformanceTable } from './conformance/runner.ts'

export const run = runConformanceTable
