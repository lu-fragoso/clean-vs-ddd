import type { Prescription, PrescriptionId } from '../../entities/prescription.ts'

/**
 * A única *port* que ESCREVE, e portanto a que a Task 5 troca por Postgres. O
 * resto do repositório não deve mudar uma linha quando isso acontecer — é
 * exatamente essa a previsão que `infraSwap.outsideInfraFilesChanged` mede, e a
 * ressalva registrada no plano é que zero nos dois lados é confirmação, não
 * descoberta.
 */
export interface PrescriptionRepository {
  save(prescription: Prescription): Promise<void>
  findById(id: PrescriptionId): Promise<Prescription | null>
}
