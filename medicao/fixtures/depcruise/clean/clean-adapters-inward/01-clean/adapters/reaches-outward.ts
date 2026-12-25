// VIOLA `clean-adapters-inward`: o anel que converte formatos conhecendo o anel
// que o instancia.
import { wire } from '../infrastructure/leaf.ts'

export function present(): string {
  return wire()
}
