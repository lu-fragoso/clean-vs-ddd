// A tabela de conformidade rodada contra as fachadas.
//
// "As duas passam ou a task não está verde" é literal, e desde a Task 3 é o
// estado de fato: as duas fachadas rodam A MESMA tabela, COM OS MESMOS CASOS E
// OS MESMOS CÓDIGOS, e um terceiro bloco compara os dois resultados caso a
// caso. Esse terceiro bloco é o controle metodológico fechando: duas
// implementações que passassem cada uma por um caminho diferente ainda
// poderiam divergir num caso que a tabela não descreve, e comparar as duas
// listas de desfecho é o que torna a divergência visível.
//
// O pino de 21 casos é literal e não uma desigualdade. Uma tabela que
// encolhesse de 21 para 3 continuaria "cobrindo todos os códigos" e passaria
// verde numa asserção frouxa — e o relatório diria "conformidade 100%" sobre um
// sétimo do controle. Eram 13 no baseline; os oito da mudança #2 entraram com
// o segundo lado implementado, porque um caso novo exige que as duas
// arquiteturas o satisfaçam.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createCleanConformanceFacade, type CleanConformanceFacade } from './adapters/clean.ts'
import { createDddConformanceFacade, type DddConformanceFacade } from './adapters/ddd.ts'
import { loadConformanceTable, runConformanceTable, type ConformanceCase } from './runner.ts'

/** O mesmo número pinado em `fixtures/fixtures.spec.ts`, de propósito. */
const EXPECTED_CASE_COUNT = 21

let table: readonly ConformanceCase[]
let clean: CleanConformanceFacade
let ddd: DddConformanceFacade

beforeAll(async () => {
  table = loadConformanceTable()
  clean = await createCleanConformanceFacade()
  ddd = await createDddConformanceFacade()
})

afterAll(async () => {
  await clean.close()
  await ddd.close()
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

describe('02-ddd against the conformance table', () => {
  it('passes every case, by outcome and by error code', async () => {
    const outcomes = await runConformanceTable(ddd.run, table)
    const failures = outcomes.filter((outcome) => !outcome.passed)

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
    // O mesmo guarda do lado Clean, pelo mesmo motivo: injeção por token deixa
    // o grafo do depcruise impecável mesmo com o wiring errado, e só a tabela
    // rodada contra o contêiner MONTADO fecha esse buraco. Uma fachada que
    // fizesse `new IssuePrescriptionService(...)` passaria 100% com o módulo
    // quebrado.
    const outcome = await ddd.run({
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

  it('lets a reference that is not in the seed through instead of calling it a rejection', async () => {
    // DECISÃO DELIBERADA DO LADO DDD, exercitada aqui porque a tabela não a
    // fixa: um id inexistente não é recusa clínica, é pedido malformado. Ele
    // SOBE pela fachada em vez de virar `{ outcome: 'rejected' }`, e a borda
    // REST o traduz para 404.
    //
    // Este caso está fora da tabela de propósito — acrescentá-lo lá obrigaria
    // as duas arquiteturas a concordar sobre uma coisa que a tabela nunca
    // descreveu, o que seria impor uma decisão de modelagem de um lado ao
    // outro. O que a Task 4 pode fazer é comparar as duas escolhas; o que ela
    // não pode é descobrir que um dos lados nunca escolheu.
    await expect(
      ddd.run({
        type: 'issuePrescription',
        patientId: 'pat-nobody',
        prescribedBy: 'prac-silva',
        issuedOn: '2026-03-01',
        items: [
          {
            medicationId: 'med-metformin-850',
            dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
          },
        ],
      }),
    ).rejects.toThrow(/unknown patient/)
  })
})

describe('the two architectures against each other', () => {
  it('produces the same outcome and the same code, case by case', async () => {
    // O CONTROLE METODOLÓGICO FECHANDO. Os dois blocos acima provam que cada
    // lado bate com a tabela; este prova que os dois batem UM COM O OUTRO, o
    // que é a propriedade de que a comparação de custo de mudança depende.
    //
    // A asserção é sobre a lista inteira, com o id de cada caso junto: uma
    // divergência aparece dizendo QUAL caso divergiu e o que cada lado
    // devolveu, em vez de "false is not true".
    const cleanOutcomes = await runConformanceTable(clean.run, table)
    const dddOutcomes = await runConformanceTable(ddd.run, table)

    const describeOutcomes = (
      outcomes: Awaited<ReturnType<typeof runConformanceTable>>,
    ): readonly string[] =>
      outcomes.map((outcome) => `${outcome.id}: ${JSON.stringify(outcome.actual)}`)

    expect(describeOutcomes(dddOutcomes)).toEqual(describeOutcomes(cleanOutcomes))
    expect(dddOutcomes).toHaveLength(EXPECTED_CASE_COUNT)
  })
})
