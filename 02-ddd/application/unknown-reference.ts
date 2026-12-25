// Uma referência do comando que não existe no sistema.
//
// DECISÃO DELIBERADA, E A TABELA DE CONFORMIDADE NÃO A FIXA. O
// `fixtures/conformance.json` só traz comandos cujas referências estão todas no
// seed — `fixtures/fixtures.spec.ts` assere isso —, então o comportamento para
// um `patientId` inexistente é escolha de quem implementa, e esta é a escolha
// deste lado, escrita onde ela mora:
//
//   UMA REFERÊNCIA DESCONHECIDA NÃO É RECUSA CLÍNICA. As seis regras do
//   glossário são respostas a um pedido BEM FORMADO: o paciente existe e é
//   alérgico, o prescritor existe e não tem licença. Um `patientId` que não
//   existe não é um pedido que o domínio recusa — é um pedido que o domínio não
//   consegue sequer ler. Devolvê-lo como `{ outcome: 'rejected', code: ... }`
//   poria um erro de dado no mesmo balde das seis regras e tornaria os dois
//   indistinguíveis para quem chama.
//
// Consequência em cada borda:
//   - a borda REST traduz para **404 Not Found**, com o que faltou;
//   - a fachada de conformidade deixa PROPAGAR, porque o contrato dela
//     (comando entra, resultado sai) só está definido sobre as referências do
//     seed. Um teste da fachada assere essa propagação, para que ela seja uma
//     decisão verificada e não um descuido que ninguém exerceu.
//
// E por que não é erro de domínio: o domínio não tem como saber que um id não
// existe — quem sabe é quem guarda. Este erro é da camada que orquestra a
// busca, e é por isso que ele mora em `application/` e não em `domain/`.
export type ReferenceKind = 'patient' | 'practitioner' | 'medication' | 'prescription'

export class UnknownReference extends Error {
  readonly kind: ReferenceKind
  readonly references: readonly string[]

  private constructor(kind: ReferenceKind, references: readonly string[]) {
    super(
      `unknown ${kind}: ${references.join(', ')}. ` +
        'This is a malformed request, not a clinical rejection.',
    )
    this.name = 'UnknownReference'
    this.kind = kind
    this.references = references
  }

  static patient(id: string): UnknownReference {
    return new UnknownReference('patient', [id])
  }

  static practitioner(id: string): UnknownReference {
    return new UnknownReference('practitioner', [id])
  }

  static medications(ids: readonly string[]): UnknownReference {
    return new UnknownReference('medication', [...ids].sort())
  }

  /**
   * Acrescentado pela mudança #1, com a rota de leitura da autorização.
   *
   * Pedir a autorização de uma prescrição que não existe é da mesma família
   * dos outros três: referência que o sistema não consegue resolver, e não
   * recusa clínica. A borda a traduz para 404 no mesmo ponto.
   */
  static prescription(id: string): UnknownReference {
    return new UnknownReference('prescription', [id])
  }

  static is(error: unknown): error is UnknownReference {
    return error instanceof Error && error.name === 'UnknownReference'
  }
}
