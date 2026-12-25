import { UnknownReferenceError } from './errors.ts'
import type { PrescriptionId } from '../entities/prescription.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'

/**
 * A autorização de uma prescrição já emitida, em tipos primitivos.
 *
 * Primitivos e não a entidade, pelo mesmo motivo que os comandos de entrada
 * são: o modelo que atravessa a fronteira de um caso de uso não deve ser uma
 * entidade. Se este caso de uso devolvesse `SecondPrescriberAuthorization`, a
 * borda HTTP passaria a conhecer o formato interno do domínio.
 */
export interface PrescriptionAuthorizationView {
  readonly prescriptionId: PrescriptionId
  /** `null` quando a prescrição existe e ninguém a autorizou. */
  readonly authorization: {
    readonly authorizedBy: string
    readonly authorizedOn: string
  } | null
}

/**
 * O caso de uso do ENDPOINT NOVO da mudança #1.
 *
 * Ele existe para que o dado novo seja OBSERVÁVEL. Sem um caminho de leitura,
 * "a autorização é dado persistido" seria uma afirmação que nenhum teste
 * consegue derrubar: a regra passaria igual se a autorização fosse validada e
 * jogada fora. O `GET` prova que ela foi guardada junto com a prescrição.
 *
 * Ele lê pela MESMA *port* que a emissão escreve — não há *port* nova. É o que
 * se espera de um anel em que a interface pertence a quem a usa: a pergunta
 * nova coube na porta que já existia.
 */
export class FindPrescriptionAuthorizationUseCase {
  constructor(private readonly prescriptions: PrescriptionRepository) {}

  async execute(prescriptionId: PrescriptionId): Promise<PrescriptionAuthorizationView> {
    const prescription = await this.prescriptions.findById(prescriptionId)
    if (prescription === null) {
      throw new UnknownReferenceError('prescription', prescriptionId)
    }

    const authorization = prescription.authorization
    return {
      prescriptionId: prescription.id,
      authorization:
        authorization === null
          ? null
          : {
              authorizedBy: authorization.authorizedBy,
              authorizedOn: authorization.authorizedOn.toIso(),
            },
    }
  }
}
