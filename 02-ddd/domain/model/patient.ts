// Paciente: raiz de agregado, com repositório próprio.
//
// `isAllergicTo` é a razão de esta classe não ser um registro de dados. A
// alergia é avaliada por PRINCÍPIO ATIVO e nunca por marca — está no glossário
// —, e quem sabe disso é o paciente, não quem o consulta. R1 é verificada pelo
// agregado `Prescription`, e a pergunta que ela faz é esta aqui.
//
// `healthPlanId` ENTROU COM A MUDANÇA #2 e é uma REFERÊNCIA, não um objeto.
// O plano é agregado de outro dono — a operadora —, e o que o paciente tem é a
// filiação a ele. Guardar aqui o formulário inteiro faria o paciente carregar
// dado que não é dele e que muda sem ele mudar; guardar só o identificador é o
// que o DDD chama de referência entre agregados, e é o que deixa
// `HealthPlanFormulary` ser buscado por quem precisa dele quando precisa.
//
// O paciente NÃO responde "este medicamento é coberto?". Ele responde "a que
// plano eu pertenço?", e isso é tudo o que ele sabe: a cobertura é fato do
// plano, e perguntá-la ao paciente seria pôr aqui uma regra cujos dados estão
// noutro lugar.
import type { ActiveIngredientId, HealthPlanId, PatientId } from './identifiers.ts'

export interface PatientAttributes {
  readonly id: PatientId
  readonly name: string
  readonly allergies: readonly ActiveIngredientId[]
  readonly healthPlanId: HealthPlanId
}

export class Patient {
  private constructor(
    readonly id: PatientId,
    readonly name: string,
    private readonly allergies: readonly ActiveIngredientId[],
    readonly healthPlanId: HealthPlanId,
  ) {}

  static register(attributes: PatientAttributes): Patient {
    return new Patient(
      attributes.id,
      attributes.name,
      [...attributes.allergies],
      attributes.healthPlanId,
    )
  }

  isAllergicTo(ingredient: ActiveIngredientId): boolean {
    return this.allergies.includes(ingredient)
  }
}
