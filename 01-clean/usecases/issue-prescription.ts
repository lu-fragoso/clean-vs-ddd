import { HealthPlanFormulary } from '../entities/health-plan.ts'
import { PrescriptionRules } from '../entities/prescription-rules.ts'
import type { SecondPrescriberPolicy } from '../entities/second-prescriber-policy.ts'
import type { IssuePrescriptionCommand } from './commands.ts'
import type { PrescriptionOutcome } from './outcome.ts'
import type { DrugInteractionRepository } from './ports/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from './ports/health-plan-formulary-repository.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'
import type { PrescriptionAssembler } from './prescription-assembler.ts'

/**
 * O interactor de emissão. Ele ORQUESTRA e não decide: montar as entidades é do
 * assembler, dizer se a prescrição é válida é das regras em `entities/`,
 * guardar é da *port*. O que sobra para esta classe é a sequência — e essa
 * sequência é exatamente a regra de aplicação que a Arquitetura Limpa coloca
 * neste anel.
 *
 * Uma prescrição recusada NÃO é persistida. É a única decisão de negócio que
 * mora aqui, e ela é de aplicação e não de empresa: "o que fazer com uma
 * prescrição inválida" depende do sistema, enquanto "esta prescrição é
 * inválida" não depende.
 */
export class IssuePrescriptionUseCase {
  constructor(
    private readonly assembler: PrescriptionAssembler,
    private readonly interactions: DrugInteractionRepository,
    private readonly prescriptions: PrescriptionRepository,
    /**
     * A política de R7, da mudança #1. Ela entra por construtor, como a de
     * renovação entra no outro interactor: o limiar é dado do seed, e quem
     * lê o seed é o anel de fora.
     */
    private readonly secondPrescriber: SecondPrescriberPolicy,
    private readonly formularies: HealthPlanFormularyRepository,
  ) {}

  async execute(command: IssuePrescriptionCommand): Promise<PrescriptionOutcome> {
    const prescription = await this.assembler.assemble(command)

    // A PORTA NOVA DESTA MUDANÇA, e a tradução da ausência num lugar só.
    //
    // A *port* devolve `null` quando o plano não tem formulário cadastrado —
    // "não existe" é resposta legítima de um repositório. O que fazer com essa
    // ausência é regra de empresa, está no requisito, e por isso ela vira
    // `HealthPlanFormulary.empty(...)`, com esse nome: plano sem formulário é
    // formulário VAZIO, e portanto tudo exige justificativa. Um `?? []` aqui
    // esconderia uma regra atrás de um valor padrão.
    const formulary =
      (await this.formularies.findByPlan(prescription.patient.healthPlanId)) ??
      HealthPlanFormulary.empty(prescription.patient.healthPlanId)

    const rules = new PrescriptionRules(
      await this.interactions.index(),
      this.secondPrescriber,
      formulary,
    )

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
