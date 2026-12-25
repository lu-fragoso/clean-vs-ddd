import { Dosage } from '../entities/dosage.ts'
import { Prescription, PrescriptionItem } from '../entities/prescription.ts'
import { PrescriptionDate } from '../entities/prescription-date.ts'
import { SecondPrescriberAuthorization } from '../entities/second-prescriber-authorization.ts'
import { SubstitutionRefusalReason } from '../entities/substitution-refusal-reason.ts'
import type { IssuePrescriptionCommand } from './commands.ts'
import { UnknownReferenceError } from './errors.ts'
import type { IdentifierGenerator } from './ports/identifier-generator.ts'
import type { MedicationRepository } from './ports/medication-repository.ts'
import type { PatientRepository } from './ports/patient-repository.ts'
import type { PractitionerRepository } from './ports/practitioner-repository.ts'

/**
 * Transforma um comando de tipos primitivos nas entidades que as regras
 * esperam: resolve as referências pelas *ports*, constrói os objetos de valor e
 * pede o identificador ao gerador.
 *
 * Ele existe porque emissão e renovação precisam exatamente do mesmo trabalho,
 * e duplicá-lo nos dois interactors criaria o risco de os dois divergirem em
 * silêncio — que é o jeito mais discreto de duas metades da mesma suíte
 * passarem a testar coisas diferentes.
 *
 * NÃO é um caso de uso: não decide nada e não persiste nada. É um colaborador
 * da camada de aplicação, e está no mesmo anel que quem o usa.
 */
export class PrescriptionAssembler {
  constructor(
    private readonly patients: PatientRepository,
    private readonly medications: MedicationRepository,
    private readonly practitioners: PractitionerRepository,
    private readonly identifiers: IdentifierGenerator,
  ) {}

  async assemble(command: IssuePrescriptionCommand): Promise<Prescription> {
    const patient = await this.patients.findById(command.patientId)
    if (patient === null) throw new UnknownReferenceError('patient', command.patientId)

    const prescriber = await this.practitioners.findById(command.prescribedBy)
    if (prescriber === null) throw new UnknownReferenceError('practitioner', command.prescribedBy)

    const items: PrescriptionItem[] = []
    for (const input of command.items) {
      const medication = await this.medications.findById(input.medicationId)
      if (medication === null) throw new UnknownReferenceError('medication', input.medicationId)
      items.push(
        new PrescriptionItem(
          medication,
          new Dosage(
            input.dosage.amount,
            input.dosage.unit,
            input.dosage.frequencyPerDay,
            input.dosage.durationDays,
          ),
          // AUSENTE É AUSENTE; PRESENTE VIRA OBJETO DE VALOR. `undefined` e
          // `null` são as duas formas que um corpo JSON tem de dizer "não há
          // justificativa"; qualquer outra coisa é uma tentativa de
          // justificar, e R10 decide se ela serve. `''` e `'   '` são
          // tentativas que não servem, e tratá-las como ausência faria o
          // pedido ser recusado por R8 — "sem justificativa" — quando o que
          // houve foi uma justificativa vazia. Os dois casos têm código
          // próprio de propósito.
          input.substitutionRefusalReason === undefined ||
          input.substitutionRefusalReason === null
            ? null
            : new SubstitutionRefusalReason(input.substitutionRefusalReason),
        ),
      )
    }

    // O identificador é pedido ANTES da avaliação das regras, e portanto uma
    // prescrição recusada consome um número da sequência. É deliberado e
    // inócuo: nenhum campo de `medicao/results.json` depende do valor de um
    // identificador, e a alternativa — construir a entidade sem identidade para
    // dar uma depois — deixaria a entidade num estado que o resto do código
    // teria de saber tratar.
    const id = await this.identifiers.nextPrescriptionId()

    return new Prescription(
      id,
      patient,
      prescriber,
      PrescriptionDate.fromIso(command.issuedOn),
      items,
      await this.authorizationOf(command),
    )
  }

  /**
   * A autorização do comando, já como objeto de valor.
   *
   * O `practitionerId` de quem autoriza é RESOLVIDO pela *port*, como o do
   * prescritor: um segundo prescritor que não existe é referência
   * desconhecida, e não uma autorização válida. Sem esta busca, autorizar com
   * um id inventado passaria por R7 — a regra teria um buraco do tamanho de
   * uma string qualquer.
   *
   * O que esta função NÃO faz é decidir se a autorização vale: "quem autoriza
   * não pode ser quem prescreve" é regra de empresa e mora em
   * `SecondPrescriberAuthorization`.
   */
  private async authorizationOf(
    command: IssuePrescriptionCommand,
  ): Promise<SecondPrescriberAuthorization | null> {
    const input = command.authorization
    if (input === undefined) return null

    const authorizer = await this.practitioners.findById(input.authorizedBy)
    if (authorizer === null) throw new UnknownReferenceError('practitioner', input.authorizedBy)

    return new SecondPrescriberAuthorization(
      authorizer.id,
      PrescriptionDate.fromIso(input.authorizedOn),
    )
  }
}
