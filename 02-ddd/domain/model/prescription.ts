// A RAIZ DO AGREGADO.
//
// Esta classe é o lugar onde este lado do repositório tem algo a dizer que o
// outro não tem, e por isso o que segue é a decisão de modelagem escrita por
// extenso.
//
// NÃO EXISTE CAMINHO PÚBLICO QUE PRODUZA UMA PRESCRIÇÃO INVÁLIDA. O construtor
// é privado. As portas de criação são `issue`, `renew` e — desde a troca de
// infraestrutura — `reconstitute`, e as três avaliam as regras que lhes cabem
// ANTES de chamar o construtor; uma recusa sai como exceção, não como objeto.
// O que `reconstitute` reavalia e o que ela deliberadamente não reavalia está
// escrito nela, e o guarda estrutural do spec de invariante cobre as três pelo
// nome. A consequência prática é que nenhum consumidor precisa lembrar de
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
//   R7 (2º prescritor, da MUDANÇA #1) — aqui. É sobre o conjunto contra a
//                    autorização que veio no pedido, com o limiar vindo do
//                    contexto. O cálculo é de `SecondPrescriberPolicy`; a
//                    decisão é daqui, como em R2.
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
import type { SecondPrescriberAuthorization } from './second-prescriber-authorization.ts'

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
  /**
   * A autorização de um segundo prescritor, da MUDANÇA #1.
   *
   * Ela entra no PEDIDO e não no contexto porque é algo que quem prescreve
   * apresenta, e não um fato carregado de fora. Opcional, porque a imensa
   * maioria das prescrições não tem nenhuma.
   */
  readonly authorization?: SecondPrescriberAuthorization
}

export interface RenewalOrder {
  readonly id: PrescriptionId
  readonly renewedOn: PrescriptionDate
  readonly policy: RenewalPolicy
}

/**
 * O estado de uma prescrição JÁ EMITIDA, como ela volta da persistência.
 *
 * Ele existe por causa da troca de infraestrutura, e o custo está declarado:
 * `reconstitute` é uma porta de criação a mais nesta classe, e o guarda
 * estrutural de `prescription-invariant.spec.ts` — que exigia `['issue']` e
 * nada mais — teve de ser reescrito para admiti-la. Esses são arquivos do
 * DOMÍNIO, e eles entram em `infraSwap.ddd.outsideInfraFilesChanged`.
 *
 * A ALTERNATIVA EXAMINADA E RECUSADA era reconstruir pela própria `issue`. Ela
 * não funciona, e o motivo é de modelagem e não de ergonomia: reconstituição
 * NÃO É CRIAÇÃO. `issue` exige um `PrescribingContext` — o paciente de hoje, o
 * catálogo de interações de hoje — e reavaliaria R1, R2 e R4 contra ele. Uma
 * receita emitida e aceita em março passaria a ser recusada ao ser LIDA em
 * abril porque uma interação nova entrou no catálogo, o que reescreveria o
 * passado. `issue` também não tem como devolver uma prescrição com
 * `renewedFrom` preenchido.
 */
export interface PrescriptionSnapshot {
  readonly id: PrescriptionId
  readonly patientId: PatientId
  readonly prescribedBy: PractitionerId
  readonly issuedOn: PrescriptionDate
  readonly items: readonly PrescriptionItem[]
  readonly renewedFrom: PrescriptionId | null
  /**
   * O dado novo da mudança #1. Ele aparece aqui e não em `PrescriptionOrder`
   * com o mesmo nome por acaso: no pedido a autorização é algo que quem
   * prescreve APRESENTA e que R7 avalia; no snapshot ela é um fato já
   * avaliado, que volta inteiro do banco sem ser julgado de novo.
   */
  readonly authorization: SecondPrescriberAuthorization | null
}

