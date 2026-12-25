// A tabela de conformidade rodada contra as fachadas.
//
// "As duas passam ou a task não está verde" é literal: enquanto só existir o
// `01-clean`, este arquivo roda a tabela inteira contra ele; a Task 3
// acrescenta o `02-ddd` ao mesmo laço, COM OS MESMOS CASOS E OS MESMOS CÓDIGOS.
//
// O pino de 13 casos é literal e não uma desigualdade. Uma tabela que
// encolhesse de 13 para 3 continuaria "cobrindo os seis códigos" e passaria
// verde numa asserção frouxa — e o relatório diria "conformidade 100%" sobre um
// quarto do controle.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createCleanConformanceFacade, type CleanConformanceFacade } from './adapters/clean.ts'
import { loadConformanceTable, runConformanceTable, type ConformanceCase } from './runner.ts'

/** O mesmo número pinado em `fixtures/fixtures.spec.ts`, de propósito. */
const EXPECTED_CASE_COUNT = 13

let table: readonly ConformanceCase[]
let clean: CleanConformanceFacade

beforeAll(async () => {
  table = loadConformanceTable()
  clean = await createCleanConformanceFacade()
})

afterAll(async () => {
  await clean.close()
})

describe('the conformance table itself', () => {
  it('holds the pinned number of cases', () => {
    expect(table).toHaveLength(EXPECTED_CASE_COUNT)
  })
})

describe('01-clean against the conformance table', () => {
  it('passes every case, by outcome and by error code', async () => {
    const outcomes = await runConformanceTable(clean.run, table)
    const failures = outcomes.filter((outcome) => !outcome.passed)

    // A mensagem é construída antes da asserção para que uma falha diga QUAL
    // caso falhou e com que código, em vez de "false is not true".
    expect(
      failures.map(
        (failure) =>
          `${failure.id}: expected ${JSON.stringify(failure.expected)}, got ${JSON.stringify(failure.actual)}`,
      ),
    ).toEqual([])
    expect(outcomes).toHaveLength(EXPECTED_CASE_COUNT)
    expect(outcomes.filter((outcome) => outcome.passed)).toHaveLength(EXPECTED_CASE_COUNT)
  })

  it('runs through the module the Nest container assembled, not through hand-wired classes', async () => {
    // O guarda do ponto cego nº 1 do depcruise: se o wiring por token estivesse
    // errado, `createCleanConformanceFacade` nem teria resolvido os casos de
    // uso. Esta asserção existe para que o motivo esteja escrito, e para que
    // alguém que "simplifique" a fachada para instanciar as classes à mão veja
    // o teste que isso derruba.
    const outcome = await clean.run({
      type: 'issuePrescription',
      patientId: 'pat-bruno',
      prescribedBy: 'prac-silva',
      issuedOn: '2026-03-01',
      items: [
        {
          medicationId: 'med-metformin-850',
          dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
        },
      ],
    })

    expect(outcome).toEqual({ outcome: 'accepted' })
  })
})
