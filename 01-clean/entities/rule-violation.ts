// Os dez códigos de recusa, em inglês, exatamente como aparecem em
// `docs/linguagem-ubiqua.md` e em `fixtures/conformance.json`.
//
// Eles são valores de DOMÍNIO e por isso moram no centro: um código de erro que
// nascesse na camada HTTP amarraria o vocabulário clínico ao protocolo que por
// acaso o transporta hoje.
//
// Seis são do baseline. R7 é a MUDANÇA #1, a aberta, da §6.2 do spec. R8, R9 e
// R10 são a MUDANÇA #2, a lacrada e sorteada — as duas saíram da mesma tag
// `baseline` e só se encontram aqui, na `main`.
//
// SOBRE A NUMERAÇÃO. O texto lacrado de `docs/mudancas-lacradas/b.md` numera
// as três regras dele como R7, R8 e R9, porque foi escrito antes de existir
// uma linha de implementação, quando R7 ainda estava livre. Elas entraram no
// código deslocadas de um para não colidir com a mudança #1. Os CÓDIGOS — que
// são o que `fixtures/conformance.json` compara entre as duas arquiteturas —
// são os do texto lacrado, letra por letra.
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
  // R8, R9 e R10, da mudança #2: a cobertura do formulário do plano de saúde
  // e a justificativa de não-substituição.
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
