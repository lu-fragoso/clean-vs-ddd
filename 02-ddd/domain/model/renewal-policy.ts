// A janela de validade da renovação, como objeto de valor.
//
// O número (30 dias) é DADO — está em `fixtures/seed.json`, em
// `policy.renewalValidityWindowDays`, porque é o controle metodológico que as
// duas arquiteturas compartilham. O que mora aqui não é o número: é a conta que
// se faz com ele, e a fronteira exata da janela.
//
// "No último dia da janela, aceita" é a frase do glossário, e ela é a razão de
// esta classe existir em vez de um `if` espalhado: uma comparação de datas
// escrita duas vezes é uma chance de escrever `>=` numa delas.
//
// NÃO É UM REPOSITÓRIO e não tem um. A disciplina deste lado é "um repositório
// por raiz de agregado", e uma política de configuração não é raiz de agregado
// nenhuma — ela é injetada como valor no serviço de aplicação que a usa, pela
// fábrica do módulo.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { PrescriptionDate } from './prescription-date.ts'

export class RenewalPolicy {
  private constructor(readonly validityWindowDays: number) {}

  static ofDays(validityWindowDays: number): RenewalPolicy {
    if (!Number.isInteger(validityWindowDays) || validityWindowDays < 1) {
      throw new InvariantViolation(
        `a validity window of ${validityWindowDays} days is not a window`,
      )
    }
    return new RenewalPolicy(validityWindowDays)
  }

  /** O último dia em que a prescrição ainda pode ser renovada, inclusive. */
  lastDayFor(issuedOn: PrescriptionDate): PrescriptionDate {
    return issuedOn.plusDays(this.validityWindowDays)
  }

  allowsRenewalOn(issuedOn: PrescriptionDate, renewedOn: PrescriptionDate): boolean {
    return !renewedOn.isAfter(this.lastDayFor(issuedOn))
  }
}
