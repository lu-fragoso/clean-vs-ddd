// Os serviços de aplicação, sobre os repositórios de verdade (os em memória) e
// sem contêiner nenhum.
//
// Este arquivo existe para exercitar as DUAS DECISÕES que a tabela de
// conformidade não fixa e que portanto precisam de teste próprio, ou ficariam
// sendo comportamento que ninguém escolheu:
//
//   1. UMA PRESCRIÇÃO RECUSADA NÃO É PERSISTIDA. Não por um `if` no serviço,
//      mas porque o agregado lança antes de existir e o `save` nunca é
//      alcançado. O teste conta o que ficou no repositório.
//   2. UMA REFERÊNCIA DESCONHECIDA NÃO É RECUSA CLÍNICA. Ela sobe como
//      `UnknownReference`, que a borda REST traduz para 404 — e nunca como um
//      dos sete códigos do glossário.
//
// E uma terceira, menor e também não fixada pela tabela: a IDENTIDADE da
// prescrição emitida. A tabela a descarta; aqui ela é assertada, porque é o que
// a borda devolve e o que a renovação referencia.
import { describe, expect, it } from 'vitest'
import { InMemoryPrescriptionRepository } from '../infrastructure/in-memory-prescription-repository.ts'
import { SeedSource } from '../infrastructure/seed-source.ts'
import {
  SeededDrugInteractionRepository,
  SeededMedicationRepository,
  SeededPatientRepository,
  SeededPractitionerRepository,
} from '../infrastructure/seeded-repositories.ts'
import { PrescriptionId } from '../domain/model/identifiers.ts'
import { PrescriptionRejected } from '../domain/errors/prescription-rejected.ts'
import { IssuePrescriptionService } from './issue-prescription-service.ts'
import { FindPrescriptionAuthorizationService } from './find-prescription-authorization-service.ts'
import { PrescribingContextAssembler } from './prescribing-context-assembler.ts'
import { RenewPrescriptionService } from './renew-prescription-service.ts'
import { UnknownReference } from './unknown-reference.ts'

function buildServices(): {
  issuing: IssuePrescriptionService
  renewing: RenewPrescriptionService
  findingAuthorization: FindPrescriptionAuthorizationService
  prescriptions: InMemoryPrescriptionRepository
} {
  const seed = SeedSource.load()
  const assembler = new PrescribingContextAssembler(
    new SeededPatientRepository(seed),
    new SeededPractitionerRepository(seed),
    new SeededMedicationRepository(seed),
    new SeededDrugInteractionRepository(seed),
    seed.secondPrescriberPolicy,
  )
  const prescriptions = new InMemoryPrescriptionRepository()
  return {
    issuing: new IssuePrescriptionService(assembler, prescriptions),
    renewing: new RenewPrescriptionService(assembler, prescriptions, seed.renewalPolicy),
    findingAuthorization: new FindPrescriptionAuthorizationService(prescriptions),
    prescriptions,
  }
}

