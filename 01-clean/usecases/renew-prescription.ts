import { PrescriptionRules } from '../entities/prescription-rules.ts'
import { PrescriptionDate } from '../entities/prescription-date.ts'
import type { RenewalPolicy } from '../entities/renewal-policy.ts'
import type { SecondPrescriberPolicy } from '../entities/second-prescriber-policy.ts'
import type { RenewPrescriptionCommand } from './commands.ts'
import type { PrescriptionOutcome } from './outcome.ts'
import type { DrugInteractionRepository } from './ports/drug-interaction-repository.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'
import type { PrescriptionAssembler } from './prescription-assembler.ts'

/**
 * O interactor de renovação.
 *
 * A ORDEM, declarada: primeiro a elegibilidade da renovação (R6), depois as
 * cinco regras de emissão (R1 a R5). O motivo é de leitura, não de resultado —
 * a tabela de conformidade garante que todo caso de recusa viola exatamente uma
 * regra, então nenhum número publicado depende desta escolha. Ela está escrita
 * porque "renovar uma prescrição que não pode ser renovada" é uma pergunta
 * anterior a "a prescrição renovada é válida".
 *
 * A renovação reemite: o resultado é uma prescrição NOVA, com identidade nova,
 * que mantém a data de emissão da original porque é dela que a janela de
 * validade é contada.
 */
export class RenewPrescriptionUseCase {
  constructor(
    private readonly assembler: PrescriptionAssembler,
    private readonly interactions: DrugInteractionRepository,
    private readonly prescriptions: PrescriptionRepository,
    private readonly renewalPolicy: RenewalPolicy,
    private readonly secondPrescriber: SecondPrescriberPolicy,
  ) {}

  async execute(command: RenewPrescriptionCommand): Promise<PrescriptionOutcome> {
    const prescription = await this.assembler.assemble(command.original)
    const renewedOn = PrescriptionDate.fromIso(command.renewedOn)

    const renewalViolation = this.renewalPolicy.firstViolation(prescription, renewedOn)
    if (renewalViolation !== null) {
      return {
        outcome: 'rejected',
        code: renewalViolation.code,
        detail: renewalViolation.detail,
      }
    }

    const rules = new PrescriptionRules(await this.interactions.index(), this.secondPrescriber)
    const violation = rules.firstViolation(prescription)
    if (violation !== null) {
      return { outcome: 'rejected', code: violation.code, detail: violation.detail }
    }

    await this.prescriptions.save(prescription)
    return {
      outcome: 'accepted',
      prescriptionId: prescription.id,
      issuedOn: prescription.issuedOn.toIso(),
      itemCount: prescription.items.length,
    }
  }
}
