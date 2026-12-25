// Objeto de valor: uma data de calendário, sem hora e sem fuso.
//
// NENHUM RELÓGIO. Não existe `new Date()` sem argumento nem `Date.now()` em
// lugar nenhum deste repositório: `issuedOn` e `renewedOn` entram como
// parâmetro do comando, em `YYYY-MM-DD`. Dois executores da mesma tabela de
// conformidade têm de produzir o mesmo resultado em qualquer dia, e um relógio
// escondido aqui faria a suíte verde hoje e vermelha em 31 de março.
//
// `Date.UTC` e `new Date(<número>)` aparecem abaixo COM argumento explícito, e
// são só aritmética de calendário — nenhum dos dois lê relógio.
export class InvalidPrescriptionDateError extends Error {
  constructor(readonly value: string) {
    super(`invalid date: "${value}". Expected the form "YYYY-MM-DD".`)
    this.name = 'InvalidPrescriptionDateError'
  }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const MILLISECONDS_PER_DAY = 86_400_000

export class PrescriptionDate {
  private constructor(private readonly epochMilliseconds: number) {}

  static fromIso(value: string): PrescriptionDate {
    const match = ISO_DATE.exec(value)
    if (match === null) throw new InvalidPrescriptionDateError(value)
    const epoch = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    const candidate = new PrescriptionDate(epoch)
    // Rejeita 2026-02-31, que o `Date.UTC` aceitaria rolando silenciosamente
    // para março. O ida-e-volta é a verificação mais barata que existe.
    if (candidate.toIso() !== value) throw new InvalidPrescriptionDateError(value)
    return candidate
  }

  plusDays(days: number): PrescriptionDate {
    return new PrescriptionDate(this.epochMilliseconds + days * MILLISECONDS_PER_DAY)
  }

  isAfter(other: PrescriptionDate): boolean {
    return this.epochMilliseconds > other.epochMilliseconds
  }

  equals(other: PrescriptionDate): boolean {
    return this.epochMilliseconds === other.epochMilliseconds
  }

  toIso(): string {
    const moment = new Date(this.epochMilliseconds)
    const year = String(moment.getUTCFullYear()).padStart(4, '0')
    const month = String(moment.getUTCMonth() + 1).padStart(2, '0')
    const day = String(moment.getUTCDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
}
