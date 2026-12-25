// SERVIÇO DE DOMÍNIO — e o único deste modelo.
//
// Um serviço de domínio existe quando o comportamento não pertence a nenhuma
// entidade nem a nenhum objeto de valor. É o caso aqui, e vale escrever por
// que, porque "serviço" é o nome que o DDD anêmico usa para tirar
// comportamento de dentro dos objetos:
//
//   - não é de `DrugInteraction`: uma interação sabe sobre DOIS princípios
//     ativos, e a pergunta é sobre um CONJUNTO deles;
//   - não é de `DrugInteractionCatalogue`: o catálogo responde "qual a
//     severidade entre A e B", que é uma consulta, e não "este conjunto
//     prescrito é seguro", que é uma decisão clínica;
//   - não é de `PrescriptionItem`: um item não conhece os outros itens.
//
// A regra R2 é a combinação par a par de um conjunto confrontada com uma
// política ("severa recusa"). Isso não é de ninguém, e por isso é de um
// serviço.
//
// O QUE ESTE SERVIÇO NÃO FAZ, e é o ponto em que ele se separa do serviço de
// aplicação: ele não busca nada, não é assíncrono e não decide o que acontece
// quando encontra o conflito. Quem decide é o agregado `Prescription`, que
// chama este serviço de dentro da sua própria fábrica e lança a recusa. A
// INVARIANTE CONTINUA NA FRONTEIRA DO AGREGADO; o que foi extraído foi o
// cálculo, não a decisão.
import type { DrugInteractionCatalogue } from '../model/drug-interaction.ts'
import type { ActiveIngredientId } from '../model/identifiers.ts'

export interface SevereConflict {
  readonly one: ActiveIngredientId
  readonly other: ActiveIngredientId
}

export class SevereInteractionPolicy {
  private constructor(private readonly catalogue: DrugInteractionCatalogue) {}

  static over(catalogue: DrugInteractionCatalogue): SevereInteractionPolicy {
    return new SevereInteractionPolicy(catalogue)
  }

  /**
   * O primeiro par severamente interagente do conjunto, ou `null`.
   *
   * "O primeiro" e não "todos" porque a tabela de conformidade pede UM código
   * de erro, e porque cada caso de recusa dela viola exatamente uma regra. A
   * varredura é determinística — ordem dos itens como foram prescritos — para
   * que dois executores produzam a mesma resposta.
   */
  firstSevereConflict(ingredients: readonly ActiveIngredientId[]): SevereConflict | null {
    for (let left = 0; left < ingredients.length; left += 1) {
      for (let right = left + 1; right < ingredients.length; right += 1) {
        const one = ingredients[left]
        const other = ingredients[right]
        if (one === undefined || other === undefined) continue
        if (this.catalogue.severityBetween(one, other) === 'severe') {
          return { one, other }
        }
      }
    }
    return null
  }
}
