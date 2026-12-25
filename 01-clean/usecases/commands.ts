import type { MedicationId } from '../entities/medication.ts'
import type { PatientId } from '../entities/patient.ts'
import type { PractitionerId } from '../entities/practitioner.ts'

/**
 * Os comandos de entrada dos casos de uso.
 *
 * São ESTRUTURAS DE DADOS SIMPLES, de tipos primitivos, e isso é deliberado: o
 * modelo de requisição que atravessa a fronteira de um caso de uso não deve ser
 * uma entidade. Se o controller recebesse e devolvesse `Prescription`, a borda
 * HTTP passaria a conhecer o formato interno do domínio e qualquer mudança no
 * domínio viraria mudança na borda.
 *
 * As datas chegam como `YYYY-MM-DD` e viram `PrescriptionDate` aqui dentro —
 * nunca lidas de relógio.
 */
export interface DosageInput {
  readonly amount: number
  readonly unit: string
  readonly frequencyPerDay: number
  readonly durationDays: number
}

export interface PrescriptionItemInput {
  readonly medicationId: MedicationId
  readonly dosage: DosageInput
}

/**
 * A autorização de um segundo prescritor, como ela chega da borda: tipos
 * primitivos, com a data em `YYYY-MM-DD`. Vira
 * `SecondPrescriberAuthorization` no assembler, nunca antes.
 */
export interface SecondPrescriberAuthorizationInput {
  readonly authorizedBy: PractitionerId
  readonly authorizedOn: string
}

export interface IssuePrescriptionCommand {
  readonly patientId: PatientId
  readonly prescribedBy: PractitionerId
  readonly issuedOn: string
  readonly items: readonly PrescriptionItemInput[]
  /**
   * O dado novo da mudança #1. Ausente na imensa maioria das prescrições, e
   * por isso opcional: só medicamento controlado acima do limiar de duração
   * precisa dele.
   */
  readonly authorization?: SecondPrescriberAuthorizationInput
}

export interface RenewPrescriptionCommand {
  readonly renewedOn: string
  readonly original: IssuePrescriptionCommand
}
