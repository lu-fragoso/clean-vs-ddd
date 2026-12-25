// O contexto da prescrição: tudo de que `Prescription.issue` precisa para
// decidir, e nada mais.
//
// ELE EXISTE PARA RESOLVER UMA TENSÃO REAL DO DDD, e não para empacotar
// argumentos. O agregado precisa das alergias do paciente (R1), da licença do
// prescritor (R4) e do catálogo de interações (R2) — três coisas que vivem fora
// da fronteira dele. As saídas possíveis eram:
//
//   a) o agregado buscar o que falta por um repositório. Mata a ignorância de
//      persistência e torna a invariante assíncrona.
//   b) um validador externo olhar a prescrição pronta e aprovar. Tira a
//      invariante da fronteira do agregado, que é a única coisa que este lado
//      do repositório tem a dizer que o outro não tem.
//   c) o chamador ENTREGAR o que o agregado precisa, já carregado, e o agregado
//      decidir sozinho.
//
// (c) é esta classe. A camada de aplicação monta o contexto a partir dos
// repositórios; o agregado recebe fatos e decide. O agregado continua sem
// conhecer persistência, e a decisão continua dentro dele.
//
// `Patient` e `Practitioner` entram inteiros, e não como `allergies: string[]`
// e `hasLicence: boolean`, de propósito: achatá-los aqui seria perguntar a
// pergunta por eles e devolver só a resposta — o comportamento sairia das duas
// entidades e passaria para quem monta o contexto.
import type { HealthPlanFormulary } from './health-plan-formulary.ts'
import type { Patient } from './patient.ts'
import type { Practitioner } from './practitioner.ts'
import type { Medication } from './medication.ts'
import type { MedicationId } from './identifiers.ts'
import type { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'
import type { SecondPrescriberPolicy } from './second-prescriber-policy.ts'
import { InvariantViolation } from '../errors/invariant-violation.ts'

export interface PrescribingContextAttributes {
  readonly patient: Patient
  readonly prescriber: Practitioner
  readonly medications: readonly Medication[]
  readonly interactions: SevereInteractionPolicy
  /**
   * O limiar de R7, acrescentado pela MUDANÇA #1.
   *
   * Ele entra no CONTEXTO e não no pedido porque é um fato carregado de fora
   * — política vinda do seed —, e não algo que quem prescreve escolhe. É o
   * mesmo lugar em que `interactions` já estava, pela mesma razão. O
   * atributo é OBRIGATÓRIO: um padrão silencioso deixaria qualquer chamador
   * montar um contexto sem R7 e o agregado aceitaria uma prescrição que a
   * regra recusa.
   */
  readonly secondPrescriber: SecondPrescriberPolicy
  /**
   * O formulário do plano do paciente, JÁ RESOLVIDO.
   *
   * Ele entra aqui pela mesma razão que o catálogo de interações: é um fato de
   * fora da fronteira do agregado de que a invariante precisa, e as três
   * saídas possíveis são as mesmas descritas no topo deste arquivo. A escolhida
   * continua sendo (c) — o chamador entrega o que o agregado precisa, já
   * carregado —, e é ela que mantém `Prescription.issue` síncrono e a decisão
   * dentro do agregado.
   *
   * ELE NUNCA É `null`. Um plano sem formulário cadastrado chega aqui como
   * `HealthPlanFormulary.empty(...)`, com esse nome, resolvido pela camada de
   * aplicação. `null` aqui obrigaria o agregado a decidir o que fazer com uma
   * ausência de carregamento, que é decisão de quem carrega.
   */
  readonly formulary: HealthPlanFormulary
}

export class PrescribingContext {
  private readonly medicationsById: ReadonlyMap<MedicationId, Medication>

  private constructor(
    readonly patient: Patient,
    readonly prescriber: Practitioner,
    readonly interactions: SevereInteractionPolicy,
    readonly secondPrescriber: SecondPrescriberPolicy,
    readonly formulary: HealthPlanFormulary,
    medications: readonly Medication[],
  ) {
    this.medicationsById = new Map(medications.map((medication) => [medication.id, medication]))
  }

  static of(attributes: PrescribingContextAttributes): PrescribingContext {
    return new PrescribingContext(
      attributes.patient,
      attributes.prescriber,
      attributes.interactions,
      attributes.secondPrescriber,
      attributes.formulary,
      attributes.medications,
    )
  }

  /**
   * Um medicamento do contexto, por identidade.
   *
   * Falta de medicamento no contexto é erro de QUEM MONTOU O CONTEXTO, não
   * recusa clínica: por isso `InvariantViolation` e não `PrescriptionRejected`.
   * Devolver `null` aqui empurraria a decisão para o agregado e faria uma falha
   * de carregamento parecer uma regra de negócio.
   */
  medication(id: MedicationId): Medication {
    const medication = this.medicationsById.get(id)
    if (medication === undefined) {
      throw new InvariantViolation(
        `${id} was prescribed but is not in the prescribing context; the context is incomplete`,
      )
    }
    return medication
  }
}
