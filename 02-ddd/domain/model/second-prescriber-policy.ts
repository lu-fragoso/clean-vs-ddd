// O limiar de R7, como objeto de valor — irmão de `RenewalPolicy`.
//
// O NÚMERO É DADO. Ele está em `fixtures/seed.json`, em
// `policy.secondPrescriberAuthorizationAboveDays`, porque é o controle
// metodológico que as duas arquiteturas compartilham. O que mora aqui não é o
// número: é a comparação que se faz com ele e a fronteira exata dela.
//
// "Ultrapassa 30" é `> 30`, nunca `>= 30`. Trinta dias exatos não exigem
// segundo prescritor; trinta e um exigem. A frase está escrita no glossário e
// a comparação está escrita uma vez só, aqui, porque uma comparação de datas
// repetida é uma chance de escrever `>=` numa das cópias.
//
// ESTA CLASSE NÃO DECIDE E NÃO LANÇA, e isso é deliberado — é a mesma divisão
// que `SevereInteractionPolicy` já faz: ela responde QUAL item exige o segundo
// prescritor, e quem transforma essa resposta numa recusa é o agregado
// `Prescription`. A invariante continua na fronteira do agregado; o que foi
// extraído foi a comparação, não a decisão.
//
// NÃO É REPOSITÓRIO E NÃO TEM UM. A disciplina deste lado é um repositório por
// raiz de agregado, e uma política de configuração não é raiz de agregado
// nenhuma: ela é injetada como valor pela fábrica do módulo.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { PrescriptionItem } from './prescription-item.ts'

export class SecondPrescriberPolicy {
  private constructor(readonly aboveDurationDays: number) {}

  static aboveDays(aboveDurationDays: number): SecondPrescriberPolicy {
    if (!Number.isInteger(aboveDurationDays) || aboveDurationDays < 1) {
      throw new InvariantViolation(
        `a threshold of ${aboveDurationDays} days is not a threshold`,
      )
    }
    return new SecondPrescriberPolicy(aboveDurationDays)
  }

  /**
   * As duas condições de R7 sobre um item, juntas: controlado E acima do
   * limiar. Separá-las em dois predicados públicos convidaria quem as
   * consome a aplicar uma e esquecer a outra.
   */
  requiresSecondPrescriber(item: PrescriptionItem): boolean {
    return item.isControlled && item.dosage.durationDays > this.aboveDurationDays
  }

  /**
   * O primeiro item do conjunto que exige segundo prescritor, ou `null`.
   *
   * "O primeiro" e não "todos" porque a tabela de conformidade pede UM código
   * por recusa, e a varredura é na ordem em que os itens foram prescritos,
   * para que dois executores produzam a mesma resposta.
   */
  firstItemRequiringSecondPrescriber(
    items: readonly PrescriptionItem[],
  ): PrescriptionItem | null {
    return items.find((item) => this.requiresSecondPrescriber(item)) ?? null
  }
}
