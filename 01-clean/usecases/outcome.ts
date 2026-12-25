import type { PrescriptionId } from '../entities/prescription.ts'
import type { RuleViolationCode } from '../entities/rule-violation.ts'

/**
 * O resultado de um caso de uso, como DADO e não como exceção.
 *
 * Uma prescrição recusada por R1 não é um erro do programa: é um desfecho
 * previsto do negócio, e tratá-la como exceção faria o fluxo normal do domínio
 * passar pelo mecanismo que a linguagem reserva para o anormal. Exceção neste
 * repositório fica para o que de fato é anormal — ver `errors.ts`.
 */
export interface AcceptedPrescription {
  readonly outcome: 'accepted'
  readonly prescriptionId: PrescriptionId
  readonly issuedOn: string
  readonly itemCount: number
}

export interface RejectedPrescription {
  readonly outcome: 'rejected'
  readonly code: RuleViolationCode
  readonly detail: string
}

export type PrescriptionOutcome = AcceptedPrescription | RejectedPrescription
