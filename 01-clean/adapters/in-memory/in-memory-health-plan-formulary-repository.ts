import { HealthPlanFormulary, type HealthPlanId } from '../../entities/health-plan.ts'
import type { HealthPlanFormularyRepository } from '../../usecases/ports/health-plan-formulary-repository.ts'
import type { SeedHealthPlanFormulary } from '../seed-data.ts'

/**
 * A implementação da *port* nova, traduzindo o formato do seed para a entidade.
 * A seta de dependência aponta para dentro: este arquivo conhece a interface, a
 * interface não conhece este arquivo.
 *
 * UM PLANO SEM LINHA NO SEED NÃO ENTRA NO MAPA, e por isso `findByPlan`
 * devolve `null` para ele. Essa ausência é a regra — plano sem formulário
 * cadastrado é formulário vazio —, e quem a traduz é o caso de uso, com o nome
 * da decisão à vista. Preencher aqui um formulário vazio para todo plano
 * declarado pareceria mais gentil e apagaria a diferença entre "cobre nada" e
 * "não foi cadastrado", que é justamente o que a regra precisa distinguir.
 */
export class InMemoryHealthPlanFormularyRepository implements HealthPlanFormularyRepository {
  private readonly formularies: ReadonlyMap<HealthPlanId, HealthPlanFormulary>

  constructor(rows: readonly SeedHealthPlanFormulary[]) {
    this.formularies = new Map(
      rows.map((row) => [
        row.healthPlanId,
        new HealthPlanFormulary(row.healthPlanId, [...row.coveredActiveIngredients]),
      ]),
    )
  }

  async findByPlan(healthPlanId: HealthPlanId): Promise<HealthPlanFormulary | null> {
    return this.formularies.get(healthPlanId) ?? null
  }
}
