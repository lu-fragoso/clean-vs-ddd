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

export interface IssuePrescriptionCommand {
  readonly patientId: PatientId
  readonly prescribedBy: PractitionerId
  readonly issuedOn: string
  readonly items: readonly PrescriptionItemInput[]
}

export interface RenewPrescriptionCommand {
  readonly renewedOn: string
  readonly original: IssuePrescriptionCommand
}
