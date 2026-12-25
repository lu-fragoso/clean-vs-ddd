// VIOLA `ddd-application-boundaries` nos dois alvos da regra, service/ e
// infrastructure/. Nenhuma outra regra pode disparar aqui: `application/` é
// camada declarada, os dois alvos estão sob a mesma arquitetura e nada disto é
// framework nem driver de banco.
import { present } from '../service/leaf.ts'
import { store } from '../infrastructure/leaf.ts'

export function execute(): string {
  return present() + store()
}