export class Prescription {
  private constructor(
    readonly id: PrescriptionId,
    readonly patientId: PatientId,
    readonly prescribedBy: PractitionerId,
    readonly issuedOn: PrescriptionDate,
    private readonly lines: readonly PrescriptionItem[],
    readonly renewedFrom: PrescriptionId | null,
    /**
     * O DADO NOVO da mudança #1, guardado dentro do agregado.
     *
     * É campo e não `get`, como `renewedFrom`: não há cálculo para esconder.
     * Sendo campo, ele também não aparece no protótipo — e o guarda
     * estrutural de `prescription-invariant.spec.ts`, que pina a lista de
     * membros da instância, continua falando do que ele existe para proteger:
     * os caminhos de criação e a ausência de mutação.
     */
    readonly authorization: SecondPrescriberAuthorization | null,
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

    // R7 — controlado acima do limiar exige um SEGUNDO prescritor. O cálculo
    // é da política do contexto; a decisão é daqui, como em R2.
    const authorization = order.authorization ?? null
    const needsSecondPrescriber = context.secondPrescriber.firstItemRequiringSecondPrescriber(items)
    if (needsSecondPrescriber !== null) {
      if (authorization === null) {
        throw PrescriptionRejected.secondPrescriberAuthorizationRequired(
          `${needsSecondPrescriber.medicationId} is controlled and was prescribed for ` +
            `${needsSecondPrescriber.dosage.durationDays} days, above the ` +
            `${context.secondPrescriber.aboveDurationDays} day threshold, with no second ` +
            'prescriber authorization',
        )
      }
      if (!authorization.isFrom(context.prescriber.id)) {
        throw PrescriptionRejected.secondPrescriberAuthorizationRequired(
          `practitioner ${authorization.authorizedBy} prescribed and authorized the same ` +
            'prescription; a second prescriber who is the first prescriber is not a second ' +
            'prescriber',
        )
      }
    }

    return new Prescription(
      order.id,
      context.patient.id,
      context.prescriber.id,
      order.issuedOn,
      items,
      null,
      authorization,
    )
  }

  /**
   * A RECONSTITUIÇÃO: o caminho de volta, da persistência para o agregado.
   *
   * O QUE ELA GARANTE E O QUE ELA NÃO GARANTE, dito por extenso porque é uma
   * porta a mais numa classe que tinha uma só:
   *
   *   GARANTE — cada item continua passando por `PrescriptionItem.of`, que
   *   avalia R3 e R5 contra os limites gravados DENTRO do próprio item
   *   (`PrescribedMedication`, a cópia por valor feita na emissão). Uma linha
   *   corrompida no banco — duração acima do teto que a própria linha declara
   *   — é recusada na leitura em vez de virar um agregado inválido em memória.
   *   Há teste que constrói essa quebra.
   *
   *   NÃO GARANTE — R1, R2 e R4 não são reavaliadas. Elas dependem do
   *   contexto (paciente, catálogo de interações, prescritor), e reavaliá-las
   *   na leitura faria uma receita válida em março virar inválida em abril
   *   porque o catálogo mudou. Elas foram avaliadas na emissão, que é quando
   *   a decisão clínica aconteceu.
   *
   * Por isso ela é `reconstitute` e não `of`, `fromRaw` ou `restore`: o nome
   * diz que o agregado está voltando a existir, não nascendo.
   */
  static reconstitute(snapshot: PrescriptionSnapshot): Prescription {
    if (snapshot.items.length === 0) {
      throw new InvariantViolation(
        `stored prescription ${snapshot.id} has no item, and a prescription with no item is not a prescription`,
      )
    }
    return new Prescription(
      snapshot.id,
      snapshot.patientId,
      snapshot.prescribedBy,
      snapshot.issuedOn,
      snapshot.items,
      snapshot.renewedFrom,
      snapshot.authorization,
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
      // A autorização acompanha os itens que ela autorizou. Na prática ela é
      // sempre `null` aqui, porque R6 recusa renovar qualquer prescrição com
      // item controlado e R7 só se aplica a controlados — mas escrever
      // `null` nesta linha seria apagar um dado por uma coincidência entre
      // duas regras, e a coincidência pode deixar de valer.
      this.authorization,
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
