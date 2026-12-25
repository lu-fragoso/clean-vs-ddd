// O SPEC DE INTEGRAÇÃO do `01-clean` contra Postgres de verdade.
//
// É O ÚNICO TESTE DESTE REPOSITÓRIO QUE PRECISA DE BANCO, e ele é pulado
// quando `REPOSITORY` não está setada — a suíte continua rodando sem
// contêiner nenhum, que é o que a Task 5 exige.
//
// O PERIGO DESTE ARQUIVO É O SILÊNCIO, e ele tem três respostas:
//
//   1. O SKIP É DECLARADO, não implícito. Quando a variável está ausente, o
//      arquivo registra um teste pulado cujo NOME diz o motivo e como rodar.
//      Ele aparece na contagem do vitest como `skipped`; um arquivo que
//      simplesmente não registrasse nada apareceria como nada.
//   2. QUANDO A VARIÁVEL ESTÁ SETADA, O ARQUIVO PROVA QUE RODOU. O contador
//      `executed` é comparado com um PINO LITERAL no `afterAll` — nunca uma
//      desigualdade. Um `describe` que, por qualquer motivo, não registrasse
//      caso nenhum passaria verde reportando zero falhas, que é a forma de
//      mentira mais barata que existe numa suíte.
//   3. A METADE QUE NÃO PRECISA DE BANCO É TESTADA SEMPRE. A escolha da
//      implementação está em `../repository-selection.spec.ts`, que roda em
//      toda execução: se a seleção quebrar, a suíte fica vermelha mesmo sem
//      banco, e o conserto não depende de alguém lembrar de setar a variável.
//
// Como rodar:  REPOSITORY=postgres yarn test 01-clean/infrastructure/postgres
// com o banco do `docker-compose.yml` no ar (`docker compose up postgres`).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { InMemoryMedicationRepository } from '../../adapters/in-memory/in-memory-medication-repository.ts'
import { InMemoryPatientRepository } from '../../adapters/in-memory/in-memory-patient-repository.ts'
import { InMemoryPractitionerRepository } from '../../adapters/in-memory/in-memory-practitioner-repository.ts'
import { Dosage } from '../../entities/dosage.ts'
import { PrescriptionDate } from '../../entities/prescription-date.ts'
import { Prescription, PrescriptionItem } from '../../entities/prescription.ts'
import { SecondPrescriberAuthorization } from '../../entities/second-prescriber-authorization.ts'
import { SubstitutionRefusalReason } from '../../entities/substitution-refusal-reason.ts'
import { repositoryKind, seedFilePath } from '../configuration.ts'
import { readSeedFile } from '../seed-file-reader.ts'
import { applySchema } from './apply-schema.ts'
import { closePostgresPool, postgresPool } from './pool.ts'
import { PostgresIdentifierGenerator } from './postgres-identifier-generator.ts'
import {
  DanglingPrescriptionReferenceError,
  PostgresPrescriptionRepository,
} from './postgres-prescription-repository.ts'

/**
 * Quantos casos este arquivo executa quando o banco está no ar. PINO LITERAL.
 *
 * Quando ele mudar de verdade, alguém atualiza esta linha de propósito — em
 * vez de afrouxá-la para `> 0`, que é a mudança que transforma o guarda em
 * decoração. Subiu de 6 para 7 quando a justificativa de não-substituição —
 * o dado persistido da mudança #2 — ganhou o teste de ida e volta dela.
 */
const POSTGRES_INTEGRATION_TESTS = 7

const SKIP_REASON =
  'REPOSITORY is not "postgres", so no database is available. ' +
  'Run it with: REPOSITORY=postgres yarn test 01-clean/infrastructure/postgres ' +
  '(with `docker compose up postgres` running). ' +
  'The implementation choice itself is covered without a database in ' +
  '01-clean/infrastructure/repository-selection.spec.ts.'

