// A RAIZ DO AGREGADO.
//
// Esta classe é o lugar onde este lado do repositório tem algo a dizer que o
// outro não tem, e por isso o que segue é a decisão de modelagem escrita por
// extenso.
//
// NÃO EXISTE CAMINHO PÚBLICO QUE PRODUZA UMA PRESCRIÇÃO INVÁLIDA. O construtor
// é privado. As únicas portas são `issue` e `renew`, e as duas avaliam as
// regras ANTES de chamar o construtor — uma recusa sai como exceção, não como
// objeto. A consequência prática é que nenhum consumidor precisa lembrar de
// validar: não há estado inválido para validar, porque ele não chega a ser
// construído. O spec `02-ddd/domain/model/prescription-invariant.spec.ts`
// assere exatamente isso, varrendo a superfície pública da classe.
//
// ONDE CADA REGRA MORA, E POR QUÊ:
//
//   R1 (alergia)   — aqui. É sobre a relação entre o CONJUNTO prescrito e o
//                    paciente; nenhum item sozinho sabe quem vai tomá-lo.
//   R2 (interação) — aqui, com o cálculo delegado ao serviço de domínio
//                    `SevereInteractionPolicy`. É a invariante que JUSTIFICA a
//                    fronteira do agregado: ela só pode ser avaliada sobre o
//                    conjunto inteiro, e é por isso que os itens não podem ser
//                    adicionados um a um por fora.
//   R3, R5         — em `PrescriptionItem`. São sobre um item contra os limites
//                    do seu próprio medicamento.
//   R4 (controlado)— aqui. É sobre o conjunto contra o prescritor.
//   R6 (renovação) — aqui, em `renew`. É sobre a prescrição inteira contra uma
//                    data e uma política.
//   R8, R9         — aqui. São sobre cada item contra o FORMULÁRIO DO PLANO do
//                    paciente, e o formulário é fato de um terceiro que o item
//                    não tem como carregar consigo. Pela mesma razão de R1: a
//                    regra mora onde está quem recebeu o fato.
//   R10            — em `SubstitutionRefusalReason`. É sobre o texto da
//                    justificativa contra um mínimo, e quem tem os dados dela
//                    é ela mesma.
//
// SOBRE A IDENTIDADE. `PrescriptionId` vem de fora, de
// `PrescriptionRepository.nextIdentity()` — a identidade é alocada pelo
// repositório e entregue ao agregado, que é o padrão de identidade antecipada.
// Uma entidade sem identidade não é uma entidade, então ela entra no
// construtor e não é inventada depois. Consequência assumida: uma emissão
// recusada consome uma identidade e deixa um buraco na sequência. É visível e
// é barato; o contrário exigiria construir o agregado sem identidade para só
// depois dar uma a ele.
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { InvariantViolation } from '../errors/invariant-violation.ts'
import { PrescriptionItem } from './prescription-item.ts'
import type { Dosage } from './dosage.ts'
import type { SubstitutionRefusalReason } from './substitution-refusal-reason.ts'
import type { MedicationId, PatientId, PractitionerId, PrescriptionId } from './identifiers.ts'
import type { PrescribingContext } from './prescribing-context.ts'
import type { PrescriptionDate } from './prescription-date.ts'
import type { RenewalPolicy } from './renewal-policy.ts'

export interface PrescriptionLine {
  readonly medicationId: MedicationId
  readonly dosage: Dosage
  /**
   * A justificativa de não-substituição da linha, ou `null` quando não há.
   *
   * OBRIGATÓRIA E NULÁVEL, nunca opcional: ver `PrescriptionItem`. Quem monta
   * uma linha declara a ausência em vez de omiti-la, e um ponto de construção
   * novo que esquecesse do campo não compila.
   */
  readonly substitutionRefusalReason: SubstitutionRefusalReason | null
}

export interface PrescriptionOrder {
  readonly id: PrescriptionId
  readonly issuedOn: PrescriptionDate
  readonly lines: readonly PrescriptionLine[]
}

export interface RenewalOrder {
  readonly id: PrescriptionId
  readonly renewedOn: PrescriptionDate
  readonly policy: RenewalPolicy
}

export class Prescription {
  private constructor(
    readonly id: PrescriptionId,
    readonly patientId: PatientId,
    readonly prescribedBy: PractitionerId,
    readonly issuedOn: PrescriptionDate,
    private readonly lines: readonly PrescriptionItem[],
    readonly renewedFrom: PrescriptionId | null,
  ) {}

