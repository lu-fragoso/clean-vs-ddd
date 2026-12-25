// A invariante de um objeto de valor que não foi respeitada.
//
// É DIFERENTE de `PrescriptionRejected`, e a distinção é de domínio e não de
// estilo: uma recusa clínica é uma resposta legítima a um pedido bem formado —
// o paciente é alérgico, o prescritor não tem licença —, enquanto uma
// invariante violada é um pedido MAL FORMADO: dose negativa, duração zero, CRM
// com formato impossível. As seis regras do glossário são recusas; isto aqui
// não é nenhuma das seis, não tem código de erro no `conformance.json` e a
// borda REST o traduz para 400 e não para 422.
export class InvariantViolation extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvariantViolation'
  }
}
