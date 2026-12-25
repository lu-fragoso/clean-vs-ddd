// A autorização de um segundo prescritor — o conceito novo da mudança #1.
//
// Ela é um OBJETO DE VALOR e mora em `entities/` porque "quem autoriza não pode
// ser quem prescreve" continua verdadeiro num sistema sem HTTP, sem banco e sem
// caso de uso. É regra de empresa, e o centro dos círculos não importa nada:
// nem outra camada, nem pacote de `node_modules`.
//
// NENHUM RELÓGIO. `authorizedOn` entra como parâmetro do comando, em
// `YYYY-MM-DD`, exatamente como `issuedOn` e `renewedOn`. Uma autorização que
// se datasse sozinha faria a tabela de conformidade produzir bytes diferentes a
// cada execução.
//
// `authorizedOn` é guardado e NÃO é comparado com nada hoje. Isso é deliberado
// e está dito aqui para não parecer esquecimento: `docs/mudanca-planejada.md`
// pede "o `practitionerId` de quem autoriza e a data da autorização" como dado
// persistido, e não pede nenhuma janela de validade para ela. Inventar uma
// seria acrescentar requisito depois de o envelope ter sido aberto.
import type { PractitionerId } from './practitioner.ts'
import type { PrescriptionDate } from './prescription-date.ts'

export class SecondPrescriberAuthorization {
  constructor(
    readonly authorizedBy: PractitionerId,
    readonly authorizedOn: PrescriptionDate,
  ) {}

  /**
   * Um segundo prescritor que é o mesmo prescritor não é um segundo
   * prescritor. É a cláusula literal da mudança #1, e ela mora aqui em vez de
   * num `if` do caso de uso porque é sobre o que a autorização É.
   */
  comesFromSomeoneOtherThan(prescriber: PractitionerId): boolean {
    return this.authorizedBy !== prescriber
  }
}
