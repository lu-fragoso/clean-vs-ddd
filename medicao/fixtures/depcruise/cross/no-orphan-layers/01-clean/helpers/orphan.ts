// VIOLA `no-orphan-layers`: `helpers/` não é camada declarada nem em
// `.dependency-cruiser.js` nem em `medicao/metrics/layers.ts`.
//
// A aresta existe porque a regra é sobre DEPENDÊNCIAS: um arquivo órfão sem
// nenhuma aresta no grafo não aparece em regra nenhuma do depcruise, e é por
// isso que o guarda completo são as duas coisas juntas — esta regra e o campo
// `dependencyRule.<arch>.filesUnclassified` do medidor, assertado em 0.
import { CODE } from '../entities/leaf.ts'

export const code = CODE
