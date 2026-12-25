import type { PrescriptionId } from '../../entities/prescription.ts'

/**
 * A identidade entra por *port* porque `Math.random()` e `Date.now()` estão
 * proibidos em qualquer caminho que produza artefato versionado, e um
 * `crypto.randomUUID()` escondido dentro do caso de uso faria a tabela de
 * conformidade produzir bytes diferentes a cada execução.
 *
 * Com a identidade do lado de fora, o adaptador decide: a implementação em
 * memória é uma sequência, e um dia a do Postgres pode ser uma `sequence` do
 * banco. O caso de uso não muda em nenhum dos dois casos.
 */
export interface IdentifierGenerator {
  nextPrescriptionId(): Promise<PrescriptionId>
}
