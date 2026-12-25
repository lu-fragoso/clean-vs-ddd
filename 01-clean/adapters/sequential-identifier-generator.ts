import type { PrescriptionId } from '../entities/prescription.ts'
import type { IdentifierGenerator } from '../usecases/ports/identifier-generator.ts'

/**
 * Uma sequência, e não um UUID.
 *
 * `Math.random()` e `crypto.randomUUID()` estão proibidos em qualquer caminho
 * que produza artefato versionado: duas execuções de `yarn medir` têm de
 * produzir `medicao/results.json` byte a byte idêntico, e a tabela de
 * conformidade roda em todo CI. Uma sequência começando em 1 dá identidade
 * suficiente e é reproduzível.
 */
export class SequentialIdentifierGenerator implements IdentifierGenerator {
  private issued = 0

  constructor(private readonly prefix = 'presc') {}

  async nextPrescriptionId(): Promise<PrescriptionId> {
    this.issued += 1
    return `${this.prefix}-${String(this.issued).padStart(4, '0')}`
  }
}
