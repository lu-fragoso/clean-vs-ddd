// A *port* `PrescriptionRepository` sobre Postgres.
//
// É A ÚNICA PORTA QUE ESCREVE e, por isso, a coisa que a Task 5 troca. O que
// esta troca custou do lado de fora da infraestrutura é o número que
// `infraSwap.clean.outsideInfraFilesChanged` publica.
//
// AS OUTRAS QUATRO PORTAS CONTINUAM EM MEMÓRIA, lendo `fixtures/seed.json`.
// Paciente, medicamento, prescritor e interação são dado de REFERÊNCIA — o
// controle metodológico compartilhado pelas duas arquiteturas —, e trocá-los
// por tabelas faria as duas implementações divergirem do seed sem acrescentar
// nada à comparação. A consequência é visível aqui: reidratar uma prescrição
// exige buscar aqueles três de volta, porque a entidade `Prescription` do
// `01-clean` guarda os OBJETOS e não as identidades.
//
// SEM ORM. O mapeamento linha → entidade é escrito à mão logo abaixo, e é
// exatamente isso que `infraSwap.clean.mappingLines` conta.
import { Dosage } from '../../entities/dosage.ts'
import { Prescription, PrescriptionItem } from '../../entities/prescription.ts'
import { PrescriptionDate } from '../../entities/prescription-date.ts'
import { SecondPrescriberAuthorization } from '../../entities/second-prescriber-authorization.ts'
import { SubstitutionRefusalReason } from '../../entities/substitution-refusal-reason.ts'
import type { PrescriptionId } from '../../entities/prescription.ts'
import type { MedicationRepository } from '../../usecases/ports/medication-repository.ts'
import type { PatientRepository } from '../../usecases/ports/patient-repository.ts'
import type { PractitionerRepository } from '../../usecases/ports/practitioner-repository.ts'
import type { PrescriptionRepository } from '../../usecases/ports/prescription-repository.ts'
import type { Pool } from 'pg'

/**
 * Uma referência gravada que não existe mais no catálogo é DEFEITO, não recusa
 * clínica. Ela sobe como erro em vez de virar `null`: um `findById` que
 * devolvesse `null` porque o medicamento sumiu diria "esta prescrição não
 * existe", que é falso e é a pior resposta possível.
 */
export class DanglingPrescriptionReferenceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DanglingPrescriptionReferenceError'
  }
}

interface PrescriptionRow {
  readonly id: string
  readonly patient_id: string
  readonly prescriber_id: string
  readonly issued_on: string
  // O dado novo da mudança #1. As duas colunas são `NULL` juntas ou
  // preenchidas juntas; `authorizationOf` abaixo é o único lugar que decide o
  // que fazer com um par pela metade.
  readonly authorized_by: string | null
  readonly authorized_on: string | null
}

interface PrescriptionItemRow {
  readonly medication_id: string
  readonly amount: string
  readonly unit: string
  readonly frequency_per_day: number
  readonly duration_days: number
  readonly substitution_refusal_reason: string | null
}

/**
 * `numeric` chega do driver como STRING, para não perder precisão em valores
 * que o `double` arredondaria. Converter de volta é trabalho de mapeamento, e
 * fazê-lo num lugar só com falha explícita é mais barato que descobrir um
 * `NaN` dentro de uma regra de dose.
 */
function toNumber(raw: string | number, column: string): number {
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value)) {
    throw new DanglingPrescriptionReferenceError(`column ${column} is not a number: ${String(raw)}`)
  }
  return value
}

/**
 * A autorização da mudança #1, reconstruída do par de colunas.
 *
 * MEIO PAR É DEFEITO, não ausência. Um `authorized_by` sem `authorized_on`
 * significa que alguém escreveu metade do dado, e tratar isso como "não houve
 * autorização" apagaria em silêncio a informação de que R7 foi satisfeita.
 */
function authorizationOf(row: PrescriptionRow): SecondPrescriberAuthorization | null {
  if (row.authorized_by === null && row.authorized_on === null) return null
  if (row.authorized_by === null || row.authorized_on === null) {
    throw new DanglingPrescriptionReferenceError(
      `prescription ${row.id} has half an authorization: authorized_by=${String(row.authorized_by)}, ` +
        `authorized_on=${String(row.authorized_on)}`,
    )
  }
  return new SecondPrescriberAuthorization(
    row.authorized_by,
    PrescriptionDate.fromIso(row.authorized_on),
  )
}

