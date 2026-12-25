// O repositório da raiz de agregado `Medication`.
//
// `findAllByIds` existe por uma razão de domínio e não de desempenho: montar o
// contexto de prescrição é UMA pergunta — "estes medicamentos" —, e quebrá-la
// em N chamadas faria a camada de aplicação iterar sobre identidades, que é
// trabalho de quem guarda e não de quem orquestra.
//
// Ele devolve o que encontrou, sem lacuna e sem `null` no meio. Quem compara o
// que pediu com o que veio é a aplicação, que é quem sabe o que fazer com uma
// referência inexistente.
import type { Medication } from '../model/medication.ts'
import type { MedicationId } from '../model/identifiers.ts'

export interface MedicationRepository {
  findAllByIds(ids: readonly MedicationId[]): Promise<readonly Medication[]>
}