/** Clonazepam por 45 dias: controlado e acima do limiar de 30 dias de R7. */
const aControlledCommandAboveTheThreshold = {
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

const anAcceptableCommand = {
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

describe('issuing a prescription', () => {
  it('stores the aggregate and hands back its identity', () => {
    const { issuing, prescriptions } = buildServices()

    return issuing.execute(anAcceptableCommand).then(async (issued) => {
      expect(issued).toEqual({
        prescriptionId: 'presc-0001',
        issuedOn: '2026-03-01',
        itemCount: 1,
        renewedFrom: null,
      })
      expect(prescriptions.size).toBe(1)
      expect(await prescriptions.findById(PrescriptionId.of('presc-0001'))).not.toBeNull()
    })
  })

  it('does not persist a rejected prescription', async () => {
    // A DECISÃO, EXERCITADA. Não há `if (rejected) return` em serviço nenhum:
    // `Prescription.issue` lança de dentro do agregado e o `save` fica para
    // trás. Se um dia alguém "melhorar" o serviço devolvendo um resultado em
    // vez de deixar a exceção subir, este número vira 1 e o teste cai.
    const { issuing, prescriptions } = buildServices()

    await expect(
      issuing.execute({
        ...anAcceptableCommand,
        patientId: 'pat-ana',
        items: [
          {
            medicationId: 'med-amoxicillin-500',
            dosage: { amount: 500, unit: 'mg', frequencyPerDay: 3, durationDays: 7 },
          },
        ],
      }),
    ).rejects.toSatisfy(PrescriptionRejected.is)

    expect(prescriptions.size).toBe(0)
  })

  it('burns an identity on a rejected attempt, and the gap is visible', () => {
    // A contrapartida assumida da identidade antecipada: a recusa consome o
    // `presc-0001` e a emissão seguinte é a `presc-0002`. Está documentado em
    // `prescription.ts` e assertado aqui, para que seja uma consequência
    // conhecida e não uma surpresa de quem lê os ids.
    const { issuing, prescriptions } = buildServices()

    return issuing
      .execute({
        ...anAcceptableCommand,
        patientId: 'pat-ana',
        items: [
          {
            medicationId: 'med-amoxicillin-500',
            dosage: { amount: 500, unit: 'mg', frequencyPerDay: 3, durationDays: 7 },
          },
        ],
      })
      .catch(() => undefined)
      .then(() => issuing.execute(anAcceptableCommand))
      .then((issued) => {
        expect(issued.prescriptionId).toBe('presc-0002')
        expect(prescriptions.size).toBe(1)
      })
  })

  it('raises UnknownReference, never one of the six codes, for an id that is not in the seed', async () => {
    // A DECISÃO Nº 2, EXERCITADA NAS TRÊS REFERÊNCIAS. A tabela de
    // conformidade nunca passa por aqui — ela só usa referências do seed —, e
    // é exatamente por isso que este comportamento precisa de teste: sem ele,
    // seria comportamento que ninguém escolheu.
    const { issuing } = buildServices()

    await expect(
      issuing.execute({ ...anAcceptableCommand, patientId: 'pat-nobody' }),
    ).rejects.toSatisfy(UnknownReference.is)
    await expect(
      issuing.execute({ ...anAcceptableCommand, prescribedBy: 'prac-nobody' }),
    ).rejects.toSatisfy(UnknownReference.is)
    await expect(
      issuing.execute({
        ...anAcceptableCommand,
        items: [
          {
            medicationId: 'med-nothing-like-this',
            dosage: { amount: 1, unit: 'mg', frequencyPerDay: 1, durationDays: 1 },
          },
        ],
      }),
    ).rejects.toSatisfy(UnknownReference.is)

    // E a outra metade da decisão: não é um dos seis códigos.
    await expect(
      issuing.execute({ ...anAcceptableCommand, patientId: 'pat-nobody' }),
    ).rejects.not.toSatisfy(PrescriptionRejected.is)
  })
})

describe('renewing a prescription', () => {
  it('persists the original and the renewal, with the renewal pointing back', async () => {
    const { renewing, prescriptions } = buildServices()

    const renewed = await renewing.execute({
      renewedOn: '2026-03-10',
      original: anAcceptableCommand,
    })

    expect(renewed).toEqual({
      prescriptionId: 'presc-0002',
      issuedOn: '2026-03-10',
      itemCount: 1,
      renewedFrom: 'presc-0001',
    })
    expect(prescriptions.size).toBe(2)
  })

  it('keeps the original when the renewal is rejected', async () => {
    // A original não foi recusada de nada: ela é uma prescrição válida e fica.
    // O que não existe é a renovação.
    const { renewing, prescriptions } = buildServices()

    await expect(
      renewing.execute({ renewedOn: '2026-04-01', original: anAcceptableCommand }),
    ).rejects.toSatisfy(PrescriptionRejected.is)

    expect(prescriptions.size).toBe(1)
    expect(await prescriptions.findById(PrescriptionId.of('presc-0001'))).not.toBeNull()
    expect(await prescriptions.findById(PrescriptionId.of('presc-0002'))).toBeNull()
  })
})

describe('the second prescriber authorization, through the application layer', () => {
  // O QUE ESTE BLOCO PROVA, e é a razão de a rota de leitura existir: a
  // autorização SOBREVIVE ao `save`. Sem um caminho de leitura, "a autorização
  // é dado persistido" seria uma afirmação que nenhum teste consegue derrubar
  // — R7 passaria igual se o dado fosse validado e jogado fora.
  it('persists the authorization inside the aggregate and reads it back', async () => {
    const { issuing, findingAuthorization } = buildServices()

    const issued = await issuing.execute({
      ...aControlledCommandAboveTheThreshold,
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })

    expect(await findingAuthorization.execute(issued.prescriptionId)).toEqual({
      prescriptionId: issued.prescriptionId,
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })
  })

  it('does not persist a prescription R7 rejected', async () => {
    const { issuing, prescriptions } = buildServices()

    await expect(issuing.execute(aControlledCommandAboveTheThreshold)).rejects.toThrow(
      PrescriptionRejected,
    )
    expect(prescriptions.size).toBe(0)
  })

  it('reads back null for a prescription nobody authorized', async () => {
    const { issuing, findingAuthorization } = buildServices()

    const issued = await issuing.execute(anAcceptableCommand)

    expect(await findingAuthorization.execute(issued.prescriptionId)).toEqual({
      prescriptionId: issued.prescriptionId,
      authorization: null,
    })
  })

  it('refuses an authorization from a practitioner the seed does not have', async () => {
    // Um segundo prescritor que não existe é referência desconhecida — pedido
    // malformado — e não uma autorização válida. Sem esta busca, autorizar com
    // um id inventado passaria por R7.
    const { issuing } = buildServices()

    await expect(
      issuing.execute({
        ...aControlledCommandAboveTheThreshold,
        authorization: { authorizedBy: 'prac-nobody', authorizedOn: '2026-03-01' },
      }),
    ).rejects.toThrow(UnknownReference)
  })

  it('refuses to read the authorization of a prescription that was never issued', async () => {
    const { findingAuthorization } = buildServices()

    await expect(findingAuthorization.execute('presc-9999')).rejects.toThrow(UnknownReference)
  })
})