if (repositoryKind() !== 'postgres') {
  describe('the Postgres prescription repository', () => {
    it.skip(`is not exercised here — ${SKIP_REASON}`, () => {
      throw new Error('this body never runs; the name carries the declaration')
    })
  })
} else {
  describe('the Postgres prescription repository', () => {
    const seed = readSeedFile(seedFilePath())
    const patients = new InMemoryPatientRepository(seed.patients)
    const medications = new InMemoryMedicationRepository(seed.medications)
    const practitioners = new InMemoryPractitionerRepository(seed.practitioners)

    let repository: PostgresPrescriptionRepository
    let executed = 0

    beforeAll(async () => {
      await applySchema(postgresPool())
      repository = new PostgresPrescriptionRepository(
        postgresPool(),
        patients,
        medications,
        practitioners,
      )
    })

    beforeEach(async () => {
      // Estado conhecido antes de cada caso: um teste de integração que
      // depende do que o anterior deixou é um teste que passa na ordem certa e
      // mente na errada.
      await postgresPool().query('TRUNCATE clean.prescriptions, clean.prescription_items')
      await postgresPool().query('ALTER SEQUENCE clean.prescription_identity RESTART WITH 1')
    })

    afterAll(async () => {
      try {
        // A GUARDA CONTRA O VERDE SILENCIOSO. Ver o cabeçalho, item 2.
        if (executed !== POSTGRES_INTEGRATION_TESTS) {
          throw new Error(
            `the Postgres integration spec ran ${executed} of ${POSTGRES_INTEGRATION_TESTS} cases. ` +
              'REPOSITORY=postgres was set, so this file had to execute all of them; ' +
              'a run that silently executes fewer reports fewer failures and looks identical to success.',
          )
        }
      } finally {
        await closePostgresPool()
      }
    })

    async function issuedPrescription(id: string): Promise<Prescription> {
      const patient = await patients.findById('pat-bruno')
      const prescriber = await practitioners.findById('prac-silva')
      const metformin = await medications.findById('med-metformin-850')
      if (patient === null || prescriber === null || metformin === null) {
        throw new Error('the seed no longer has the rows this spec is written against')
      }
      return new Prescription(id, patient, prescriber, PrescriptionDate.fromIso('2026-03-01'), [
        new PrescriptionItem(metformin, new Dosage(850, 'mg', 2, 30), null),
      ])
    }

    it('saves a prescription and brings it back with its items', async () => {
      await repository.save(await issuedPrescription('presc-0001'))

      const found = await repository.findById('presc-0001')
      expect(found).not.toBeNull()
      expect(found?.patient.id).toBe('pat-bruno')
      expect(found?.prescriber.id).toBe('prac-silva')
      // A data volta como string, e não como `Date` no fuso do processo: a
      // leitura usa `to_char`. Este `expect` é o que impede o relógio de
      // entrar pela porta da persistência.
      expect(found?.issuedOn.toIso()).toBe('2026-03-01')
      expect(found?.items).toHaveLength(1)
      expect(found?.items[0]?.medication.id).toBe('med-metformin-850')
      expect(found?.items[0]?.dosage.amount).toBe(850)
      expect(found?.items[0]?.dosage.dailyDose()).toBe(1700)
      executed += 1
    })

    it('round-trips the substitution refusal reason added by change #2', async () => {
      // O SEGUNDO DADO PERSISTIDO QUE O MERGE EXIGIU. Ele não estava na
      // `baseline` e não está em nenhum dos dois diffs medidos: a mudança #2
      // foi implementada sobre persistência em memória, e a troca de
      // infraestrutura foi medida sobre uma árvore em que a justificativa
      // ainda não existia. As duas só se encontram na `main`, e é aqui que o
      // encontro é exercitado.
      const patient = await patients.findById('pat-ana')
      const prescriber = await practitioners.findById('prac-silva')
      const ibuprofen = await medications.findById('med-ibuprofen-400')
      if (patient === null || prescriber === null || ibuprofen === null) {
        throw new Error('the seed no longer has the rows this spec is written against')
      }

      await repository.save(
        new Prescription('presc-0001', patient, prescriber, PrescriptionDate.fromIso('2026-03-01'), [
          new PrescriptionItem(
            ibuprofen,
            new Dosage(400, 'mg', 2, 7),
            // Com espaço nas pontas DE PROPÓSITO: o objeto de valor apara na
            // construção, e o que tem de ir ao banco é o texto aparado. Gravar
            // o cru faria a mesma justificativa ter duas formas na tabela.
            new SubstitutionRefusalReason('  patient reacted badly to generic version  '),
          ),
          new PrescriptionItem(ibuprofen, new Dosage(400, 'mg', 1, 3), null),
        ]),
      )

      const found = await repository.findById('presc-0001')
      expect(found?.items[0]?.substitutionRefusalReason?.text).toBe(
        'patient reacted badly to generic version',
      )
      // E o `null` volta `null`, que é a metade que um `?? ''` apagaria: sem
      // ela, um item sem justificativa voltaria com uma vazia e R8 passaria a
      // aceitar o que recusava.
      expect(found?.items[1]?.substitutionRefusalReason).toBeNull()
      expect(found?.items[1]?.hasSubstitutionRefusalReason()).toBe(false)
      executed += 1
    })

    it('returns null for an identity that was never saved', async () => {
      expect(await repository.findById('presc-9999')).toBeNull()
      executed += 1
    })

    it('allocates identities from the database sequence, across generator instances', async () => {
      // A razão de a identidade ter trocado junto: a sequência em memória
      // reinicia em 1 a cada processo, e a segunda subida colidiria com a
      // chave primária da primeira. Duas instâncias aqui fazem o papel de dois
      // processos.
      expect(await new PostgresIdentifierGenerator(postgresPool()).nextPrescriptionId()).toBe(
        'presc-0001',
      )
      expect(await new PostgresIdentifierGenerator(postgresPool()).nextPrescriptionId()).toBe(
        'presc-0002',
      )
      executed += 1
    })

    async function authorizedPrescription(id: string): Promise<Prescription> {
      const patient = await patients.findById('pat-bruno')
      const prescriber = await practitioners.findById('prac-silva')
      const clonazepam = await medications.findById('med-clonazepam-2')
      if (patient === null || prescriber === null || clonazepam === null) {
        throw new Error('the seed no longer has the rows this spec is written against')
      }
      return new Prescription(
        id,
        patient,
        prescriber,
        PrescriptionDate.fromIso('2026-03-01'),
        [new PrescriptionItem(clonazepam, new Dosage(2, 'mg', 1, 45), null)],
        new SecondPrescriberAuthorization('prac-souza', PrescriptionDate.fromIso('2026-03-01')),
      )
    }

    it('round-trips the second prescriber authorization added by change #1', async () => {
      // O DADO PERSISTIDO NOVO. Ele não estava na `baseline` e não está nos
      // números de `infraSwap`, que medem `baseline → measure/infra-swap/*`:
      // ele é o custo de as duas coisas se encontrarem na `main`, e por isso
      // está coberto aqui e declarado no `medicao/README.md`.
      await repository.save(await authorizedPrescription('presc-0001'))

      const found = await repository.findById('presc-0001')
      expect(found?.authorization?.authorizedBy).toBe('prac-souza')
      expect(found?.authorization?.authorizedOn.toIso()).toBe('2026-03-01')
      expect(found?.authorization?.comesFromSomeoneOtherThan('prac-silva')).toBe(true)
      executed += 1
    })

    it('refuses half an authorization instead of reading it as no authorization', async () => {
      // A QUEBRA CONSTRUÍDA: `authorized_by` sem `authorized_on`. Lê-lo como
      // "não houve autorização" apagaria em silêncio a informação de que R7
      // foi satisfeita — e a prescrição voltaria parecendo uma que nunca
      // precisou de segundo prescritor.
      await repository.save(await authorizedPrescription('presc-0001'))
      await postgresPool().query(
        'UPDATE clean.prescriptions SET authorized_on = NULL WHERE id = $1',
        ['presc-0001'],
      )

      await expect(repository.findById('presc-0001')).rejects.toThrow(
        DanglingPrescriptionReferenceError,
      )
      executed += 1
    })

    it('refuses to rebuild a prescription whose medication is gone from the catalogue', async () => {
      // A QUEBRA CONSTRUÍDA, contra o banco de verdade: uma linha de item
      // apontando para um medicamento que o catálogo não tem. Devolver `null`
      // aqui diria "esta prescrição não existe", que é falso.
      await repository.save(await issuedPrescription('presc-0001'))
      await postgresPool().query(
        'UPDATE clean.prescription_items SET medication_id = $1 WHERE prescription_id = $2',
        ['med-that-was-never-registered', 'presc-0001'],
      )

      await expect(repository.findById('presc-0001')).rejects.toThrow(
        DanglingPrescriptionReferenceError,
      )
      executed += 1
    })
  })
}