  /**
   * A emissão. É o único caminho de criação, e ele recusa antes de construir.
   *
   * `patientId` e `prescribedBy` saem do CONTEXTO e não do pedido: repeti-los
   * no pedido abriria a possibilidade de o agregado validar contra um paciente
   * e registrar outro.
   */
  static issue(order: PrescriptionOrder, context: PrescribingContext): Prescription {
    if (order.lines.length === 0) {
      throw new InvariantViolation('a prescription with no item is not a prescription')
    }

    // R3 e R5 disparam aqui dentro, item a item.
    const items = order.lines.map((line) =>
      PrescriptionItem.of(
        context.medication(line.medicationId).asPrescribed(),
        line.dosage,
        line.substitutionRefusalReason,
      ),
    )

    // R1 — alergia, por princípio ativo e nunca por marca.
    for (const item of items) {
      if (context.patient.isAllergicTo(item.activeIngredient)) {
        throw PrescriptionRejected.allergyConflict(item.activeIngredient)
      }
    }

    // R8 e R9 — a cobertura do formulário do plano, item a item.
    //
    // AS DUAS SÃO A MESMA PERGUNTA VISTA DOS DOIS LADOS, e por isso estão no
    // mesmo laço: um item fora do formulário precisa de justificativa, e um
    // item dentro dele não pode trazer uma. Separá-las em dois laços sobre a
    // mesma lista deixaria quem lê sem ver que elas particionam o caso.
    for (const item of items) {
      const covered = context.formulary.covers(item.activeIngredient)
      if (!covered && !item.hasSubstitutionRefusalReason) {
        throw PrescriptionRejected.uncoveredWithoutJustification(
          item.medicationId,
          item.activeIngredient,
          context.formulary.healthPlanId,
        )
      }
      if (covered && item.hasSubstitutionRefusalReason) {
        throw PrescriptionRejected.unnecessarySubstitutionReason(
          item.medicationId,
          context.formulary.healthPlanId,
        )
      }
    }

    // R2 — a invariante que justifica a fronteira deste agregado. O cálculo é
    // do serviço de domínio; a decisão é daqui.
    const conflict = context.interactions.firstSevereConflict(
      items.map((item) => item.activeIngredient),
    )
    if (conflict !== null) {
      throw PrescriptionRejected.drugInteraction(conflict.one, conflict.other)
    }

    // R4 — controlado exige prescritor licenciado.
    if (
      items.some((item) => item.isControlled) &&
      !context.prescriber.mayPrescribeControlledMedication()
    ) {
      throw PrescriptionRejected.controlledLicenseRequired(context.prescriber.id)
    }

    return new Prescription(
      order.id,
      context.patient.id,
      context.prescriber.id,
      order.issuedOn,
      items,
      null,
    )
  }

  /**
   * A renovação: R6, nas suas duas metades, com um código só.
   *
   * Devolve uma prescrição NOVA, com identidade própria e apontando para esta
   * como origem. Renovar não muda a receita antiga — o que aconteceu ontem
   * continua tendo acontecido —, e por isso nada aqui é mutação.
   */
  renew(order: RenewalOrder): Prescription {
    if (this.containsControlledMedication()) {
      throw PrescriptionRejected.renewalWindowExpired(
        `prescription ${this.id} contains a controlled item and may never be renewed`,
      )
    }
    if (!order.policy.allowsRenewalOn(this.issuedOn, order.renewedOn)) {
      throw PrescriptionRejected.renewalWindowExpired(
        `prescription ${this.id} was issued on ${this.issuedOn.toString()} and could be renewed ` +
          `up to ${order.policy.lastDayFor(this.issuedOn).toString()}, not on ${order.renewedOn.toString()}`,
      )
    }
    return new Prescription(
      order.id,
      this.patientId,
      this.prescribedBy,
      order.renewedOn,
      this.lines,
      this.id,
    )
  }

  containsControlledMedication(): boolean {
    return this.lines.some((item) => item.isControlled)
  }

  /** Cópia: os itens não saem do agregado numa lista que alguém possa alterar. */
  get items(): readonly PrescriptionItem[] {
    return [...this.lines]
  }

  get itemCount(): number {
    return this.lines.length
  }
}
