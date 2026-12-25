// O repositório da raiz de agregado `Prescription`.
//
// A INTERFACE MORA NO DOMÍNIO e a implementação mora na infraestrutura. É isso
// que a "ignorância de persistência" quer dizer de forma verificável: o modelo
// declara do que precisa, e `.dependency-cruiser.js` quebra o build se ele
// olhar para quem atende. O `ddd-domain-is-ignorant` é essa frase executável.
//
// UM REPOSITÓRIO POR RAIZ DE AGREGADO, e não um por tabela. `PrescriptionItem`
// não tem repositório porque não é raiz: ele entra e sai do banco junto com a
// prescrição, que é o que "fronteira do agregado" significa do lado da
// persistência.
//
// TODAS AS ASSINATURAS DEVOLVEM `Promise`, inclusive na implementação em
// memória, que responderia síncrona sem nenhum custo. A razão é a da Task 5: a
// coisa que se troca neste repositório é a persistência, e uma interface
// síncrona obrigaria a mudar toda a camada de aplicação no dia em que o
// Postgres entrar — a troca mediria o custo de uma decisão de assinatura em vez
// do custo da troca.
import type { Prescription } from '../model/prescription.ts'
import type { PrescriptionId } from '../model/identifiers.ts'

export interface PrescriptionRepository {
  /**
   * A próxima identidade, alocada pelo repositório.
   *
   * É o padrão de identidade antecipada: o agregado recebe a sua identidade
   * pronta, porque uma entidade sem identidade não é uma entidade. Quem a gera
   * é a persistência, que é quem sabe o que é único no seu próprio mundo — e é
   * por isso que isto é uma `Promise` mesmo em memória: uma sequência do
   * Postgres é uma ida ao banco.
   */
  nextIdentity(): Promise<PrescriptionId>

  save(prescription: Prescription): Promise<void>

  findById(id: PrescriptionId): Promise<Prescription | null>
}
