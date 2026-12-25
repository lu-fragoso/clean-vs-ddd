// Posologia: o objeto de valor do glossário — `amount` + `unit` +
// `frequencyPerDay` + `durationDays`.
//
// Ele é imutável, não tem identidade e é comparado por valor, que é a
// definição inteira de objeto de valor. E ele CARREGA A CONTA que o domínio
// faz com ele: `dailyDose` é `amount × frequencyPerDay`, e essa multiplicação
// mora aqui em vez de em quem compara com o teto. Um `maxDailyDose` comparado
// com uma multiplicação feita na camada de cima é a regra morando fora do
// objeto que tem os dados dela.
import { InvariantViolation } from '../errors/invariant-violation.ts'

export interface DosageAttributes {
  readonly amount: number
  readonly unit: string
  readonly frequencyPerDay: number
  readonly durationDays: number
}

export class Dosage {
  private constructor(
    readonly amount: number,
    readonly unit: string,
    readonly frequencyPerDay: number,
    readonly durationDays: number,
  ) {}

  static of(attributes: DosageAttributes): Dosage {
    // O guarda de FORMA vem antes do guarda de VALOR: a borda REST recebe
    // JSON, e `{"items":[{}]}` chega aqui como `undefined` por baixo de um
    // tipo que promete um objeto. Sem isto a desestruturação lança `TypeError`
    // e um pedido malformado vira 500 em vez de 400.
    if (attributes === null || typeof attributes !== 'object') {
      throw new InvariantViolation('a prescribed item without a dosage is not an item')
    }
    const { amount, unit, frequencyPerDay, durationDays } = attributes
    if (!(amount > 0) || !Number.isFinite(amount)) {
      throw new InvariantViolation(`a dose of ${amount} is not a dose`)
    }
    if (!Number.isInteger(frequencyPerDay) || frequencyPerDay < 1) {
      throw new InvariantViolation(`${frequencyPerDay} intakes a day is not a frequency`)
    }
    if (!Number.isInteger(durationDays) || durationDays < 1) {
      throw new InvariantViolation(`a duration of ${durationDays} days is not a duration`)
    }
    if (typeof unit !== 'string' || unit.trim().length === 0) {
      throw new InvariantViolation('a dose without a unit is a number, not a dose')
    }
    return new Dosage(amount, unit.trim(), frequencyPerDay, durationDays)
  }

  /** `amount × frequencyPerDay` — o que R5 compara com `maxDailyDose`. */
  get dailyDose(): number {
    return this.amount * this.frequencyPerDay
  }

  equals(other: Dosage): boolean {
    return (
      this.amount === other.amount &&
      this.unit === other.unit &&
      this.frequencyPerDay === other.frequencyPerDay &&
      this.durationDays === other.durationDays
    )
  }

  toString(): string {
    return `${this.amount} ${this.unit} × ${this.frequencyPerDay}/day for ${this.durationDays} days`
  }
}
