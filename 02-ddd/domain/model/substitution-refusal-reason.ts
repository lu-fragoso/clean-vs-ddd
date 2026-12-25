// A justificativa de não-substituição: o texto que o prescritor escreve quando
// prescreve fora do formulário do plano do paciente.
//
// É OBJETO DE VALOR e não `string`, e a razão é R10. O tamanho mínimo útil é
// uma regra de domínio — uma justificativa de três letras é a ausência de
// justificativa com aparência de justificativa —, e uma regra de domínio sobre
// um texto mora no objeto que é esse texto. Deixá-la na raiz do agregado faria
// a raiz aparar espaço e contar caractere, que é trabalho de quem tem os dados.
//
// O APARO ACONTECE ANTES DA CONTAGEM e o valor guardado é o aparado. Duas
// consequências que a tabela de conformidade exercita: vinte caracteres com
// espaços nas pontas são aceitos, e o que se persiste depois não traz os
// espaços de volta.
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'

export class SubstitutionRefusalReason {
  /**
   * O mínimo de caracteres úteis, LITERAL e exportado.
   *
   * Exportado porque o teste de fronteira compara contra ele em vez de repetir
   * `20` — um número repetido em dois lugares é um número que vai divergir.
   */
  static readonly MINIMUM_USEFUL_CHARACTERS = 20

  private constructor(readonly text: string) {}

  static of(raw: string): SubstitutionRefusalReason {
    // O guarda de FORMA antes do de VALOR, como em `Dosage`: a borda REST
    // recebe JSON e `{"substitutionRefusalReason": 7}` chega aqui como número
    // por baixo de um tipo que promete `string`. Sem isto o `.trim()` lança
    // `TypeError` e um pedido malformado vira 500 em vez de uma recusa.
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (text.length < SubstitutionRefusalReason.MINIMUM_USEFUL_CHARACTERS) {
      // R10 — justificativa curta demais para ser justificativa.
      throw PrescriptionRejected.substitutionReasonTooShort(
        text.length,
        SubstitutionRefusalReason.MINIMUM_USEFUL_CHARACTERS,
      )
    }
    return new SubstitutionRefusalReason(text)
  }

  /**
   * A justificativa que VOLTA DO BANCO, sem reavaliar R10.
   *
   * Ela existe pela mesma razão que `Prescription.reconstitute`: reconstituição
   * não é criação. O mínimo de R10 vive no CÓDIGO e não na linha gravada, e
   * revalidá-lo na leitura faria uma receita aceita em março deixar de poder
   * ser LIDA em abril se o mínimo subisse. O que foi aceito quando foi emitido
   * continua sendo o que foi emitido.
   *
   * O aparo continua acontecendo, porque o que se guarda é o texto aparado e
   * reaparar não muda nada — e assim uma linha gravada por outro caminho não
   * entra no modelo com espaço nas pontas.
   */
  static reconstitute(stored: string): SubstitutionRefusalReason {
    return new SubstitutionRefusalReason(typeof stored === 'string' ? stored.trim() : '')
  }

  equals(other: SubstitutionRefusalReason): boolean {
    return this.text === other.text
  }

  toString(): string {
    return this.text
  }
}
