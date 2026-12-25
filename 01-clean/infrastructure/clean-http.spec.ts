// O sistema MONTADO, respondendo HTTP de verdade.
//
// Este arquivo existe por causa de uma lição específica deste projeto: 27
// testes verdes com o servidor respondendo 500 já aconteceu. "O build passou"
// não é prova de que o serviço responde, e nenhum dos testes de unidade deste
// repositório exercita o wiring do Nest.
//
// É também a resposta ao PONTO CEGO Nº 1 do `.dependency-cruiser.js`: injeção
// por token deixa o grafo impecável mesmo com o wiring errado, porque o caso de
// uso nunca importa a implementação. A verificação estática não tem como pegar
// isso; só uma chamada real tem.
//
// A porta é a 0 — o sistema operacional escolhe uma livre —, e não a 3100: um
// teste que ocupasse a porta de produção falharia em qualquer máquina com o
// serviço já de pé.
import { NestFactory } from '@nestjs/core'
import type { INestApplication } from '@nestjs/common'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import 'reflect-metadata'
import { CleanModule } from './clean.module.ts'

let application: INestApplication
let baseUrl: string

beforeAll(async () => {
  application = await NestFactory.create(CleanModule, { logger: false })
  await application.listen(0)
  const address = application.getHttpServer().address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await application.close()
})

async function post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() }
}

async function get(path: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${baseUrl}${path}`)
  return { status: response.status, body: await response.json() }
}

/** Clonazepam por 45 dias: controlado e acima do limiar de 30 dias de R7. */
const CONTROLLED_ABOVE_THRESHOLD = {
  patientId: 'pat-bruno',
  prescribedBy: 'prac-silva',
  issuedOn: '2026-03-01',
  items: [
    {
      medicationId: 'med-clonazepam-2',
      dosage: { amount: 2, unit: 'mg', frequencyPerDay: 1, durationDays: 45 },
    },
  ],
}

describe('POST /prescriptions', () => {
  it('answers 201 with the prescription it issued', async () => {
    const response = await post('/prescriptions', {
      patientId: 'pat-bruno',
      prescribedBy: 'prac-silva',
      issuedOn: '2026-03-01',
      items: [
        {
          medicationId: 'med-metformin-850',
          dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
        },
      ],
    })

    expect(response.status).toBe(201)
    expect(response.body).toMatchObject({ outcome: 'accepted', issuedOn: '2026-03-01', itemCount: 1 })
  })

  it('answers 422 with the domain code when a rule rejects', async () => {
    const response = await post('/prescriptions', {
      patientId: 'pat-bruno',
      prescribedBy: 'prac-silva',
      issuedOn: '2026-03-01',
      items: [
        {
          medicationId: 'med-warfarin-5',
          dosage: { amount: 5, unit: 'mg', frequencyPerDay: 1, durationDays: 30 },
        },
        {
          medicationId: 'med-aspirin-100',
          dosage: { amount: 100, unit: 'mg', frequencyPerDay: 1, durationDays: 30 },
        },
      ],
    })

    expect(response.status).toBe(422)
    expect(response.body).toMatchObject({ outcome: 'rejected', code: 'DRUG_INTERACTION' })
  })

  it('answers 400 for a malformed body and 404 for an unknown reference', async () => {
    const malformed = await post('/prescriptions', { patientId: 'pat-bruno' })
    const unknown = await post('/prescriptions', {
      patientId: 'pat-nobody',
      prescribedBy: 'prac-silva',
      issuedOn: '2026-03-01',
      items: [
        {
          medicationId: 'med-metformin-850',
          dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
        },
      ],
    })

    expect(malformed.status).toBe(400)
    expect(unknown.status).toBe(404)
  })
})

describe('the second prescriber authorization, end to end', () => {
  // A mudança #1 atravessando o sistema MONTADO: regra nova, dado novo
  // persistido e rota nova. Os três testes abaixo são a única prova de que o
  // wiring por token da política de R7 e do caso de uso de leitura está certo —
  // o depcruise não tem como ver isso.
  it('answers 422 for a controlled medication above the threshold with no authorization', async () => {
    const response = await post('/prescriptions', CONTROLLED_ABOVE_THRESHOLD)

    expect(response.status).toBe(422)
    expect(response.body).toMatchObject({
      outcome: 'rejected',
      code: 'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
    })
  })

  it('answers 201 once a second prescriber has authorized it, and stores the authorization', async () => {
    const issued = await post('/prescriptions', {
      ...CONTROLLED_ABOVE_THRESHOLD,
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })

    expect(issued.status).toBe(201)
    const prescriptionId = (issued.body as { prescriptionId: string }).prescriptionId

    // A LEITURA É O PONTO. Sem ela, "a autorização é dado persistido" seria
    // uma afirmação que nenhum teste consegue derrubar.
    const read = await get(`/prescriptions/${prescriptionId}/authorization`)

    expect(read.status).toBe(200)
    expect(read.body).toEqual({
      prescriptionId,
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })
  })

  it('answers 404 for a prescription that was never issued', async () => {
    expect((await get('/prescriptions/presc-9999/authorization')).status).toBe(404)
  })
})

describe('POST /prescriptions/renewals', () => {
  it('answers 422 for a renewal past the validity window', async () => {
    const response = await post('/prescriptions/renewals', {
      renewedOn: '2026-04-01',
      original: {
        patientId: 'pat-bruno',
        prescribedBy: 'prac-silva',
        issuedOn: '2026-03-01',
        items: [
          {
            medicationId: 'med-metformin-850',
            dosage: { amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 },
          },
        ],
      },
    })

    expect(response.status).toBe(422)
    expect(response.body).toMatchObject({ outcome: 'rejected', code: 'RENEWAL_WINDOW_EXPIRED' })
  })
})
