// Os sete códigos de recusa, em inglês, exatamente como aparecem em
// `docs/linguagem-ubiqua.md` e em `fixtures/conformance.json`.
//
// Eles são valores de DOMÍNIO e por isso moram no centro: um código de erro que
// nascesse na camada HTTP amarraria o vocabulário clínico ao protocolo que por
// acaso o transporta hoje.
export const RULE_VIOLATION_CODES = [
  'ALLERGY_CONFLICT',
  'DRUG_INTERACTION',
  'MAX_DURATION_EXCEEDED',
  'CONTROLLED_LICENSE_REQUIRED',
  'DAILY_DOSE_EXCEEDED',
  'RENEWAL_WINDOW_EXPIRED',
  // R7, da mudança #1: medicamento controlado acima do limiar de duração
  // exige a autorização de um segundo prescritor.
  'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
] as const

export type RuleViolationCode = (typeof RULE_VIOLATION_CODES)[number]

export interface RuleViolation {
  readonly code: RuleViolationCode
  /** Texto em inglês para quem lê a resposta; nunca é analisado por código. */
  readonly detail: string
}

export function ruleViolation(code: RuleViolationCode, detail: string): RuleViolation {
  return { code, detail }
}
