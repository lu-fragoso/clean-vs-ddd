// Profissional: raiz de agregado, com repositório próprio.
//
// `Practitioner` é a PESSOA; `prescriber` é o PAPEL que ela exerce numa
// prescrição (`prescribedBy`). O glossário registra o par e explica por que ele
// importa: a mudança #1 introduz um segundo prescritor que autoriza sem
// prescrever, e sem separar pessoa de papel esse conceito não tem onde morar.
import type { Crm } from './crm.ts'
import type { PractitionerId } from './identifiers.ts'

export interface PractitionerAttributes {
  readonly id: PractitionerId
  readonly name: string
  readonly crm: Crm
  readonly controlledLicense: boolean
}

export class Practitioner {
  private constructor(
    readonly id: PractitionerId,
    readonly name: string,
    readonly crm: Crm,
    private readonly controlledLicense: boolean,
  ) {}

  static register(attributes: PractitionerAttributes): Practitioner {
    return new Practitioner(
      attributes.id,
      attributes.name,
      attributes.crm,
      attributes.controlledLicense,
    )
  }

  /** R4: medicamento controlado exige licença para controlados. */
  mayPrescribeControlledMedication(): boolean {
    return this.controlledLicense
  }
}
