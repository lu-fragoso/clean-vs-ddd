import type { DrugInteractionIndex } from '../../entities/drug-interaction.ts'

/**
 * A *port* devolve o ÍNDICE montado, e não a lista crua de interações, porque
 * montar o índice é trabalho do adaptador que conhece a forma do dado — e
 * porque o limiar que faz uma interação recusar é política do seed, que a
 * camada de casos de uso não tem motivo para conhecer.
 */
export interface DrugInteractionRepository {
  index(): Promise<DrugInteractionIndex>
}
