// CRM: o registro profissional, objeto de valor com formato `CRM/<UF> <números>`.
//
// Ele existe como tipo próprio por um motivo que o glossário já antecipa: a
// mudança #1 introduz um SEGUNDO prescritor que autoriza sem prescrever, e o
// par pessoa/papel só se sustenta se a pessoa tiver atributos próprios. Um
// `crm: string` no `Practitioner` seria um campo; um `Crm` é um conceito, e é o
// conceito que o glossário nomeia.
import { InvariantViolation } from '../errors/invariant-violation.ts'

const CRM_FORMAT = /^CRM\/[A-Z]{2} \d{4,7}$/

export class Crm {
  private constructor(private readonly value: string) {}

  static parse(raw: string): Crm {
    const normalized = raw.trim()
    if (!CRM_FORMAT.test(normalized)) {
      throw new InvariantViolation(
        `"${raw}" is not a CRM: the form is CRM/<UF> <digits>, as in CRM/MG 112233`,
      )
    }
    return new Crm(normalized)
  }

  /** A UF do registro. Parte do valor, não um segundo campo. */
  get state(): string {
    return this.value.slice(4, 6)
  }

  equals(other: Crm): boolean {
    return this.value === other.value
  }

  toString(): string {
    return this.value
  }
}
