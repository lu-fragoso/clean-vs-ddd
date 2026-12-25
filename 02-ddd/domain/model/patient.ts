// Paciente: raiz de agregado, com repositório próprio.
//
// `isAllergicTo` é a razão de esta classe não ser um registro de dados. A
// alergia é avaliada por PRINCÍPIO ATIVO e nunca por marca — está no glossário
// —, e quem sabe disso é o paciente, não quem o consulta. R1 é verificada pelo
// agregado `Prescription`, e a pergunta que ela faz é esta aqui.
import type { ActiveIngredientId, PatientId } from './identifiers.ts'

export interface PatientAttributes {
  readonly id: PatientId
  readonly name: string
  readonly allergies: readonly ActiveIngredientId[]
}

export class Patient {
  private constructor(
    readonly id: PatientId,
    readonly name: string,
    private readonly allergies: readonly ActiveIngredientId[],
  ) {}

  static register(attributes: PatientAttributes): Patient {
    return new Patient(attributes.id, attributes.name, [...attributes.allergies])
  }

  isAllergicTo(ingredient: ActiveIngredientId): boolean {
    return this.allergies.includes(ingredient)
  }
}
