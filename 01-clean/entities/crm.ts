// Objeto de valor: o registro profissional do prescritor.
//
// Ele mora em `entities/` porque a validade do formato é regra de empresa — não
// depende de haver HTTP, banco ou caso de uso. O centro dos círculos não
// importa nada: nem outra camada, nem pacote de `node_modules`.
export class InvalidCrmError extends Error {
  constructor(readonly value: string) {
    super(`invalid CRM: "${value}". Expected the form "CRM/<UF> <digits>".`)
    this.name = 'InvalidCrmError'
  }
}

const CRM_PATTERN = /^CRM\/([A-Z]{2}) (\d{4,10})$/

export class Crm {
  private constructor(
    readonly state: string,
    readonly number: string,
  ) {}

  static parse(value: string): Crm {
    const match = CRM_PATTERN.exec(value)
    if (match === null) throw new InvalidCrmError(value)
    const state = match[1]
    const number = match[2]
    if (state === undefined || number === undefined) throw new InvalidCrmError(value)
    return new Crm(state, number)
  }

  equals(other: Crm): boolean {
    return this.state === other.state && this.number === other.number
  }

  toString(): string {
    return `CRM/${this.state} ${this.number}`
  }
}
