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
