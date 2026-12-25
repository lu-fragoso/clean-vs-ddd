// As identidades do modelo, tipadas uma a uma.
//
// Um `string` cru para tudo faz `issue(patientId, practitionerId)` aceitar os
// dois argumentos trocados e só falhar no banco. Aqui cada identidade é um tipo
// distinto, e trocá-los é erro de compilação — o mesmo `yarn build` que o CI
// roda. É a forma mais barata de linguagem ubíqua que existe: o tipo tem o nome
// que o glossário tem.
//
// A marca (`identifies`) existe só no tipo. Em tempo de execução uma identidade
// É a string, sem embrulho e sem custo, e é isso que a deixa serializável sem
// mapeamento nenhum.

import { InvariantViolation } from '../errors/invariant-violation.ts'

export type Identifier<Tag extends string> = string & { readonly identifies: Tag }

/**
 * Vazio não é identidade, e o que não é texto também não é.
 *
 * A checagem de tipo em runtime parece redundante com a assinatura e não é: a
 * borda REST recebe JSON, e um corpo sem `patientId` chega aqui como
 * `undefined` por baixo de um tipo que promete `string`. Sem este guarda o
 * `.trim()` lança `TypeError` e a borda devolve **500** para um pedido
 * malformado — foi exatamente o que a verificação por `curl` desta task
 * encontrou, com `POST /prescriptions` e corpo `{}`.
 */
function identifier<Tag extends string>(tag: Tag, raw: string): Identifier<Tag> {
  if (typeof raw !== 'string') {
    throw new InvalidIdentifier(`${tag} identifier must be a string, and ${typeof raw} is not`)
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    throw new InvalidIdentifier(`${tag} identifier must not be blank`)
  }
  return trimmed as Identifier<Tag>
}

/**
 * Herda de `InvariantViolation` de propósito: uma identidade impossível é um
 * pedido malformado, da mesma família que uma dose negativa, e não uma das seis
 * recusas clínicas. A borda traduz a família inteira para 400 num ponto só.
 */
export class InvalidIdentifier extends InvariantViolation {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidIdentifier'
  }
}

export type PatientId = Identifier<'Patient'>
export type PractitionerId = Identifier<'Practitioner'>
export type MedicationId = Identifier<'Medication'>
export type ActiveIngredientId = Identifier<'ActiveIngredient'>
export type PrescriptionId = Identifier<'Prescription'>
export type HealthPlanId = Identifier<'HealthPlan'>

// Tipo e valor com o mesmo nome: `PatientId` é o tipo na assinatura e
// `PatientId.of` é o construtor na chamada. É a ergonomia que faz a identidade
// tipada ser usada em vez de contornada.
export const PatientId = { of: (raw: string): PatientId => identifier('Patient', raw) }
export const PractitionerId = {
  of: (raw: string): PractitionerId => identifier('Practitioner', raw),
}
export const MedicationId = { of: (raw: string): MedicationId => identifier('Medication', raw) }
export const ActiveIngredientId = {
  of: (raw: string): ActiveIngredientId => identifier('ActiveIngredient', raw),
}
export const PrescriptionId = {
  of: (raw: string): PrescriptionId => identifier('Prescription', raw),
}
export const HealthPlanId = { of: (raw: string): HealthPlanId => identifier('HealthPlan', raw) }
