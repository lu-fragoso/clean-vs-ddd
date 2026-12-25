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
import { SevereInteractionPolicy } from '../domain/services/severe-interaction-policy.ts'
import type { PrescriptionLine } from '../domain/model/prescription.ts'
import type { DrugInteractionRepository } from '../domain/repositories/drug-interaction-repository.ts'
import type { MedicationRepository } from '../domain/repositories/medication-repository.ts'
import type { PatientRepository } from '../domain/repositories/patient-repository.ts'
import type { PractitionerRepository } from '../domain/repositories/practitioner-repository.ts'
import type { IssuePrescriptionCommand } from './prescription-commands.ts'
import { UnknownReference } from './unknown-reference.ts'

export interface AssembledPrescription {
  readonly issuedOn: PrescriptionDate
  readonly lines: readonly PrescriptionLine[]
  readonly context: PrescribingContext
}

export class PrescribingContextAssembler {
  constructor(
    private readonly patients: PatientRepository,
    private readonly practitioners: PractitionerRepository,
    private readonly medications: MedicationRepository,
    private readonly interactions: DrugInteractionRepository,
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

    return {
      issuedOn: PrescriptionDate.parse(command.issuedOn),
      lines: command.items.map((item) => ({
        medicationId: MedicationId.of(item.medicationId),
        dosage: Dosage.of(item.dosage),
      })),
      context: PrescribingContext.of({
        patient,
        prescriber,
        medications: found,
        interactions: SevereInteractionPolicy.over(catalogue),
      }),
    }
  }
}
