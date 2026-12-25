/**
 * O que é anormal de verdade: o comando citou um paciente, um medicamento ou um
 * prescritor que não existe. Não é recusa clínica e por isso não tem código de
 * domínio — a borda HTTP a traduz em 404, e a tabela de conformidade nunca a
 * produz, porque `fixtures/fixtures.spec.ts` assere que todo caso referencia
 * apenas entidades do seed.
 */
export class UnknownReferenceError extends Error {
  constructor(
    readonly kind: 'patient' | 'practitioner' | 'medication' | 'prescription',
    readonly id: string,
  ) {
    super(`unknown ${kind}: ${id}`)
    this.name = 'UnknownReferenceError'
  }
}
