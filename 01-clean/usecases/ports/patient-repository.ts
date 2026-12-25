import type { Patient, PatientId } from '../../entities/patient.ts'

/**
 * *Port* de saída. A INTERFACE mora aqui, com quem a usa; a implementação mora
 * fora, em `adapters/`. É essa inversão que faz a seta do grafo apontar para
 * dentro mesmo com o fluxo de controle indo para fora.
 *
 * POR QUE `Promise` COM UM REPOSITÓRIO EM MEMÓRIA, que não precisa: porque a
 * assinatura da *port* é o contrato que a troca de infraestrutura tem de
 * respeitar. Uma *port* síncrona obrigaria a camada de casos de uso a mudar no
 * dia em que a implementação virar Postgres — e aí a medição
 * `infraSwap.outsideInfraFilesChanged` contaria um número que fala da
 * assinatura escolhida aqui, não da arquitetura.
 */
export interface PatientRepository {
  findById(id: PatientId): Promise<Patient | null>
}
