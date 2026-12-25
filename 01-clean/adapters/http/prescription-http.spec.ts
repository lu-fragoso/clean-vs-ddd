// A borda, testada como o que ela é: tradução de formato.
//
// Nenhuma asserção aqui fala de regra clínica, porque a borda não conhece
// nenhuma. O que se verifica é que um corpo malformado nunca chega ao caso de
// uso e que cada desfecho vira o status que lhe corresponde.
import { describe, expect, it } from 'vitest'
import {
  HTTP_BAD_REQUEST,
  HTTP_CREATED,
  HTTP_NOT_FOUND,
  HTTP_UNPROCESSABLE,
  presentMalformedRequest,
  presentOutcome,
  presentUnknownReference,
} from './prescription-presenter.ts'
import { MalformedRequestError, toIssueCommand, toRenewCommand } from './prescription-request.ts'

const VALID_BODY = {
  patientId: 'pat-bruno',
  prescribedBy: 'prac-silva',
  issuedOn: '2026-03-01',
  items: [
    {
      medicationId: 'med-metformin-850',
      dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
    },
  ],
}

describe('reading an issue request', () => {
  it('turns a well-formed body into the command the use case expects', () => {
    expect(toIssueCommand(VALID_BODY)).toEqual(VALID_BODY)
  })

  it('refuses a body that is not an object', () => {
    expect(() => toIssueCommand(null)).toThrow(MalformedRequestError)
    expect(() => toIssueCommand('prescription')).toThrow(MalformedRequestError)
    expect(() => toIssueCommand([VALID_BODY])).toThrow(MalformedRequestError)
  })

  it('refuses a body with no items, which no prescription can have', () => {
    expect(() => toIssueCommand({ ...VALID_BODY, items: [] })).toThrow(MalformedRequestError)
    expect(() => toIssueCommand({ ...VALID_BODY, items: 'none' })).toThrow(MalformedRequestError)
  })

  it('carries the substitution refusal reason through, and only as a string', () => {
    // A borda transporta e não julga: se o texto serve é R10 quem decide, no
    // anel de dentro. O que ela recusa é FORMATO — um número no lugar do texto
    // é 400, nunca um código clínico.
    expect(
      toIssueCommand({
        ...VALID_BODY,
        items: [{ ...VALID_BODY.items[0], substitutionRefusalReason: 'brand change refused' }],
      }).items[0]?.substitutionRefusalReason,
    ).toBe('brand change refused')

    // Vazio e só-espaços ATRAVESSAM: são strings, e portanto formato certo.
    // Recusá-los aqui tiraria de R10 a chance de distinguir "não escrevi
    // justificativa" de "escrevi uma que não serve".
    expect(
      toIssueCommand({
        ...VALID_BODY,
        items: [{ ...VALID_BODY.items[0], substitutionRefusalReason: '   ' }],
      }).items[0]?.substitutionRefusalReason,
    ).toBe('   ')

    // Ausente e `null` são a mesma coisa: não há justificativa.
    expect(toIssueCommand(VALID_BODY).items[0]?.substitutionRefusalReason).toBeUndefined()
    expect(
      toIssueCommand({
        ...VALID_BODY,
        items: [{ ...VALID_BODY.items[0], substitutionRefusalReason: null }],
      }).items[0]?.substitutionRefusalReason,
    ).toBeUndefined()

    expect(() =>
      toIssueCommand({
        ...VALID_BODY,
        items: [{ ...VALID_BODY.items[0], substitutionRefusalReason: 7 }],
      }),
    ).toThrow(/items\[0\]\.substitutionRefusalReason/)
  })

  it('names the field it refused, so the 400 is useful', () => {
    expect(() => toIssueCommand({ ...VALID_BODY, patientId: 42 })).toThrow(/patientId/)
    expect(() =>
      toIssueCommand({
        ...VALID_BODY,
        items: [{ medicationId: 'med-metformin-850', dosage: { amount: 'lots' } }],
      }),
    ).toThrow(/items\[0\]\.dosage\.amount/)
  })
})

describe('reading a renewal request', () => {
  it('turns a well-formed body into the renewal command', () => {
    const body = { renewedOn: '2026-03-10', original: VALID_BODY }

    expect(toRenewCommand(body)).toEqual(body)
  })

  it('refuses a renewal without a date or without an original', () => {
    expect(() => toRenewCommand({ original: VALID_BODY })).toThrow(/renewedOn/)
    expect(() => toRenewCommand({ renewedOn: '2026-03-10' })).toThrow(MalformedRequestError)
  })
})

describe('presenting an outcome', () => {
  it('answers 201 for an accepted prescription', () => {
    const payload = presentOutcome({
      outcome: 'accepted',
      prescriptionId: 'presc-0001',
      issuedOn: '2026-03-01',
      itemCount: 1,
    })

    expect(payload.status).toBe(HTTP_CREATED)
    expect(payload.body).toEqual({
      outcome: 'accepted',
      prescriptionId: 'presc-0001',
      issuedOn: '2026-03-01',
      itemCount: 1,
    })
  })

  it('answers 422 for a clinical rejection, carrying the domain code unchanged', () => {
    // 422 e não 400: a requisição está bem formada e foi compreendida; o que
    // ela pede é que é inválido. E o código atravessa a borda sem tradução,
    // porque é ele que a tabela de conformidade compara entre as duas
    // arquiteturas.
    const payload = presentOutcome({
      outcome: 'rejected',
      code: 'DRUG_INTERACTION',
      detail: 'aspirin and warfarin have a severe interaction',
    })

    expect(payload.status).toBe(HTTP_UNPROCESSABLE)
    expect(payload.body).toEqual({
      outcome: 'rejected',
      code: 'DRUG_INTERACTION',
      detail: 'aspirin and warfarin have a severe interaction',
    })
  })

  it('separates the malformed body from the unknown reference', () => {
    expect(presentMalformedRequest('patientId must be a non-empty string').status).toBe(
      HTTP_BAD_REQUEST,
    )
    expect(presentUnknownReference('unknown patient: pat-nobody').status).toBe(HTTP_NOT_FOUND)
  })
})
