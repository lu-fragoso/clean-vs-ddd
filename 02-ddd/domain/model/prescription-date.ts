// A data do domínio: um dia civil, sem hora, sem fuso e SEM RELÓGIO.
//
// `new Date()` sem argumento está proibido em qualquer caminho deste
// repositório, e aqui a proibição é mais forte do que uma regra de projeto: a
// validade de uma prescrição é um fato sobre duas datas que entraram no
// comando, nunca sobre o instante em que alguém rodou o código. Dois
// executores da mesma tabela de conformidade têm de produzir o mesmo resultado
// em qualquer dia, e é este objeto de valor que garante isso.
import { InvariantViolation } from '../errors/invariant-violation.ts'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const MILLISECONDS_PER_DAY = 86_400_000

export class PrescriptionDate {
  private constructor(private readonly iso: string) {}

  static parse(raw: string): PrescriptionDate {
    if (!ISO_DAY.test(raw)) {
      throw new InvariantViolation(`"${raw}" is not a date in the YYYY-MM-DD form`)
    }
    const parsed = Date.parse(`${raw}T00:00:00Z`)
    if (Number.isNaN(parsed)) {
      throw new InvariantViolation(`"${raw}" is shaped like a date but is not one`)
    }
    // Redonda: `2026-02-31` casa com a forma e o `Date` a desliza para março.
    // Comparar a volta é o que separa "parece data" de "é data".
    if (new Date(parsed).toISOString().slice(0, 10) !== raw) {
      throw new InvariantViolation(`"${raw}" is not a calendar day`)
    }
    return new PrescriptionDate(raw)
  }

  private get epochDay(): number {
    return Date.parse(`${this.iso}T00:00:00Z`) / MILLISECONDS_PER_DAY
  }

  plusDays(days: number): PrescriptionDate {
    if (!Number.isInteger(days)) {
      throw new InvariantViolation(`cannot add ${days} days: only whole days exist here`)
    }
    const shifted = new Date((this.epochDay + days) * MILLISECONDS_PER_DAY)
    return PrescriptionDate.parse(shifted.toISOString().slice(0, 10))
  }

  isAfter(other: PrescriptionDate): boolean {
    return this.epochDay > other.epochDay
  }

  equals(other: PrescriptionDate): boolean {
    return this.iso === other.iso
  }

  toString(): string {
    return this.iso
  }
}
