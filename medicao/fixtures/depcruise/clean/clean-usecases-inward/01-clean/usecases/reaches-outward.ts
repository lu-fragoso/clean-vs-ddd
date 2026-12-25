// VIOLA `clean-usecases-inward` nos dois alvos da regra, adapters/ e
// infrastructure/. Nenhuma outra regra pode disparar aqui: `usecases/` é camada
// declarada, o alvo está sob a mesma arquitetura e nada disto é framework.
import { present } from '../adapters/leaf.ts'
import { wire } from '../infrastructure/leaf.ts'

export function execute(): string {
  return present() + wire()
}
