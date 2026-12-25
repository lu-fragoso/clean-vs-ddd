// O controle metodológico, executável.
//
// A §4.2 do spec chama o domínio e o seed compartilhados de "o ponto mais
// importante do repositório" do `api-styles-lab`. A §6 não traz o equivalente,
// e sem ele este repositório teria um furo maior: SE AS DUAS IMPLEMENTAÇÕES NÃO
// FIZEREM A MESMA COISA, COMPARAR O CUSTO DE MUDÁ-LAS NÃO SIGNIFICA NADA.
//
// O controle aqui é DADO e não CÓDIGO — `fixtures/seed.json` e
// `fixtures/conformance.json` —, porque um `shared/domain/` deletaria
// exatamente a contribuição que cada abordagem tem a dar. Este arquivo é só o
// executor da tabela.
//
// O CUSTO DESSA DECISÃO, DECLARADO: a assinatura `PrescriptionFacade` é uma
// restrição imposta de fora às duas arquiteturas. É a menos distorcida que
// existe — um interactor de Clean e um serviço de aplicação de DDD produzem
// naturalmente essa forma — mas continua sendo uma restrição, e o leitor tem
// direito de saber que ela existiu. Repetido em `medicao/README.md`.
//
// NADA PODE IMPORTAR ESTA PASTA. `conformance/` pode importar as duas
// fachadas; o contrário faria o controle virar parte do que ele deveria estar
// medindo. A regra `nothing-imports-conformance` do depcruise é a forma
// executável disso, e tem fixture negativa.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface ConformanceDosage {
  readonly amount: number
  readonly unit: string
  readonly frequencyPerDay: number
  readonly durationDays: number
}

export interface ConformanceItem {
  readonly medicationId: string
  readonly dosage: ConformanceDosage
  /**
   * A justificativa de não-substituição, quando o caso traz uma.
   *
   * OPCIONAL NO CONTRATO COMUM porque a maioria dos casos não tem nenhuma, e
   * porque a ausência do campo é o que as duas arquiteturas têm de entender
   * como "não há justificativa". Cada lado decide o que fazer com ela; o
   * contrato só diz que ela chega igual nos dois.
   */
  readonly substitutionRefusalReason?: string | null
}

/**
 * A autorização de um segundo prescritor, acrescentada pela MUDANÇA #1
 * (Task 4). Ela entra no contrato comum porque R7 é uma regra do domínio que
 * as duas arquiteturas têm de cumprir igual — e porque sem ela a tabela não
 * teria como descrever o caso "aceito COM autorização".
 *
 * `authorizedOn` é parâmetro, como `issuedOn` e `renewedOn`. Nenhum relógio.
 */
export interface ConformanceAuthorization {
  readonly authorizedBy: string
  readonly authorizedOn: string
}

export interface ConformancePrescription {
  readonly patientId: string
  readonly prescribedBy: string
  readonly issuedOn: string
  readonly items: readonly ConformanceItem[]
  /** Ausente quando ninguém autorizou — o caso da imensa maioria. */
  readonly authorization?: ConformanceAuthorization
}

export interface IssuePrescriptionConformanceCommand extends ConformancePrescription {
  readonly type: 'issuePrescription'
}

export interface RenewPrescriptionConformanceCommand {
  readonly type: 'renewPrescription'
  readonly renewedOn: string
  readonly original: ConformancePrescription
}

export type ConformanceCommand =
  | IssuePrescriptionConformanceCommand
  | RenewPrescriptionConformanceCommand

export interface ConformanceResult {
  readonly outcome: 'accepted' | 'rejected'
  /** Presente se, e só se, `outcome` for `rejected`. */
  readonly code?: string
}

/** A fachada: comando entra, resultado sai. Uma por arquitetura. */
export type PrescriptionFacade = (command: ConformanceCommand) => Promise<ConformanceResult>

export interface ConformanceCase {
  readonly id: string
  readonly description: string
  readonly rule: string | null
  readonly boundary?: boolean
  readonly command: ConformanceCommand
  readonly expected: ConformanceResult
}

export function loadConformanceTable(
  repositoryRoot: string = process.cwd(),
): readonly ConformanceCase[] {
  const raw = readFileSync(join(repositoryRoot, 'fixtures', 'conformance.json'), 'utf8')
  return (JSON.parse(raw) as { cases: readonly ConformanceCase[] }).cases
}

export interface CaseOutcome {
  readonly id: string
  readonly description: string
  readonly expected: ConformanceResult
  readonly actual: ConformanceResult
  readonly passed: boolean
}

/**
 * Compara desfecho E código.
 *
 * O código é comparado inclusive quando é ausente: um lado que devolvesse
 * `{ outcome: 'accepted', code: 'ALLERGY_CONFLICT' }` estaria dizendo duas
 * coisas contraditórias, e uma comparação só de `outcome` deixaria passar.
 */
export function matches(expected: ConformanceResult, actual: ConformanceResult): boolean {
  return expected.outcome === actual.outcome && (expected.code ?? null) === (actual.code ?? null)
}

export async function runConformanceTable(
  facade: PrescriptionFacade,
  table: readonly ConformanceCase[] = loadConformanceTable(),
): Promise<readonly CaseOutcome[]> {
  const outcomes: CaseOutcome[] = []
  for (const testCase of table) {
    const actual = await facade(testCase.command)
    outcomes.push({
      id: testCase.id,
      description: testCase.description,
      expected: testCase.expected,
      actual,
      passed: matches(testCase.expected, actual),
    })
  }
  return outcomes
}