export class PostgresPrescriptionRepository implements PrescriptionRepository {
  constructor(
    private readonly pool: Pool,
    private readonly patients: PatientRepository,
    private readonly medications: MedicationRepository,
    private readonly practitioners: PractitionerRepository,
  ) {}

  /**
   * Prescrição e itens numa TRANSAÇÃO só. Eles entram e saem juntos porque uma
   * prescrição com metade dos itens não é meia prescrição — é uma receita
   * errada, e R2 avaliada sobre um conjunto incompleto aceitaria o que o
   * conjunto inteiro recusa.
   */
  async save(prescription: Prescription): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `INSERT INTO clean.prescriptions
           (id, patient_id, prescriber_id, issued_on, authorized_by, authorized_on)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE
           SET patient_id = EXCLUDED.patient_id,
               prescriber_id = EXCLUDED.prescriber_id,
               issued_on = EXCLUDED.issued_on,
               authorized_by = EXCLUDED.authorized_by,
               authorized_on = EXCLUDED.authorized_on`,
        [
          prescription.id,
          prescription.patient.id,
          prescription.prescriber.id,
          prescription.issuedOn.toIso(),
          prescription.authorization?.authorizedBy ?? null,
          prescription.authorization?.authorizedOn.toIso() ?? null,
        ],
      )
      await client.query('DELETE FROM clean.prescription_items WHERE prescription_id = $1', [
        prescription.id,
      ])
      for (const [position, item] of prescription.items.entries()) {
        await client.query(
          `INSERT INTO clean.prescription_items
             (prescription_id, position, medication_id, amount, unit, frequency_per_day,
              duration_days, substitution_refusal_reason)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            prescription.id,
            position,
            item.medication.id,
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
      `SELECT id, patient_id, prescriber_id, to_char(issued_on, 'YYYY-MM-DD') AS issued_on,
              authorized_by, to_char(authorized_on, 'YYYY-MM-DD') AS authorized_on
         FROM clean.prescriptions
        WHERE id = $1`,
      [id],
    )
    const row = found.rows[0]
    if (row === undefined) return null

    const itemRows = await this.pool.query<PrescriptionItemRow>(
      `SELECT medication_id, amount, unit, frequency_per_day, duration_days,
              substitution_refusal_reason
         FROM clean.prescription_items
        WHERE prescription_id = $1
        ORDER BY position`,
      [id],
    )

    const patient = await this.patients.findById(row.patient_id)
    if (patient === null) {
      throw new DanglingPrescriptionReferenceError(`patient ${row.patient_id} is gone`)
    }
    const prescriber = await this.practitioners.findById(row.prescriber_id)
    if (prescriber === null) {
      throw new DanglingPrescriptionReferenceError(`practitioner ${row.prescriber_id} is gone`)
    }

    const items: PrescriptionItem[] = []
    for (const itemRow of itemRows.rows) {
      const medication = await this.medications.findById(itemRow.medication_id)
      if (medication === null) {
        throw new DanglingPrescriptionReferenceError(`medication ${itemRow.medication_id} is gone`)
      }
      items.push(
        new PrescriptionItem(
          medication,
          new Dosage(
            toNumber(itemRow.amount, 'amount'),
            itemRow.unit,
            itemRow.frequency_per_day,
            itemRow.duration_days,
          ),
          // `NULL` no banco é ausência de justificativa; qualquer texto volta
          // a ser objeto de valor. A reconstituição NÃO reavalia R10: o que
          // está gravado foi aceito quando foi emitido, e revalidá-lo na
          // LEITURA faria uma receita de março ser recusada em abril se o
          // mínimo mudasse. É a mesma razão pela qual `PrescribedMedication`
          // guarda cópia dos limites do outro lado do repositório.
          itemRow.substitution_refusal_reason === null
            ? null
            : new SubstitutionRefusalReason(itemRow.substitution_refusal_reason),
        ),
      )
    }

    return new Prescription(
      row.id,
      patient,
      prescriber,
      PrescriptionDate.fromIso(row.issued_on),
      items,
      authorizationOf(row),
    )
  }
}
