// Os códigos de recusa, em inglês, exatamente como aparecem em
// `docs/linguagem-ubiqua.md` e em `fixtures/conformance.json`.
//
// Eles são valores de DOMÍNIO e por isso moram no centro: um código de erro que
// nascesse na camada HTTP amarraria o vocabulário clínico ao protocolo que por
// acaso o transporta hoje.
//
// SOBRE O BURACO ENTRE R6 E R8. R7 é a mudança #1 — a aberta, da §6.2 do spec,
// `SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED` —, implementada na branch
// `measure/change-1`. Esta branch sai da tag `baseline`, que é anterior a ela,
// e por isso R7 não está aqui: as três medições deste repositório partem do
// MESMO ponto, de propósito, para que a mudança #2 não herde o que a #1 deixou.
//
// O texto lacrado de `docs/mudancas-lacradas/b.md` numera as três regras novas
// como R7, R8 e R9, porque foi escrito antes de existir uma linha de
// implementação, quando R7 ainda estava livre. Elas entram no código como R8,
// R9 e R10 para não colidir com a mudança #1 depois do merge. Os CÓDIGOS — que
// são o que `fixtures/conformance.json` compara entre as duas arquiteturas —
// são os do texto lacrado, letra por letra.
export const RULE_VIOLATION_CODES = [
  'ALLERGY_CONFLICT',
  'DRUG_INTERACTION',
  'MAX_DURATION_EXCEEDED',
  'CONTROLLED_LICENSE_REQUIRED',
  'DAILY_DOSE_EXCEEDED',
  'RENEWAL_WINDOW_EXPIRED',
  'UNCOVERED_WITHOUT_JUSTIFICATION',
  'UNNECESSARY_SUBSTITUTION_REASON',
  'SUBSTITUTION_REASON_TOO_SHORT',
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
