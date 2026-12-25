// Serviço de aplicação: ler a autorização guardada com uma prescrição.
//
// É o caso de uso do ENDPOINT NOVO da mudança #1, e ele existe para que o dado
// novo seja OBSERVÁVEL. Sem um caminho de leitura, "a autorização é dado
// persistido" seria uma afirmação que nenhum teste consegue derrubar: R7
// passaria igual se a autorização fosse validada e jogada fora. O `GET` prova
// que ela atravessou o `save`.
//
// Ele usa a MESMA interface de repositório que a emissão usa — não há
// repositório novo e não há método novo. É o que se espera quando a interface
// pertence ao domínio: a pergunta nova coube no `findById` que já existia, e a
// Task 5 continua trocando uma implementação só.
//
// Ele é THIN como os outros dois: busca, traduz para tipos primitivos, devolve.
// Nenhuma das sete regras é avaliada aqui, porque ler não é prescrever.
import { UnknownReference } from './unknown-reference.ts'
import { PrescriptionId } from '../domain/model/identifiers.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'
import type { PrescriptionAuthorization } from './prescription-commands.ts'

export class FindPrescriptionAuthorizationService {
  constructor(private readonly prescriptions: PrescriptionRepository) {}

  async execute(rawPrescriptionId: string): Promise<PrescriptionAuthorization> {
    const prescriptionId = PrescriptionId.of(rawPrescriptionId)
    const prescription = await this.prescriptions.findById(prescriptionId)
    if (prescription === null) throw UnknownReference.prescription(rawPrescriptionId)

    const authorization = prescription.authorization
    return {
      prescriptionId: prescription.id,
      authorization:
        authorization === null
          ? null
          : {
              authorizedBy: authorization.authorizedBy,
              authorizedOn: authorization.authorizedOn.toString(),
            },
    }
  }
}
