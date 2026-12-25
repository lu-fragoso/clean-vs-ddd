import type { DrugInteractionIndex } from './drug-interaction.ts'
import type { Prescription } from './prescription.ts'
import { ruleViolation, type RuleViolation } from './rule-violation.ts'
import type { SecondPrescriberPolicy } from './second-prescriber-policy.ts'

/**
 * As seis regras de emissão (R1 a R5 e R7), compostas.
 *
 * Nenhum predicado é reimplementado aqui: cada um deles pertence à entidade que
 * tem o dado, e esta classe apenas os aplica numa ordem declarada. Se a
 * comparação de R3 estivesse escrita nesta linha em vez de em
 * `Medication.exceedsMaxDuration`, o teto do medicamento estaria sendo
 * interpretado longe do medicamento — e a Regra da Dependência continuaria
 * verde, porque o import ainda apontaria para dentro. Esse é um dos pontos
 * cegos do depcruise, nomeado no `.dependency-cruiser.js`.
 *
 * A ORDEM DE AVALIAÇÃO está fixada abaixo e é regra a regra, nunca item a item:
 * assim o código devolvido não depende da posição do item na lista. A tabela de
 * conformidade garante que todo caso de recusa viola EXATAMENTE UMA regra, de
 * modo que nenhum número publicado depende desta ordem — mas ela existe escrita
 * para que o comportamento seja o mesmo em toda execução.
 */
export class PrescriptionRules {
  constructor(
    private readonly interactions: DrugInteractionIndex,
    /**
     * R7 entrou na mudança #1 e entrou COMO COLABORADOR, não como um `if` novo
     * nesta classe: o limiar dela é política vinda do seed, do mesmo jeito que
     * o limiar de severidade de R2 é.
     *
     * ELE É OBRIGATÓRIO, e a escolha está declarada porque ela move um número
     * medido. Um parâmetro opcional com padrão `null` deixaria qualquer
     * chamador perder R7 em silêncio — a classe que compõe as regras tem de
     * receber todas elas. O preço é que todo ponto de construção passa a
     * entregar a política, inclusive os dos testes, e o replay da suíte da
     * `baseline` acusa isso. É quebra DENTRO da camada tocada, que é o balde
     * esperado e inofensivo do limiar pré-registrado.
     */
    private readonly secondPrescriber: SecondPrescriberPolicy,
  ) {}

  firstViolation(prescription: Prescription): RuleViolation | null {
    return (
      this.allergyConflict(prescription) ??
      this.controlledLicense(prescription) ??
      this.maxDuration(prescription) ??
      this.dailyDose(prescription) ??
      this.severeInteraction(prescription) ??
      this.secondPrescriberAuthorization(prescription)
    )
  }

  /** R1 — princípio ativo do item nas alergias do paciente. */
  private allergyConflict(prescription: Prescription): RuleViolation | null {
    for (const item of prescription.items) {
      if (!prescription.patient.isAllergicTo(item.medication.activeIngredient)) continue
      return ruleViolation(
        'ALLERGY_CONFLICT',
        `patient ${prescription.patient.id} is allergic to ${item.medication.activeIngredient}`,
      )
    }
    return null
  }

  /** R4 — medicamento controlado exige prescritor licenciado. */
  private controlledLicense(prescription: Prescription): RuleViolation | null {
    if (prescription.prescriber.canPrescribeControlled()) return null
    for (const item of prescription.items) {
      if (!item.medication.requiresControlledLicense()) continue
      return ruleViolation(
        'CONTROLLED_LICENSE_REQUIRED',
        `medication ${item.medication.id} is controlled and practitioner ${prescription.prescriber.id} holds no licence`,
      )
    }
    return null
  }

  /** R3 — duração acima do teto do medicamento. */
  private maxDuration(prescription: Prescription): RuleViolation | null {
    for (const item of prescription.items) {
      if (!item.medication.exceedsMaxDuration(item.dosage)) continue
      return ruleViolation(
        'MAX_DURATION_EXCEEDED',
        `${item.dosage.durationDays} days exceed the ${item.medication.maxDurationDays} day maximum of ${item.medication.id}`,
      )
    }
    return null
  }

  /** R5 — dose diária acima do teto do medicamento. */
  private dailyDose(prescription: Prescription): RuleViolation | null {
    for (const item of prescription.items) {
      if (!item.medication.exceedsMaxDailyDose(item.dosage)) continue
      return ruleViolation(
        'DAILY_DOSE_EXCEEDED',
        `${item.dosage.dailyDose()} ${item.medication.unit} per day exceed the ${item.medication.maxDailyDose} ${item.medication.unit} maximum of ${item.medication.id}`,
      )
    }
    return null
  }

  /**
   * R7 — medicamento controlado acima do limiar de duração exige a
   * autorização de um segundo prescritor. O cálculo é da política; o que esta
   * classe faz é declarar em que ordem ele entra.
   */
  private secondPrescriberAuthorization(prescription: Prescription): RuleViolation | null {
    return this.secondPrescriber.firstViolation(prescription)
  }

  /** R2 — a regra do CONJUNTO: dois itens com interação que recusa. */
  private severeInteraction(prescription: Prescription): RuleViolation | null {
    const found = this.interactions.findRejecting(prescription.activeIngredients())
    if (found === null) return null
    return ruleViolation(
      'DRUG_INTERACTION',
      `${found.pair[0]} and ${found.pair[1]} have a ${found.interaction.severity} interaction`,
    )
  }
}
