// A recusa clínica: as sete regras do glossário, com os sete códigos.
//
// R7 entrou com a MUDANÇA #1 e não estava aqui no baseline. O registro
// importa: quem lê este arquivo tem direito de saber quais códigos as duas
// arquiteturas já conheciam quando foram escritas.
//
// Ela é lançada de DENTRO do agregado. Essa é a escolha de modelagem central
// deste lado do repositório: não existe um validador que olha uma prescrição
// pronta e decide se ela vale — uma prescrição inválida nunca chega a existir,
// porque o construtor que a produziria lança antes de devolver. `Prescription`
// não tem construtor público, e o único caminho de criação é
// `Prescription.issue`, que avalia as regras antes de chamar o construtor
// privado.
//
// Consequência direta, e ela é deliberada: uma prescrição recusada NÃO É
// PERSISTIDA, porque não há objeto para persistir. Persistir a recusa exigiria
// um segundo conceito ("tentativa de prescrição"), que a linguagem ubíqua deste
// domínio não tem — e inventá-lo para ter o que gravar seria deixar a
// persistência escolher o modelo.
import type {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PractitionerId,
} from '../model/identifiers.ts'

/**
 * Os dez códigos do `docs/linguagem-ubiqua.md`, exatamente como lá.
 *
 * Seis são do baseline. R7 é a MUDANÇA #1, a aberta, da §6.2 do spec. R8, R9 e
 * R10 são a MUDANÇA #2, a lacrada e sorteada — as duas saíram da mesma tag
 * `baseline` e só se encontram aqui, na `main`.
 *
 * SOBRE A NUMERAÇÃO. O texto lacrado de `docs/mudancas-lacradas/b.md` numera
 * as três regras dele como R7, R8 e R9, porque foi escrito antes de existir
 * uma linha de implementação, quando R7 ainda estava livre. Elas entraram no
 * código deslocadas de um para não colidir com a mudança #1. Os CÓDIGOS — que
 * são o que `fixtures/conformance.json` compara entre as duas arquiteturas —
 * são os do texto lacrado, letra por letra.
 */
export type RejectionCode =
  | 'ALLERGY_CONFLICT'
  | 'DRUG_INTERACTION'
  | 'MAX_DURATION_EXCEEDED'
  | 'CONTROLLED_LICENSE_REQUIRED'
  | 'DAILY_DOSE_EXCEEDED'
  | 'RENEWAL_WINDOW_EXPIRED'
  | 'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED'
  | 'UNCOVERED_WITHOUT_JUSTIFICATION'
  | 'UNNECESSARY_SUBSTITUTION_REASON'
  | 'SUBSTITUTION_REASON_TOO_SHORT'

export class PrescriptionRejected extends Error {
  readonly code: RejectionCode

  private constructor(code: RejectionCode, message: string) {
    super(message)
    this.name = 'PrescriptionRejected'
    this.code = code
  }

  /** R1 */
  static allergyConflict(ingredient: ActiveIngredientId): PrescriptionRejected {
    return new PrescriptionRejected(
      'ALLERGY_CONFLICT',
      `the patient is allergic to ${ingredient}`,
    )
  }

  /** R2 */
  static drugInteraction(
    one: ActiveIngredientId,
    other: ActiveIngredientId,
  ): PrescriptionRejected {
    return new PrescriptionRejected(
      'DRUG_INTERACTION',
      `${one} and ${other} interact severely within the same prescription`,
    )
  }

  /** R3 */
  static maxDurationExceeded(
    medication: MedicationId,
    requested: number,
    allowed: number,
  ): PrescriptionRejected {
    return new PrescriptionRejected(
      'MAX_DURATION_EXCEEDED',
      `${medication} was prescribed for ${requested} days and allows at most ${allowed}`,
    )
  }

  /** R4 */
  static controlledLicenseRequired(prescriber: PractitionerId): PrescriptionRejected {
    return new PrescriptionRejected(
      'CONTROLLED_LICENSE_REQUIRED',
      `practitioner ${prescriber} holds no licence for controlled medication`,
    )
  }

  /** R5 */
  static dailyDoseExceeded(
    medication: MedicationId,
    requested: number,
    allowed: number,
  ): PrescriptionRejected {
    return new PrescriptionRejected(
      'DAILY_DOSE_EXCEEDED',
      `${medication} was prescribed at a daily dose of ${requested} and allows at most ${allowed}`,
    )
  }

  /** R6, nas suas duas metades — fora da janela, e qualquer item controlado. */
  static renewalWindowExpired(reason: string): PrescriptionRejected {
    return new PrescriptionRejected('RENEWAL_WINDOW_EXPIRED', reason)
  }

  /** R8 — fora do formulário do plano e sem justificativa de não-substituição. */
  static uncoveredWithoutJustification(
    medication: MedicationId,
    ingredient: ActiveIngredientId,
    healthPlan: HealthPlanId,
  ): PrescriptionRejected {
    return new PrescriptionRejected(
      'UNCOVERED_WITHOUT_JUSTIFICATION',
      `${medication} (${ingredient}) is outside the formulary of ${healthPlan} and carries no ` +
        'substitution refusal reason',
    )
  }

  /**
   * R9 — justificativa num item que o formulário cobre.
   *
   * Recusar parece severo e é o requisito: justificativa sem o que justificar é
   * ruído no prontuário, e um prontuário cheio de justificativas vazias é um
   * prontuário em que a justificativa que importa não é encontrada.
   */
  static unnecessarySubstitutionReason(
    medication: MedicationId,
    healthPlan: HealthPlanId,
  ): PrescriptionRejected {
    return new PrescriptionRejected(
      'UNNECESSARY_SUBSTITUTION_REASON',
      `${medication} is covered by ${healthPlan}; a substitution refusal reason has nothing to justify`,
    )
  }

  /** R10 — justificativa curta demais para ser justificativa. */
  static substitutionReasonTooShort(length: number, minimum: number): PrescriptionRejected {
    return new PrescriptionRejected(
      'SUBSTITUTION_REASON_TOO_SHORT',
      `a substitution refusal reason of ${length} useful characters is below the ${minimum} required`,
    )
  }

  /**
   * R7, da mudança #1, nas suas duas metades: não há autorização, ou a
   * autorização é do próprio prescritor.
   *
   * UM CÓDIGO PARA AS DUAS, com `reason` distinguindo, pelo mesmo desenho de
   * R6: o código é o que `fixtures/conformance.json` compara entre as duas
   * arquiteturas, e um oitavo código para a auto-autorização seria uma recusa
   * que `docs/mudanca-planejada.md` não pede.
   */
  static secondPrescriberAuthorizationRequired(reason: string): PrescriptionRejected {
    return new PrescriptionRejected('SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED', reason)
  }

  /**
   * O reconhecedor.
   *
   * `instanceof` funciona aqui (o alvo do swc é ES2022 e a cadeia de protótipo
   * de `Error` fica intacta), e ainda assim o reconhecimento é por PROPRIEDADE:
   * um `instanceof` atravessa mal duas cópias do mesmo módulo, e o único lugar
   * onde isso apareceria é na borda, que é exatamente quem chama esta função.
   */
  static is(error: unknown): error is PrescriptionRejected {
    return (
      error instanceof Error &&
      error.name === 'PrescriptionRejected' &&
      typeof (error as { code?: unknown }).code === 'string'
    )
  }
}
