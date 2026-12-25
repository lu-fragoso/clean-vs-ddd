// A tradução do domínio para HTTP, e ela mora na borda de propósito.
//
// Nenhum dos três erros que chegam aqui conhece HTTP, e é essa a questão: o
// agregado lança `PrescriptionRejected` com um dos seis códigos do glossário, a
// aplicação lança `UnknownReference` quando o comando aponta para o que não
// existe, e os objetos de valor lançam `InvariantViolation` quando o pedido é
// malformado. Qual número HTTP cada um vira é decisão de protocolo, e protocolo
// é assunto da borda.
//
//   PrescriptionRejected → 422. O pedido foi entendido e recusado por uma regra
//                          clínica. É a semântica de "unprocessable entity".
//   UnknownReference     → 404. O pedido aponta para algo que não existe.
//   InvariantViolation   → 400. O pedido não é um pedido.
//
// A fachada de conformidade NÃO passa por aqui: ela fala desfecho e código, não
// status HTTP. As duas bordas chamam o mesmo serviço de aplicação, e essa é a
// razão de o mapeamento estar separado dele.
import { HttpException, HttpStatus } from '@nestjs/common'
import { InvariantViolation } from '../domain/errors/invariant-violation.ts'
import { PrescriptionRejected } from '../domain/errors/prescription-rejected.ts'
import { UnknownReference } from '../application/unknown-reference.ts'
import type {
  PrescriptionAuthorization,
  PrescriptionIssued,
} from '../application/prescription-commands.ts'

export interface PrescriptionResource {
  readonly prescriptionId: string
  readonly issuedOn: string
  readonly itemCount: number
  readonly renewedFrom: string | null
}

export interface PrescriptionAuthorizationResource {
  readonly prescriptionId: string
  readonly authorization: {
    readonly authorizedBy: string
    readonly authorizedOn: string
  } | null
}

export function presentIssuedPrescription(issued: PrescriptionIssued): PrescriptionResource {
  return {
    prescriptionId: issued.prescriptionId,
    issuedOn: issued.issuedOn,
    itemCount: issued.itemCount,
    renewedFrom: issued.renewedFrom,
  }
}

/**
 * O recurso da ROTA NOVA da mudança #1.
 *
 * `authorization: null` com status 200 quando a prescrição existe e ninguém a
 * autorizou — e NÃO 404. "Não há autorização" é uma resposta sobre um
 * recurso que existe; 404 é sobre um recurso que não existe, e confundir os
 * dois deixaria o cliente sem como distinguir "prescrição inexistente" de
 * "prescrição sem segundo prescritor".
 */
export function presentAuthorization(
  authorization: PrescriptionAuthorization,
): PrescriptionAuthorizationResource {
  return {
    prescriptionId: authorization.prescriptionId,
    authorization: authorization.authorization,
  }
}

/**
 * Traduz o erro e relança. Um erro que não for um dos três sobe intacto: a
 * borda não tem o direito de transformar um defeito em 4xx e fazer o cliente
 * achar que a culpa é do pedido dele.
 */
export function presentFailure(error: unknown): never {
  if (PrescriptionRejected.is(error)) {
    throw new HttpException(
      { outcome: 'rejected', code: error.code, message: error.message },
      HttpStatus.UNPROCESSABLE_ENTITY,
    )
  }
  if (UnknownReference.is(error)) {
    throw new HttpException(
      { outcome: 'unknownReference', kind: error.kind, references: error.references },
      HttpStatus.NOT_FOUND,
    )
  }
  if (error instanceof InvariantViolation) {
    throw new HttpException(
      { outcome: 'malformed', message: error.message },
      HttpStatus.BAD_REQUEST,
    )
  }
  throw error
}
