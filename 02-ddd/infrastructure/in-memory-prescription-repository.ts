// O repositório da raiz de agregado `Prescription`, em memória.
//
// A IDENTIDADE É UMA SEQUÊNCIA, e não um UUID, e a razão é uma restrição global
// deste repositório: nada que produza artefato versionado pode usar
// `Math.random()` nem relógio. Um UUID faria a resposta HTTP mudar a cada
// execução, e no dia em que um número desses encostar num arquivo guardado por
// `git diff --exit-code` o guarda morre — é a mesma lição que o plano do
// WebSocket chama de "o problema do tempo".
//
// A sequência começa em 1 a cada instância. Cada processo e cada caso de teste
// que monta o seu próprio contêiner vê `presc-0001` em diante, e isso é o que
// torna a verificação por `curl` reprodutível: quem subir o serviço e emitir a
// primeira prescrição vê exatamente o mesmo id que está colado no relatório.
//
// BURACOS NA SEQUÊNCIA SÃO ESPERADOS. A identidade é alocada ANTES de o
// agregado se validar — identidade antecipada, ver `prescription.ts` —, então
// uma emissão recusada consome um número. É visível e é barato; o contrário
// seria construir a entidade sem identidade.
import { PrescriptionId } from '../domain/model/identifiers.ts'
import type { Prescription } from '../domain/model/prescription.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'

export class InMemoryPrescriptionRepository implements PrescriptionRepository {
  private readonly stored = new Map<string, Prescription>()
  private sequence = 0

  async nextIdentity(): Promise<PrescriptionId> {
    this.sequence += 1
    return PrescriptionId.of(`presc-${String(this.sequence).padStart(4, '0')}`)
  }

  async save(prescription: Prescription): Promise<void> {
    this.stored.set(prescription.id, prescription)
  }

  async findById(id: PrescriptionId): Promise<Prescription | null> {
    return this.stored.get(id) ?? null
  }

  /** Quantas prescrições estão guardadas. Usado pelos testes da borda. */
  get size(): number {
    return this.stored.size
  }
}
