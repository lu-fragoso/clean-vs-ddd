// O repositório da raiz de agregado `Prescription`, sobre Postgres.
//
// É O ÚNICO REPOSITÓRIO QUE ESCREVE e, por isso, a coisa que a Task 5 troca.
// Os outros quatro continuam lendo `fixtures/seed.json` em memória: paciente,
// medicamento, prescritor e catálogo de interações são dado de REFERÊNCIA — o
// controle metodológico compartilhado pelas duas arquiteturas —, e trocá-los
// por tabelas faria as duas implementações divergirem do seed sem acrescentar
// nada à comparação.
//
// SEM ORM, pelo motivo que `pool.ts` explica. O mapeamento linha → agregado é
// escrito à mão aqui embaixo, e é exatamente isso que
// `infraSwap.ddd.mappingLines` conta.
//
// O QUE ESTE ARQUIVO MOSTRA E O OUTRO LADO NÃO TEM: a reconstituição carrega o
// `PrescribedMedication` de volta a partir das COLUNAS GRAVADAS, e não do
// catálogo de hoje. A cópia por valor que o modelo fez na emissão é a mesma
// que volta na leitura — é o que faz R3, R5 e a metade controlada de R6
// continuarem respondíveis de dentro do agregado, e é o que mantém uma receita
// de ontem sendo o que foi prescrito ontem.
import { Dosage } from '../../domain/model/dosage.ts'
import {
  ActiveIngredientId,
  MedicationId,
  PatientId,
  PractitionerId,
  PrescriptionId,
} from '../../domain/model/identifiers.ts'
import { PrescribedMedication } from '../../domain/model/prescribed-medication.ts'
import { Prescription } from '../../domain/model/prescription.ts'
import { PrescriptionDate } from '../../domain/model/prescription-date.ts'
import { SubstitutionRefusalReason } from '../../domain/model/substitution-refusal-reason.ts'
import { PrescriptionItem } from '../../domain/model/prescription-item.ts'
import { SecondPrescriberAuthorization } from '../../domain/model/second-prescriber-authorization.ts'
import type { PrescriptionRepository } from '../../domain/repositories/prescription-repository.ts'
import type { Pool } from 'pg'

interface PrescriptionRow {
  readonly id: string
  readonly patient_id: string
  readonly prescribed_by: string
  readonly issued_on: string
  readonly renewed_from: string | null
  // O dado novo da mudança #1. As duas colunas são `NULL` juntas ou
  // preenchidas juntas; `authorizationOf` é o único lugar que decide o que
  // fazer com um par pela metade.
  readonly authorized_by: string | null
  readonly authorized_on: string | null
}

interface PrescriptionItemRow {
  readonly medication_id: string
  readonly active_ingredient: string
  readonly controlled: boolean
  readonly max_daily_dose: string
  readonly max_duration_days: number
  readonly medication_unit: string
  readonly amount: string
  readonly unit: string
  readonly frequency_per_day: number
  readonly duration_days: number
  readonly substitution_refusal_reason: string | null
}

/** Uma linha que o modelo não consegue aceitar é DEFEITO, não recusa clínica. */
export class CorruptPrescriptionRowError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CorruptPrescriptionRowError'
  }
}

/**
 * `numeric` chega do driver como STRING, para não perder precisão em valores
 * que o `double` arredondaria. Converter de volta é trabalho de mapeamento, e
 * fazê-lo num lugar só com falha explícita é mais barato que descobrir um
 * `NaN` dentro da comparação de R5.
 */
function toNumber(raw: string | number, column: string): number {
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value)) {
    throw new CorruptPrescriptionRowError(`column ${column} is not a number: ${String(raw)}`)
  }
  return value
}

/**
 * A autorização da mudança #1, reconstruída do par de colunas.
 *
 * ELA NÃO TEM TABELA PRÓPRIA porque não tem repositório próprio: é objeto de
 * valor dentro do agregado, e entra e sai junto com a raiz. Duas colunas na
 * tabela da raiz é a forma que a fronteira do agregado toma aqui.
 *
 * MEIO PAR É DEFEITO, não ausência. Um `authorized_by` sem `authorized_on`
 * significa que alguém escreveu metade do dado, e tratar isso como "não houve
 * autorização" apagaria em silêncio a informação de que R7 foi satisfeita.
 */
function authorizationOf(row: PrescriptionRow): SecondPrescriberAuthorization | null {
  if (row.authorized_by === null && row.authorized_on === null) return null
  if (row.authorized_by === null || row.authorized_on === null) {
    throw new CorruptPrescriptionRowError(
      `prescription ${row.id} has half an authorization: authorized_by=${String(row.authorized_by)}, ` +
        `authorized_on=${String(row.authorized_on)}`,
    )
  }
  return SecondPrescriberAuthorization.given({
    authorizedBy: PractitionerId.of(row.authorized_by),
    authorizedOn: PrescriptionDate.parse(row.authorized_on),
  })
}

export class PostgresPrescriptionRepository implements PrescriptionRepository {
  constructor(private readonly pool: Pool) {}

  /**
   * A identidade antecipada, alocada pela sequência do banco.
   *
   * O formato é o mesmo da implementação em memória (`presc-0001`), de
   * propósito: a troca de infraestrutura não é lugar de mudar o formato de uma
   * identidade que a borda REST devolve e a verificação por `curl` compara.
   */
  async nextIdentity(): Promise<PrescriptionId> {
    // `nextval` chega como string porque a sequência é `bigint` e o driver não
    // arrisca perder precisão num `number`.
    const result = await this.pool.query<{ value: string }>(
      "SELECT nextval('ddd.prescription_identity') AS value",
    )
    const value = result.rows[0]?.value
    if (value === undefined) throw new Error('the identity sequence returned no row')
    return PrescriptionId.of(`presc-${value.padStart(4, '0')}`)
  }

