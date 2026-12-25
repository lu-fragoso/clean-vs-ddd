import type { Crm } from './crm.ts'

export type PractitionerId = string

/**
 * A PESSOA. `prescriber` é o PAPEL que ela exerce numa prescrição específica —
 * o campo `Prescription.prescriber`. `docs/linguagem-ubiqua.md` registra o par
 * `Prescritor`/`prescriber`/`Practitioner` e o motivo de ele existir.
 */
export class Practitioner {
  constructor(
    readonly id: PractitionerId,
    readonly name: string,
    readonly crm: Crm,
    private readonly controlledLicense: boolean,
  ) {}

  /** O predicado de R4. */
  canPrescribeControlled(): boolean {
    return this.controlledLicense
  }
}
