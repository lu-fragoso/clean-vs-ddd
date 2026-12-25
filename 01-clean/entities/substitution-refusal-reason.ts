/**
 * A justificativa de não-substituição: o texto que o prescritor escreve quando
 * prescreve fora do formulário do plano do paciente.
 *
 * É OBJETO DE VALOR E NÃO `string`, porque R10 é uma regra sobre ele — uma
 * justificativa de três letras é a ausência de justificativa com aparência de
 * justificativa. O mínimo útil e a contagem moram aqui, com o dado.
 *
 * ELE NÃO RECUSA NADA, e essa é a diferença de arquitetura que esta mudança
 * expõe. Em Arquitetura Limpa a entidade carrega o predicado e o interactor
 * decide o que fazer com ele: `isLongEnough()` responde, `PrescriptionRules`
 * transforma a resposta num `RuleViolation` e o caso de uso devolve o desfecho.
 * Construir um objeto de valor que lança no construtor poria a decisão de
 * recusa dentro da entidade, que é precisamente a escolha que o outro lado do
 * repositório faz — e o ponto da comparação é que as duas sejam visíveis.
 *
 * O APARO ACONTECE NA CONSTRUÇÃO e `text` já sai aparado: vinte caracteres com
 * espaços nas pontas são vinte caracteres, e o que se persiste depois não traz
 * os espaços de volta.
 */
export class SubstitutionRefusalReason {
  /**
   * O mínimo de caracteres úteis, LITERAL e exportado.
   *
   * Exportado porque o teste de fronteira compara contra ele em vez de repetir
   * `20` — um número repetido em dois lugares é um número que vai divergir.
   */
  static readonly MINIMUM_USEFUL_CHARACTERS = 20

  readonly text: string

  constructor(raw: string) {
    // O guarda de FORMA antes do de VALOR: a borda já recusa o que não é
    // string, e um chamador de dentro que passasse outra coisa faria `.trim()`
    // lançar `TypeError`. Uma justificativa que não é texto tem zero
    // caracteres úteis, e R10 a recusa como qualquer outra curta demais.
    this.text = typeof raw === 'string' ? raw.trim() : ''
  }

  /** O predicado de R10. */
  isLongEnough(): boolean {
    return this.text.length >= SubstitutionRefusalReason.MINIMUM_USEFUL_CHARACTERS
  }

  get usefulLength(): number {
    return this.text.length
  }

  equals(other: SubstitutionRefusalReason): boolean {
    return this.text === other.text
  }
}
