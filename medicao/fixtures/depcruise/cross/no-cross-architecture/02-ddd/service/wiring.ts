// VIOLA `no-cross-architecture`, no sentido ddd → clean — a outra metade da
// regra, acrescentada na Task 3.
//
// A origem é `service/`, que é a camada mais EXTERNA do DDD e portanto a única
// que nunca aparece como origem de uma regra de direção do `02-ddd`: a partir
// de qualquer outra, este import dispararia junto uma regra do próprio DDD e a
// fixture deixaria de provar algo sobre a regra que ela nomeia.
//
// Que a origem seja `infrastructure/` de um lado e `service/` do outro não é
// descuido: é a consequência de as duas arquiteturas terem anéis em ordens
// diferentes, e está explicada no cabeçalho das regras do DDD.
import { CODE } from '../../01-clean/entities/leaf.ts'

export const ddd = CODE
