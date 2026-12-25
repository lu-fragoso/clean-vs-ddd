import type { PrescriptionAuthorizationView } from '../../usecases/find-prescription-authorization.ts'
import type { PrescriptionOutcome } from '../../usecases/outcome.ts'

/**
 * O *presenter*: traduz o desfecho do caso de uso para o que o protocolo
 * entende. É aqui, e só aqui, que um código de domínio vira um número de status
 * HTTP.
 *
 * 422 e não 400 para a recusa clínica: a requisição está bem formada e foi
 * compreendida; o que ela pede é que é inválido. 400 fica para o corpo
 * malformado, que o caso de uso nunca chega a ver.
 */
export const HTTP_CREATED = 201
export const HTTP_OK = 200
export const HTTP_BAD_REQUEST = 400
export const HTTP_NOT_FOUND = 404
export const HTTP_UNPROCESSABLE = 422

export interface HttpPayload {
  readonly status: number
  readonly body: unknown
}

export function presentOutcome(outcome: PrescriptionOutcome): HttpPayload {
  if (outcome.outcome === 'accepted') {
    return {
      status: HTTP_CREATED,
      body: {
        outcome: 'accepted',
        prescriptionId: outcome.prescriptionId,
        issuedOn: outcome.issuedOn,
        itemCount: outcome.itemCount,
      },
    }
  }
  return {
    status: HTTP_UNPROCESSABLE,
    body: { outcome: 'rejected', code: outcome.code, detail: outcome.detail },
  }
}

/**
 * A rota de leitura da mudança #1.
 *
 * 200 com `authorization: null` quando a prescrição existe e ninguém a
 * autorizou — e NÃO 404. "Não há autorização" é uma resposta sobre um
 * recurso que existe; 404 é sobre um recurso que não existe, e confundir os
 * dois faria o cliente não conseguir distinguir "prescrição inexistente" de
 * "prescrição sem segundo prescritor".
 */
export function presentAuthorization(view: PrescriptionAuthorizationView): HttpPayload {
  return {
    status: HTTP_OK,
    body: { prescriptionId: view.prescriptionId, authorization: view.authorization },
  }
}

export function presentMalformedRequest(message: string): HttpPayload {
  return { status: HTTP_BAD_REQUEST, body: { outcome: 'error', error: 'BAD_REQUEST', message } }
}

export function presentUnknownReference(message: string): HttpPayload {
  return { status: HTTP_NOT_FOUND, body: { outcome: 'error', error: 'NOT_FOUND', message } }
}
