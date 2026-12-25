// A autorização de um segundo prescritor: o conceito novo da mudança #1.
//
// É OBJETO DE VALOR e não entidade, e a distinção não é de estilo. Ela não tem
// identidade própria — duas autorizações do mesmo profissional na mesma data
// são a mesma autorização —, é imutável, e só existe dentro de uma prescrição.
// Pela mesma disciplina que mantém `PrescriptionItem` sem repositório, ela não
// tem um: entra e sai da persistência junto com a raiz do agregado, que é o que
// "fronteira do agregado" significa do lado de lá.
//
// O PAR PESSOA/PAPEL FINALMENTE PAGA. `Practitioner` é a pessoa e `prescriber`
// é o papel que ela exerce numa prescrição; aqui aparece um segundo papel —
// quem autoriza — exercido por outra pessoa. O glossário antecipava isso desde
// o baseline, e esta classe é onde o conceito passa a ter onde morar.
//
// NENHUM RELÓGIO. `authorizedOn` é parâmetro do comando, como `issuedOn` e
// `renewedOn`. Ela é guardada e não é comparada com nada: o texto da mudança
// pede a data como dado persistido e não pede janela de validade para ela, e
// inventar uma seria acrescentar requisito depois de o envelope ter sido
// aberto.
import { InvariantViolation } from '../errors/invariant-violation.ts'
import type { PractitionerId } from './identifiers.ts'
import type { PrescriptionDate } from './prescription-date.ts'

export interface SecondPrescriberAuthorizationAttributes {
  readonly authorizedBy: PractitionerId
  readonly authorizedOn: PrescriptionDate
}

export class SecondPrescriberAuthorization {
  private constructor(
    readonly authorizedBy: PractitionerId,
    readonly authorizedOn: PrescriptionDate,
  ) {}

  static given(
    attributes: SecondPrescriberAuthorizationAttributes,
  ): SecondPrescriberAuthorization {
    // Guarda de FORMA antes de guarda de valor, pelo mesmo motivo que
    // `Dosage.of` tem um: a borda REST recebe JSON, e um corpo com
    // `authorization: {}` chega aqui com campos indefinidos por baixo de um
    // tipo que promete objetos. Sem isto, um pedido malformado vira 500.
    if (attributes === null || typeof attributes !== 'object') {
      throw new InvariantViolation('an authorization without a practitioner is not an authorization')
    }
    if (attributes.authorizedOn === undefined || attributes.authorizedBy === undefined) {
      throw new InvariantViolation(
        'an authorization needs both who authorized it and the day it was given',
      )
    }
    return new SecondPrescriberAuthorization(attributes.authorizedBy, attributes.authorizedOn)
  }

  /**
   * Um segundo prescritor que é o primeiro prescritor não é um segundo
   * prescritor. É cláusula literal da mudança #1, e ela mora aqui — no objeto
   * de valor que sabe quem autorizou — em vez de num `if` do serviço de
   * aplicação.
   */
  isFrom(someoneElseThan: PractitionerId): boolean {
    return this.authorizedBy !== someoneElseThan
  }

  equals(other: SecondPrescriberAuthorization): boolean {
    return (
      this.authorizedBy === other.authorizedBy && this.authorizedOn.equals(other.authorizedOn)
    )
  }
}