  /**
   * O AGREGADO INTEIRO NUMA TRANSAÇÃO SÓ. Raiz e itens entram e saem juntos
   * porque é isso que "fronteira do agregado" significa do lado da
   * persistência: metade dos itens gravados não é meia prescrição, é uma
   * receita errada, e R2 avaliada sobre um conjunto incompleto aceitaria o que
   * o conjunto inteiro recusa.
   */
  async save(prescription: Prescription): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `INSERT INTO ddd.prescriptions
           (id, patient_id, prescribed_by, issued_on, renewed_from, authorized_by, authorized_on)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE
           SET patient_id = EXCLUDED.patient_id,
               prescribed_by = EXCLUDED.prescribed_by,
               issued_on = EXCLUDED.issued_on,
               renewed_from = EXCLUDED.renewed_from,
               authorized_by = EXCLUDED.authorized_by,
               authorized_on = EXCLUDED.authorized_on`,
        [
          prescription.id,
          prescription.patientId,
          prescription.prescribedBy,
          prescription.issuedOn.toString(),
          prescription.renewedFrom,
          prescription.authorization?.authorizedBy ?? null,
          prescription.authorization?.authorizedOn.toString() ?? null,
        ],
      )
      await client.query('DELETE FROM ddd.prescription_items WHERE prescription_id = $1', [
        prescription.id,
      ])
      for (const [position, item] of prescription.items.entries()) {
        await client.query(
          `INSERT INTO ddd.prescription_items
             (prescription_id, position, medication_id, active_ingredient, controlled,
              max_daily_dose, max_duration_days, medication_unit,
              amount, unit, frequency_per_day, duration_days, substitution_refusal_reason)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            prescription.id,
            position,
            item.medication.medicationId,
            item.medication.activeIngredient,
            item.medication.controlled,
            item.medication.maxDailyDose,
            item.medication.maxDurationDays,
            item.medication.unit,
            item.dosage.amount,
            item.dosage.unit,
            item.dosage.frequencyPerDay,
            item.dosage.durationDays,
            // O texto já aparado, que é o que o objeto de valor guarda. Gravar
            // o cru traria os espaços de volta na leitura e faria a mesma
            // justificativa ter duas formas no banco.
            item.substitutionRefusalReason?.text ?? null,
          ],
        )
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async findById(id: PrescriptionId): Promise<Prescription | null> {
    const found = await this.pool.query<PrescriptionRow>(
      `SELECT id, patient_id, prescribed_by, to_char(issued_on, 'YYYY-MM-DD') AS issued_on,
              renewed_from, authorized_by, to_char(authorized_on, 'YYYY-MM-DD') AS authorized_on
         FROM ddd.prescriptions
        WHERE id = $1`,
      [id],
    )
    const row = found.rows[0]
    if (row === undefined) return null

    const itemRows = await this.pool.query<PrescriptionItemRow>(
      `SELECT medication_id, active_ingredient, controlled, max_daily_dose, max_duration_days,
              medication_unit, amount, unit, frequency_per_day, duration_days,
              substitution_refusal_reason
         FROM ddd.prescription_items
        WHERE prescription_id = $1
        ORDER BY position`,
      [id],
    )

    // Cada item volta por `PrescriptionItem.of`, que reavalia R3 e R5 contra os
    // limites gravados na PRÓPRIA LINHA. Uma linha corrompida é recusada na
    // leitura em vez de virar um agregado inválido em memória; o teste que
    // constrói essa quebra está em
    // `02-ddd/domain/model/prescription-invariant.spec.ts`.
    const items = itemRows.rows.map((itemRow) =>
      PrescriptionItem.of(
        new PrescribedMedication({
          medicationId: MedicationId.of(itemRow.medication_id),
          activeIngredient: ActiveIngredientId.of(itemRow.active_ingredient),
          controlled: itemRow.controlled,
          maxDailyDose: toNumber(itemRow.max_daily_dose, 'max_daily_dose'),
          maxDurationDays: itemRow.max_duration_days,
          unit: itemRow.medication_unit,
        }),
        Dosage.of({
          amount: toNumber(itemRow.amount, 'amount'),
          unit: itemRow.unit,
          frequencyPerDay: itemRow.frequency_per_day,
          durationDays: itemRow.duration_days,
        }),
        // `reconstitute` E NÃO `of`, e a diferença é a mesma que separa
        // `Prescription.reconstitute` de `Prescription.issue`: R10 compara o
        // texto com um mínimo que vive no CÓDIGO e não na linha. Reavaliá-la
        // na leitura faria uma receita aceita em março deixar de poder ser
        // LIDA em abril se o mínimo subisse. R3 e R5 continuam sendo
        // reavaliadas logo acima porque os limites delas estão gravados na
        // própria linha, e por isso não mudam debaixo da receita.
        itemRow.substitution_refusal_reason === null
          ? null
          : SubstitutionRefusalReason.reconstitute(itemRow.substitution_refusal_reason),
      ),
    )

    return Prescription.reconstitute({
      id: PrescriptionId.of(row.id),
      patientId: PatientId.of(row.patient_id),
      prescribedBy: PractitionerId.of(row.prescribed_by),
      issuedOn: PrescriptionDate.parse(row.issued_on),
      items,
      renewedFrom: row.renewed_from === null ? null : PrescriptionId.of(row.renewed_from),
      authorization: authorizationOf(row),
    })
  }
}
