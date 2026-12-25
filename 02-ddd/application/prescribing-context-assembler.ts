// A montagem do contexto: a única parte da camada de aplicação que fala com
// mais de um repositório.
//
// É aqui que mora a tradução `string` → objeto de valor e a busca das raízes de
// agregado que o `Prescription.issue` precisa ter em mãos. Os dois serviços de
// aplicação dependem dela, e é isso que os mantém THIN: cada um faz três
// coisas — montar, delegar ao agregado, persistir — e nenhuma delas é regra de
// negócio.
//
// O QUE ESTA CLASSE NÃO FAZ, e a lista importa tanto quanto o que ela faz:
// nenhuma das seis regras é avaliada aqui. Ela não sabe o que é alergia, não
// compara dose com teto e não conhece severidade de interação. Se um dia uma
// condição de negócio aparecer neste arquivo, a invariante terá saído do
// agregado — e é esse o deslizamento que a arquitetura deste lado existe para
// tornar visível.
import { Dosage } from '../domain/model/dosage.ts'
import { InvariantViolation } from '../domain/errors/invariant-violation.ts'
import { MedicationId, PatientId, PractitionerId } from '../domain/model/identifiers.ts'
import { PrescribingContext } from '../domain/model/prescribing-context.ts'
import { PrescriptionDate } from '../domain/model/prescription-date.ts'
import { SecondPrescriberAuthorization } from '../domain/model/second-prescriber-authorization.ts'
import { HealthPlanFormulary } from '../domain/model/health-plan-formulary.ts'
import { SubstitutionRefusalReason } from '../domain/model/substitution-refusal-reason.ts'
import { SevereInteractionPolicy } from '../domain/services/severe-interaction-policy.ts'
import type { SecondPrescriberPolicy } from '../domain/model/second-prescriber-policy.ts'
import type { PrescriptionLine } from '../domain/model/prescription.ts'
import type { DrugInteractionRepository } from '../domain/repositories/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from '../domain/repositories/health-plan-formulary-repository.ts'
import type { MedicationRepository } from '../domain/repositories/medication-repository.ts'
import type { PatientRepository } from '../domain/repositories/patient-repository.ts'
import type { PractitionerRepository } from '../domain/repositories/practitioner-repository.ts'
import type { IssuePrescriptionCommand } from './prescription-commands.ts'
import { UnknownReference } from './unknown-reference.ts'

export interface AssembledPrescription {
  readonly issuedOn: PrescriptionDate
  readonly lines: readonly PrescriptionLine[]
  readonly context: PrescribingContext
  /** `null` quando o comando não trouxe autorização nenhuma. */
  readonly authorization: SecondPrescriberAuthorization | null
}

export class PrescribingContextAssembler {
  constructor(
    private readonly patients: PatientRepository,
    private readonly practitioners: PractitionerRepository,
    private readonly medications: MedicationRepository,
    private readonly interactions: DrugInteractionRepository,
    /**
     * O limiar de R7, injetado como VALOR — do mesmo jeito que a janela de
     * renovação é injetada no serviço que a usa. Ele vem de
     * `policy.secondPrescriberAuthorizationAboveDays` no seed, e quem o lê é
     * a infraestrutura.
     */
    private readonly secondPrescriber: SecondPrescriberPolicy,
    private readonly formularies: HealthPlanFormularyRepository,
  ) {}

