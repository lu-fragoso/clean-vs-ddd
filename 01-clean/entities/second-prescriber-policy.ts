import type { Prescription, PrescriptionItem } from './prescription.ts'
import { ruleViolation, type RuleViolation } from './rule-violation.ts'

/**
 * R7 — medicamento controlado com duração acima do limiar exige a autorização
 * de um segundo prescritor.
 *
 * O LIMIAR É DADO, e não a constante `30` escrita aqui dentro. Ele vem de
 * `policy.secondPrescriberAuthorizationAboveDays` em `fixtures/seed.json`, que
 * é o controle metodológico compartilhado pelas duas arquiteturas — a mesma
 * decisão que `RenewalPolicy` já tomou para a janela de renovação. O que mora
 * nesta classe não é o número: é a comparação que se faz com ele, e a fronteira
 * exata dela.
 *
 * A FRONTEIRA, por extenso porque "ultrapassa" é onde se erra: recusa quando
 * `durationDays > aboveDurationDays`. Exatamente 30 dias NÃO exige autorização;
 * 31 exige. A comparação é `>`, nunca `>=`.
 *
 * Esta classe é separada de `PrescriptionRules` pelo mesmo motivo que
 * `RenewalPolicy` é: ela carrega um parâmetro de política, e política é dado
 * que muda sem que a regra mude.
 */
export class SecondPrescriberPolicy {
  constructor(readonly aboveDurationDays: number) {}

  /** O predicado: este item precisa de um segundo prescritor? */
  requiresAuthorization(item: PrescriptionItem): boolean {
    return (
      item.medication.requiresControlledLicense() &&
      item.dosage.durationDays > this.aboveDurationDays
    )
  }

  /**
   * A regra inteira, sobre a prescrição.
   *
   * Uma autorização dada pelo próprio prescritor NÃO vale, e o resultado é o
   * mesmo de não haver autorização nenhuma: o mesmo código, com `detail`
   * diferente. É a leitura literal de "quem autoriza não pode ser quem
   * prescreve" — a autorização existe, mas não é de um *segundo* prescritor, e
   * portanto a exigência continua de pé. Dar-lhe um código próprio criaria uma
   * sétima recusa que `docs/mudanca-planejada.md` não pede.
   */
  firstViolation(prescription: Prescription): RuleViolation | null {
    const item = prescription.items.find((candidate) => this.requiresAuthorization(candidate))
    if (item === undefined) return null

    const authorization = prescription.authorization
    if (authorization === null) {
      return ruleViolation(
        'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
        `${item.medication.id} is controlled and was prescribed for ${item.dosage.durationDays} days, ` +
          `above the ${this.aboveDurationDays} day threshold, with no second prescriber authorization`,
      )
    }
    if (!authorization.comesFromSomeoneOtherThan(prescription.prescriber.id)) {
      return ruleViolation(
        'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
        `practitioner ${authorization.authorizedBy} prescribed and authorized the same prescription; ` +
          'a second prescriber who is the first prescriber is not a second prescriber',
      )
    }
    return null
  }
}
