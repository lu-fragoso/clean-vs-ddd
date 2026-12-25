/**
 * Os tokens que só o anel de fora precisa conhecer: as *ports* de saída, o
 * dado do seed e a política de renovação.
 *
 * Os dois tokens dos casos de uso ficam em `adapters/injection-tokens.ts`,
 * porque o controller precisa deles e o controller não pode importar nada deste
 * anel — ver `clean-adapters-inward`.
 */
export const SEED_DATA = 'SEED_DATA'
export const PATIENT_REPOSITORY = 'PATIENT_REPOSITORY'
export const MEDICATION_REPOSITORY = 'MEDICATION_REPOSITORY'
export const PRACTITIONER_REPOSITORY = 'PRACTITIONER_REPOSITORY'
export const DRUG_INTERACTION_REPOSITORY = 'DRUG_INTERACTION_REPOSITORY'
export const HEALTH_PLAN_FORMULARY_REPOSITORY = 'HEALTH_PLAN_FORMULARY_REPOSITORY'
export const PRESCRIPTION_REPOSITORY = 'PRESCRIPTION_REPOSITORY'
export const IDENTIFIER_GENERATOR = 'IDENTIFIER_GENERATOR'
export const PRESCRIPTION_ASSEMBLER = 'PRESCRIPTION_ASSEMBLER'
export const RENEWAL_POLICY = 'RENEWAL_POLICY'
export const SECOND_PRESCRIBER_POLICY = 'SECOND_PRESCRIBER_POLICY'