  async assemble(command: IssuePrescriptionCommand): Promise<AssembledPrescription> {
    // A forma do comando antes do conteúdo dele. O tipo promete `items`, e um
    // corpo JSON pode simplesmente não ter: sem este guarda o `.map` lança
    // `TypeError` e a borda devolve 500 para um pedido que ela devia recusar
    // com 400. É um `InvariantViolation` e não uma das seis recusas, porque um
    // comando sem itens não é um pedido que o domínio recuse — é um pedido que
    // ele não consegue ler.
    if (command === null || typeof command !== 'object' || !Array.isArray(command.items)) {
      throw new InvariantViolation('an issue command must carry a list of items')
    }

    const patientId = PatientId.of(command.patientId)
    const patient = await this.patients.findById(patientId)
    if (patient === null) throw UnknownReference.patient(command.patientId)

    const prescriberId = PractitionerId.of(command.prescribedBy)
    const prescriber = await this.practitioners.findById(prescriberId)
    if (prescriber === null) throw UnknownReference.practitioner(command.prescribedBy)

    const requested = command.items.map((item) => MedicationId.of(item.medicationId))
    const found = await this.medications.findAllByIds(requested)
    const foundIds = new Set<string>(found.map((medication) => medication.id))
    const missing = requested.filter((id) => !foundIds.has(id))
    if (missing.length > 0) throw UnknownReference.medications(missing)

    const catalogue = await this.interactions.catalogue()

    // A PORTA NOVA DESTA MUDANÇA, e a tradução da ausência num lugar só.
    //
    // O repositório devolve `null` quando o plano não tem formulário
    // cadastrado — "não existe" é resposta legítima de um repositório. O que
    // fazer com essa ausência é decisão de domínio, está no requisito, e por
    // isso ela vira `HealthPlanFormulary.empty(...)`, com esse nome: plano sem
    // formulário é formulário VAZIO, e portanto tudo exige justificativa. Um
    // `?? new Set()` aqui esconderia uma regra atrás de um valor padrão.
    const formulary =
      (await this.formularies.findByPlan(patient.healthPlanId)) ??
      HealthPlanFormulary.empty(patient.healthPlanId)

    return {
      issuedOn: PrescriptionDate.parse(command.issuedOn),
      lines: command.items.map((item) => ({
        medicationId: MedicationId.of(item.medicationId),
        dosage: Dosage.of(item.dosage),
        // AUSENTE É AUSENTE; PRESENTE PASSA PELO OBJETO DE VALOR. `undefined`
        // e `null` são as duas formas que um corpo JSON tem de dizer "não há
        // justificativa"; qualquer outra coisa é uma tentativa de justificar, e
        // R10 decide se ela serve. `''` e `'   '` são tentativas que não
        // servem, e tratá-las como ausência faria o pedido ser recusado por R8
        // — "sem justificativa" — quando o que houve foi uma justificativa
        // vazia. Os dois casos têm código próprio de propósito.
        substitutionRefusalReason:
          item.substitutionRefusalReason === undefined || item.substitutionRefusalReason === null
            ? null
            : SubstitutionRefusalReason.of(item.substitutionRefusalReason),
      })),
      context: PrescribingContext.of({
        patient,
        prescriber,
        medications: found,
        interactions: SevereInteractionPolicy.over(catalogue),
        secondPrescriber: this.secondPrescriber,
        formulary,
      }),
      authorization: await this.authorizationOf(command),
    }
  }

  /**
   * A autorização do comando, já como objeto de valor.
   *
   * QUEM AUTORIZA É RESOLVIDO PELO REPOSITÓRIO, como o prescritor é: um
   * segundo prescritor que não existe é referência desconhecida — pedido
   * malformado — e não uma autorização válida. Sem esta busca, autorizar com
   * um id inventado passaria por R7, e a regra teria um buraco do tamanho de
   * uma string qualquer.
   *
   * O que esta função NÃO faz é decidir se a autorização vale: "quem autoriza
   * não pode ser quem prescreve" é invariante do agregado e é lá que ela
   * dispara. Se essa condição aparecesse aqui, a invariante teria saído da
   * fronteira do agregado.
   */
  private async authorizationOf(
    command: IssuePrescriptionCommand,
  ): Promise<SecondPrescriberAuthorization | null> {
    const requested = command.authorization
    if (requested === undefined || requested === null) return null

    const authorizerId = PractitionerId.of(requested.authorizedBy)
    const authorizer = await this.practitioners.findById(authorizerId)
    if (authorizer === null) throw UnknownReference.practitioner(requested.authorizedBy)

    return SecondPrescriberAuthorization.given({
      authorizedBy: authorizer.id,
      authorizedOn: PrescriptionDate.parse(requested.authorizedOn),
    })
  }
}
