// A *port* `IdentifierGenerator` sobre uma sequência do Postgres.
//
// ELA TROCA JUNTO COM O REPOSITÓRIO, e não por simetria: a implementação em
// memória reinicia em 1 a cada processo, e com persistência de verdade a
// segunda subida colidiria com a chave primária da primeira. A porta já previa
// isso — "um dia a do Postgres pode ser uma `sequence` do banco" está escrito
// em `usecases/ports/identifier-generator.ts` desde o baseline.
//
// O FORMATO É O MESMO da implementação em memória (`presc-0001`), de propósito:
// a troca de infraestrutura não é lugar de mudar o formato de uma identidade
// que a borda REST devolve e a verificação por `curl` compara.
import type { PrescriptionId } from '../../entities/prescription.ts'
import type { IdentifierGenerator } from '../../usecases/ports/identifier-generator.ts'
import type { Pool } from 'pg'

export class PostgresIdentifierGenerator implements IdentifierGenerator {
  constructor(
    private readonly pool: Pool,
    private readonly prefix = 'presc',
  ) {}

  async nextPrescriptionId(): Promise<PrescriptionId> {
    // `nextval` chega como string porque a sequência é `bigint` e o driver não
    // arrisca perder precisão num `number`.
    const result = await this.pool.query<{ value: string }>(
      "SELECT nextval('clean.prescription_identity') AS value",
    )
    const value = result.rows[0]?.value
    if (value === undefined) throw new Error('the identity sequence returned no row')
    return `${this.prefix}-${value.padStart(4, '0')}`
  }
}
