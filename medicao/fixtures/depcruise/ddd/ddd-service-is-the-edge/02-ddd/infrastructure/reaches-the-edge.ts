// VIOLA `ddd-service-is-the-edge`: a camada de apoio alcançando a borda. É o
// sentido que a arquitetura em camadas de Evans proíbe — a infraestrutura é
// usada pelas camadas de cima e não conhece nenhuma delas.
import { present } from '../service/leaf.ts'

export function store(): string {
  return present()
}
