// O repositório do formulário do plano de saúde — A PORTA DE SAÍDA NOVA desta
// mudança.
//
// Ela é a razão de esta candidata ser interessante como medida: as outras duas
// do pool lacrado se resolvem com o que o sistema já sabe, e esta obriga a
// atravessar a fronteira de dentro para fora e voltar. O que se mede aqui é
// quanto custa ABRIR UMA PORTA NOVA nesta arquitetura, e onde a interface dela
// acaba morando.
//
// NESTE LADO ELA MORA EM `domain/repositories/`, junto das outras cinco. Não é
// uma escolha livre: a regra `ddd-domain-is-ignorant` do `.dependency-cruiser.js`
// proíbe `domain/` de olhar para qualquer outra camada, e a invariante precisa
// do formulário. A saída é a mesma de sempre no DDD — o modelo DECLARA do que
// precisa e a infraestrutura atende —, e é por isso que a interface é daqui e
// a implementação não.
//
// ELA NÃO DEVOLVE UMA RAIZ DE AGREGADO, e a exceção é a mesma de
// `DrugInteractionRepository`: `HealthPlanFormulary` é objeto de valor, dado de
// referência de um terceiro, sem ciclo de vida neste sistema. O repositório
// existe porque alguém tem de ir buscá-lo, não porque ele seja um agregado.
//
// `null` É "NÃO HÁ FORMULÁRIO CADASTRADO" e não um erro. Quem traduz essa
// ausência em `HealthPlanFormulary.empty(...)` é a camada de aplicação, com o
// nome da decisão à vista — ver `prescribing-context-assembler.ts`.
import type { HealthPlanFormulary } from '../model/health-plan-formulary.ts'
import type { HealthPlanId } from '../model/identifiers.ts'

export interface HealthPlanFormularyRepository {
  findByPlan(healthPlanId: HealthPlanId): Promise<HealthPlanFormulary | null>
}
