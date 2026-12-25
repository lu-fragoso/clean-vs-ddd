// O SPEC DE INTEGRAÇÃO do `02-ddd` contra Postgres de verdade.
//
// É O ÚNICO TESTE DESTE LADO QUE PRECISA DE BANCO, e ele é pulado quando
// `REPOSITORY` não está setada — a suíte continua rodando sem contêiner
// nenhum, que é o que a Task 5 exige.
//
// O PERIGO DESTE ARQUIVO É O SILÊNCIO, e ele tem três respostas:
//
//   1. O SKIP É DECLARADO, não implícito. Quando a variável está ausente, o
//      arquivo registra um teste pulado cujo NOME diz o motivo e como rodar.
//      Ele aparece na contagem do vitest como `skipped`; um arquivo que
//      simplesmente não registrasse nada apareceria como nada.
//   2. QUANDO A VARIÁVEL ESTÁ SETADA, O ARQUIVO PROVA QUE RODOU. O contador
//      `executed` é comparado com um PINO LITERAL no `afterAll` — nunca uma
//      desigualdade. Um `describe` que não registrasse caso nenhum passaria
//      verde reportando zero falhas.
//   3. A METADE QUE NÃO PRECISA DE BANCO É TESTADA SEMPRE, em
//      `../prescription-repository-factory.spec.ts`.
//
// Como rodar:  REPOSITORY=postgres yarn test 02-ddd/infrastructure/postgres
// com o banco do `docker-compose.yml` no ar (`docker compose up postgres`).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Dosage } from '../../domain/model/dosage.ts'
import { MedicationId, PractitionerId, PrescriptionId } from '../../domain/model/identifiers.ts'
import { PrescribingContext } from '../../domain/model/prescribing-context.ts'
import { Prescription } from '../../domain/model/prescription.ts'
import { HealthPlanFormulary } from '../../domain/model/health-plan-formulary.ts'
import { PrescriptionDate } from '../../domain/model/prescription-date.ts'
import { PrescriptionItem } from '../../domain/model/prescription-item.ts'
import { SubstitutionRefusalReason } from '../../domain/model/substitution-refusal-reason.ts'
import { SecondPrescriberAuthorization } from '../../domain/model/second-prescriber-authorization.ts'
import { PrescriptionRejected } from '../../domain/errors/prescription-rejected.ts'
import { SevereInteractionPolicy } from '../../domain/services/severe-interaction-policy.ts'
import { repositoryKind } from '../configuration.ts'
import { SeedSource } from '../seed-source.ts'
import { applySchema } from './apply-schema.ts'
import { closePostgresPool, postgresPool } from './pool.ts'
import {
  CorruptPrescriptionRowError,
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
  'Run it with: REPOSITORY=postgres yarn test 02-ddd/infrastructure/postgres ' +
  '(with `docker compose up postgres` running). ' +
  'The implementation choice itself is covered without a database in ' +
  '02-ddd/infrastructure/prescription-repository-factory.spec.ts.'

if (repositoryKind() !== 'postgres') {
  describe('the Postgres prescription repository', () => {
    it.skip(`is not exercised here — ${SKIP_REASON}`, () => {
      throw new Error('this body never runs; the name carries the declaration')
    })
  })
} else {
  describe('the Postgres prescription repository', () => {
    const seed = SeedSource.load()

    function contextFor(patientId: string, practitionerId: string): PrescribingContext {
      const patient = seed.patients.get(patientId)
      const prescriber = seed.practitioners.get(practitionerId)
      if (patient === undefined || prescriber === undefined) {
        throw new Error('the seed no longer has the rows this spec is written against')
      }
      return PrescribingContext.of({
        patient,
        prescriber,
        medications: [...seed.medications.values()],
        interactions: SevereInteractionPolicy.over(seed.interactions),
        secondPrescriber: seed.secondPrescriberPolicy,
        // O formulário do plano do paciente, do mesmo seed. Sem ele as
        // prescrições deste arquivo seriam recusadas por R8 antes de chegar ao
        // banco, e o teste mediria a regra errada.
        formulary:
          seed.formularies.get(patient.healthPlanId) ??
          HealthPlanFormulary.empty(patient.healthPlanId),
      })
    }

    function issued(id: string): Prescription {
      return Prescription.issue(
        {
          id: PrescriptionId.of(id),
          issuedOn: PrescriptionDate.parse('2026-03-01'),
          lines: [
            {
              medicationId: MedicationId.of('med-metformin-850'),
              dosage: Dosage.of({ amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 }),
              substitutionRefusalReason: null,
            },
          ],
        },
        contextFor('pat-bruno', 'prac-silva'),
      )
    }

    function authorized(id: string): Prescription {
      // Clonazepam controlado por 45 dias: acima do limiar de 30 de R7, e
      // dentro dos 90 que o medicamento permite. Autorizado por OUTRO
      // prescritor, que é a cláusula literal da mudança #1.
      return Prescription.issue(
        {
          id: PrescriptionId.of(id),
          issuedOn: PrescriptionDate.parse('2026-03-01'),
          lines: [
            {
              medicationId: MedicationId.of('med-clonazepam-2'),
              dosage: Dosage.of({ amount: 2, unit: 'mg', frequencyPerDay: 1, durationDays: 45 }),
              substitutionRefusalReason: null,
            },
          ],
          authorization: SecondPrescriberAuthorization.given({
            authorizedBy: PractitionerId.of('prac-souza'),
            authorizedOn: PrescriptionDate.parse('2026-03-01'),
          }),
        },
        contextFor('pat-bruno', 'prac-silva'),
      )
    }

    let repository: PostgresPrescriptionRepository
    let executed = 0

    beforeAll(async () => {
      await applySchema(postgresPool())
      repository = new PostgresPrescriptionRepository(postgresPool())
    })

    beforeEach(async () => {
      // Estado conhecido antes de cada caso: um teste de integração que
      // depende do que o anterior deixou passa na ordem certa e mente na
      // errada.
      await postgresPool().query('TRUNCATE ddd.prescriptions, ddd.prescription_items')
      await postgresPool().query('ALTER SEQUENCE ddd.prescription_identity RESTART WITH 1')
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

    it('reconstitutes the aggregate with the medication snapshot it stored', async () => {
      await repository.save(issued('presc-0001'))

      const found = await repository.findById(PrescriptionId.of('presc-0001'))
      expect(found).not.toBeNull()
      expect(found?.patientId).toBe('pat-bruno')
      expect(found?.prescribedBy).toBe('prac-silva')
      // A data volta como string, e não como `Date` no fuso do processo: a
      // leitura usa `to_char`. Este `expect` é o que impede o relógio de
      // entrar pela porta da persistência.
      expect(found?.issuedOn.toString()).toBe('2026-03-01')
      expect(found?.renewedFrom).toBeNull()
      expect(found?.itemCount).toBe(1)

      // A CÓPIA POR VALOR VOLTOU INTEIRA — não um `medicationId` com o
      // catálogo de hoje por trás. É o que mantém R3, R5 e a metade controlada
      // de R6 respondíveis de dentro do agregado.
      const item = found?.items[0]
      expect(item?.medicationId).toBe('med-metformin-850')
      expect(item?.activeIngredient).toBe('metformin')
      expect(item?.isControlled).toBe(false)
      expect(item?.dosage.dailyDose).toBe(1700)
      expect(found?.containsControlledMedication()).toBe(false)
      executed += 1
    })

    it('reconstitutes the substitution refusal reason without re-running R10', async () => {
      // O SEGUNDO DADO PERSISTIDO QUE O MERGE EXIGIU, e a diferença de método
      // em relação ao outro lado: a reconstituição usa
      // `SubstitutionRefusalReason.reconstitute`, que NÃO reavalia o mínimo de
      // R10. O mínimo vive no código e não na linha gravada; revalidá-lo na
      // leitura faria uma receita aceita em março deixar de poder ser LIDA em
      // abril se o mínimo subisse. R3 e R5 continuam sendo reavaliadas, porque
      // os limites delas estão gravados na própria linha.
      const patient = seed.patients.get('pat-ana')
      const prescriber = seed.practitioners.get('prac-silva')
      const ibuprofen = seed.medications.get('med-ibuprofen-400')
      if (patient === undefined || prescriber === undefined || ibuprofen === undefined) {
        throw new Error('the seed no longer has the rows this spec is written against')
      }

      await repository.save(
        Prescription.reconstitute({
          id: PrescriptionId.of('presc-0001'),
          patientId: patient.id,
          prescribedBy: prescriber.id,
          issuedOn: PrescriptionDate.parse('2026-03-01'),
          items: [
            PrescriptionItem.of(
              ibuprofen.asPrescribed(),
              Dosage.of({ amount: 400, unit: 'mg', frequencyPerDay: 2, durationDays: 7 }),
              // Com espaço nas pontas de propósito: o objeto de valor apara, e
              // o que vai ao banco é o texto aparado.
              SubstitutionRefusalReason.of('  patient reacted badly to generic version  '),
            ),
            PrescriptionItem.of(
              ibuprofen.asPrescribed(),
              Dosage.of({ amount: 400, unit: 'mg', frequencyPerDay: 1, durationDays: 3 }),
              null,
            ),
          ],
          renewedFrom: null,
          authorization: null,
        }),
      )

      const found = await repository.findById(PrescriptionId.of('presc-0001'))
      expect(found?.items[0]?.substitutionRefusalReason?.text).toBe(
        'patient reacted badly to generic version',
      )
      // E o `null` volta `null`, que é a metade que um `?? ''` apagaria: sem
      // ela, um item sem justificativa voltaria com uma vazia e R8 passaria a
      // aceitar o que recusava.
      expect(found?.items[1]?.substitutionRefusalReason).toBeNull()
      expect(found?.items[1]?.hasSubstitutionRefusalReason).toBe(false)
      executed += 1
    })

    it('returns null for an identity that was never saved', async () => {
      expect(await repository.findById(PrescriptionId.of('presc-9999'))).toBeNull()
      executed += 1
    })

    it('allocates identities from the database sequence, across repository instances', async () => {
      // `nextIdentity` é do REPOSITÓRIO neste lado — identidade antecipada,
      // alocada por quem guarda. Duas instâncias aqui fazem o papel de dois
      // processos, que é o caso que a sequência em memória não cobria.
      expect(await repository.nextIdentity()).toBe('presc-0001')
      expect(await new PostgresPrescriptionRepository(postgresPool()).nextIdentity()).toBe(
        'presc-0002',
      )
      executed += 1
    })

    it('round-trips the second prescriber authorization added by change #1', async () => {
      // O DADO PERSISTIDO NOVO. Ele não estava na `baseline` e não está nos
      // números de `infraSwap`, que medem `baseline → measure/infra-swap/*`:
      // ele é o custo de as duas coisas se encontrarem na `main`, e por isso
      // está coberto aqui e declarado no `medicao/README.md`.
      //
      // Ele volta em COLUNAS DA RAIZ e não de uma tabela própria, porque a
      // autorização é objeto de valor dentro do agregado: não tem repositório,
      // não tem identidade e entra e sai junto com a prescrição.
      await repository.save(authorized('presc-0001'))

      const found = await repository.findById(PrescriptionId.of('presc-0001'))
      expect(found?.authorization?.authorizedBy).toBe('prac-souza')
      expect(found?.authorization?.authorizedOn.toString()).toBe('2026-03-01')
      expect(found?.authorization?.isFrom(PractitionerId.of('prac-silva'))).toBe(true)
      executed += 1
    })

    it('refuses half an authorization instead of reading it as no authorization', async () => {
      // A QUEBRA CONSTRUÍDA: `authorized_by` sem `authorized_on`. Lê-lo como
      // "não houve autorização" apagaria em silêncio a informação de que R7
      // foi satisfeita.
      await repository.save(authorized('presc-0001'))
      await postgresPool().query('UPDATE ddd.prescriptions SET authorized_on = NULL WHERE id = $1', [
        'presc-0001',
      ])

      await expect(repository.findById(PrescriptionId.of('presc-0001'))).rejects.toThrow(
        CorruptPrescriptionRowError,
      )
      executed += 1
    })

    it('refuses to reconstitute a row whose stored dosage breaks its own stored limits', async () => {
      // A QUEBRA CONSTRUÍDA, contra o banco de verdade. A linha é corrompida
      // para declarar um teto de duração MENOR que a duração que ela própria
      // guarda. `PrescriptionItem.of` reavalia R3 contra os limites gravados
      // na própria linha, então a leitura recusa em vez de montar um agregado
      // inválido em memória.
      await repository.save(issued('presc-0001'))
      await postgresPool().query(
        'UPDATE ddd.prescription_items SET max_duration_days = 7 WHERE prescription_id = $1',
        ['presc-0001'],
      )

      let code: string | null = null
      try {
        await repository.findById(PrescriptionId.of('presc-0001'))
      } catch (error) {
        if (!PrescriptionRejected.is(error)) throw error
        code = error.code
      }
      expect(code).toBe('MAX_DURATION_EXCEEDED')
      executed += 1
    })
  })
}
