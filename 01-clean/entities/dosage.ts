// Objeto de valor: a posologia de um item.
//
// `dailyDose()` é o cálculo de R5 e ele mora AQUI, e não no caso de uso, porque
// "dose diária é quantidade vezes frequência" continua verdadeiro num sistema
// sem caso de uso nenhum. É a definição de regra de empresa.
export class InvalidDosageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidDosageError'
  }
}

export class Dosage {
  constructor(
    readonly amount: number,
    readonly unit: string,
    readonly frequencyPerDay: number,
    readonly durationDays: number,
  ) {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new InvalidDosageError(`amount must be a positive number, got ${amount}`)
    }
    if (!Number.isInteger(frequencyPerDay) || frequencyPerDay <= 0) {
      throw new InvalidDosageError(
        `frequencyPerDay must be a positive integer, got ${frequencyPerDay}`,
      )
    }
    if (!Number.isInteger(durationDays) || durationDays <= 0) {
      throw new InvalidDosageError(`durationDays must be a positive integer, got ${durationDays}`)
    }
    if (unit.trim().length === 0) {
      throw new InvalidDosageError('unit must not be empty')
    }
  }

  /** A grandeza que R5 compara com `maxDailyDose`. */
  dailyDose(): number {
    return this.amount * this.frequencyPerDay
  }
}
