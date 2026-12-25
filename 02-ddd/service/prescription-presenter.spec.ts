// A tradução de erro da borda, testada como função pura.
//
// Ela existe porque a verificação por `curl` desta task encontrou um **500**
// onde devia haver um 400: `POST /prescriptions` com corpo `{}` fazia o
// `.map` de `items` lançar `TypeError`, e a borda transformava um pedido
// malformado em defeito de servidor. Os guardas de forma entraram em
// `identifiers.ts`, em `dosage.ts` e no montador de contexto; este arquivo é o
// que impede a regressão de voltar sem ninguém ver, porque `curl` não roda no
// CI e este teste roda.
//
// As três famílias de erro e os três números, escritos por extenso:
//   PrescriptionRejected → 422, recusa clínica de um pedido bem formado;
//   UnknownReference     → 404, o pedido aponta para o que não existe;
//   InvariantViolation   → 400, o pedido não é um pedido.
// Qualquer outra coisa SOBE: a borda não tem o direito de transformar um
// defeito em 4xx e fazer o cliente achar que a culpa é do pedido dele.
import { describe, expect, it } from 'vitest'
import { HttpException } from '@nestjs/common'
import { InvariantViolation } from '../domain/errors/invariant-violation.ts'
import { PrescriptionRejected } from '../domain/errors/prescription-rejected.ts'
import { ActiveIngredientId, PatientId } from '../domain/model/identifiers.ts'
import { UnknownReference } from '../application/unknown-reference.ts'
import {
  presentAuthorization,
  presentFailure,
  presentIssuedPrescription,
} from './prescription-presenter.ts'

function statusAndBodyOf(error: unknown): { status: number; body: unknown } {
  try {
    presentFailure(error)
  } catch (thrown) {
    if (thrown instanceof HttpException) {
      return { status: thrown.getStatus(), body: thrown.getResponse() }
    }
    throw thrown
  }
  throw new Error('presentFailure returned instead of throwing')
}

describe('presenting a failure as HTTP', () => {
  it('turns a clinical rejection into 422 with its code', () => {
    const { status, body } = statusAndBodyOf(
      PrescriptionRejected.allergyConflict(ActiveIngredientId.of('amoxicillin')),
    )
    expect(status).toBe(422)
    expect(body).toMatchObject({ outcome: 'rejected', code: 'ALLERGY_CONFLICT' })
  })

  it('turns an unknown reference into 404 and never into one of the seven codes', () => {
    const { status, body } = statusAndBodyOf(UnknownReference.patient('pat-nobody'))
    expect(status).toBe(404)
    expect(body).toMatchObject({ outcome: 'unknownReference', kind: 'patient' })
    expect(JSON.stringify(body)).not.toMatch(/ALLERGY_CONFLICT|DRUG_INTERACTION/)
  })

  it('turns an unknown PRESCRIPTION into 404, which is the rota nova of change #1', () => {
    const { status, body } = statusAndBodyOf(UnknownReference.prescription('presc-9999'))
    expect(status).toBe(404)
    expect(body).toMatchObject({ outcome: 'unknownReference', kind: 'prescription' })
  })

  it('carries the new domain code across the edge without translating it', () => {
    const { status, body } = statusAndBodyOf(
      PrescriptionRejected.secondPrescriberAuthorizationRequired('no second prescriber'),
    )
    expect(status).toBe(422)
    expect(body).toMatchObject({ code: 'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED' })
  })

  it('turns a malformed request into 400, including a blank identifier', () => {
    expect(statusAndBodyOf(new InvariantViolation('a dose of 0 is not a dose')).status).toBe(400)

    // `InvalidIdentifier` herda de `InvariantViolation` justamente para cair
    // neste mesmo ramo. Se alguém quebrar a herança, este teste acusa.
    let invalidIdentifier: unknown
    try {
      PatientId.of('')
    } catch (error) {
      invalidIdentifier = error
    }
    expect(statusAndBodyOf(invalidIdentifier).status).toBe(400)
  })

  it('lets anything else through untouched', () => {
    const defect = new TypeError('cannot read properties of undefined')
    expect(() => presentFailure(defect)).toThrow(defect)
  })
})

describe('presenting the authorization of a prescription', () => {
  it('carries who authorized it and when', () => {
    expect(
      presentAuthorization({
        prescriptionId: 'presc-0001',
        authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
      }),
    ).toEqual({
      prescriptionId: 'presc-0001',
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })
  })

  it('answers null for a prescription nobody authorized, and that is not a 404', () => {
    // "Não há autorização" é uma resposta sobre um recurso que EXISTE. Um
    // 404 aqui deixaria o cliente sem como distinguir isso de "a prescrição
    // não existe" — que é o 404 legítimo, testado acima.
    expect(
      presentAuthorization({ prescriptionId: 'presc-0002', authorization: null }),
    ).toEqual({ prescriptionId: 'presc-0002', authorization: null })
  })
})

describe('presenting an issued prescription', () => {
  it('carries the identity the conformance table discards', () => {
    expect(
      presentIssuedPrescription({
        prescriptionId: 'presc-0001',
        issuedOn: '2026-03-01',
        itemCount: 1,
        renewedFrom: null,
      }),
    ).toEqual({
      prescriptionId: 'presc-0001',
      issuedOn: '2026-03-01',
      itemCount: 1,
      renewedFrom: null,
    })
  })
})
