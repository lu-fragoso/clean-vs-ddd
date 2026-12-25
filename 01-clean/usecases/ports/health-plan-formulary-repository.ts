import type { HealthPlanFormulary, HealthPlanId } from '../../entities/health-plan.ts'

/**
 * *Port* de saída do formulário do plano — A PORTA NOVA desta mudança.
 *
 * Ela é a razão de esta candidata ser interessante como medida: as outras duas
 * do pool lacrado se resolvem com o que o sistema já sabe, e esta obriga a
 * atravessar a fronteira de dentro para fora e voltar. O que se mede aqui é
 * quanto custa ABRIR UMA PORTA NOVA nesta arquitetura, e onde a interface dela
 * acaba morando.
 *
 * NESTE LADO ELA MORA EM `usecases/ports/`, junto das outras cinco, e não em
 * `entities/`. Não é descuido: em Arquitetura Limpa a *port* pertence a quem a
 * USA, e quem a usa é o caso de uso. A entidade `HealthPlanFormulary` é o que
 * a porta devolve; a porta em si é da camada de aplicação. Do outro lado do
 * repositório a interface equivalente mora no domínio, e essa diferença de
 * endereço é exatamente o tipo de coisa que a medição registra.
 *
 * `null` É "NÃO HÁ FORMULÁRIO CADASTRADO" e não um erro — "não existe" é
 * resposta legítima de um repositório. Quem traduz a ausência em
 * `HealthPlanFormulary.empty(...)` é o caso de uso, com o nome da decisão à
 * vista.
 */
export interface HealthPlanFormularyRepository {
  findByPlan(healthPlanId: HealthPlanId): Promise<HealthPlanFormulary | null>
}
