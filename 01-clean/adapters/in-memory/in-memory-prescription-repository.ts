import type { Prescription, PrescriptionId } from '../../entities/prescription.ts'
import type { PrescriptionRepository } from '../../usecases/ports/prescription-repository.ts'

/**
 * A persistência padrão do repositório é memória. O Postgres existe por UM
 * motivo — ser a coisa que se troca na Task 5 — e é essa troca que a métrica
 * `infraSwap` mede.
 */
export class InMemoryPrescriptionRepository implements PrescriptionRepository {
  private readonly saved = new Map<PrescriptionId, Prescription>()

  async save(prescription: Prescription): Promise<void> {
    this.saved.set(prescription.id, prescription)
  }

  async findById(id: PrescriptionId): Promise<Prescription | null> {
    return this.saved.get(id) ?? null
  }

  /** Só para teste e para a verificação HTTP; não faz parte da *port*. */
  count(): number {
    return this.saved.size
  }
}
