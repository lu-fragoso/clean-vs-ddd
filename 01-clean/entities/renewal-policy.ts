import type { Prescription } from './prescription.ts'
import type { PrescriptionDate } from './prescription-date.ts'
import { ruleViolation, type RuleViolation } from './rule-violation.ts'

/**
 * R6, inteira: renovação só dentro da janela de validade e só se nenhum item
 * for controlado.
 *
 * As duas condições devolvem o MESMO código, `RENEWAL_WINDOW_EXPIRED`, como a
 * tabela de regras do domínio determina. O `detail` distingue as duas para
 * quem lê a resposta; o código não, de propósito, porque é ele que a tabela de
 * conformidade compara entre as duas arquiteturas.
 *
 * A fronteira: recusa quando a data de renovação é POSTERIOR a
 * `issuedOn + validityWindowDays`. No último dia da janela, aceita.
 */
export class RenewalPolicy {
  constructor(readonly validityWindowDays: number) {}

  firstViolation(
    prescription: Prescription,
    renewedOn: PrescriptionDate,
  ): RuleViolation | null {
    const lastRenewableDay = prescription.issuedOn.plusDays(this.validityWindowDays)
    if (renewedOn.isAfter(lastRenewableDay)) {
      return ruleViolation(
        'RENEWAL_WINDOW_EXPIRED',
        `${renewedOn.toIso()} is past ${lastRenewableDay.toIso()}, the last day of the ${this.validityWindowDays} day window`,
      )
    }
    if (prescription.hasControlledItem()) {
      return ruleViolation(
        'RENEWAL_WINDOW_EXPIRED',
        'a prescription with a controlled item is never renewable',
      )
    }
    return null
  }
}
