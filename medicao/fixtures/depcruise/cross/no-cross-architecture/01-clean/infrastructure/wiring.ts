// VIOLA `no-cross-architecture`, no sentido clean → ddd.
//
// A origem é `infrastructure/`, que é a camada mais externa do Clean e portanto
// a única sem regra de direção própria: a partir de qualquer outra, este import
// dispararia também uma regra do Clean. A Task 3 acrescenta o sentido ddd →
// clean a esta mesma fixture — ela está em `02-ddd/service/wiring.ts`.
import { ddd } from '../../02-ddd/infrastructure/wiring.ts'

export const clean = ddd
