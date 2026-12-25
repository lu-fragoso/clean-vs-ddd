import type { DrugInteractionIndex } from './drug-interaction.ts'
import type { Prescription } from './prescription.ts'
import { ruleViolation, type RuleViolation } from './rule-violation.ts'

/**
 * As cinco regras de emissão (R1 a R5), compostas.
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
  constructor(private readonly interactions: DrugInteractionIndex) {}

  firstViolation(prescription: Prescription): RuleViolation | null {
    return (
      this.allergyConflict(prescription) ??
      this.controlledLicense(prescription) ??
      this.maxDuration(prescription) ??
      this.dailyDose(prescription) ??
      this.severeInteraction(prescription)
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
