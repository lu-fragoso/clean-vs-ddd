// VIOLA `clean-entities-are-pure`: o centro dos círculos olhando para fora.
import type { PrescriptionPort } from '../usecases/port.ts'

export function describePort(port: PrescriptionPort): string {
  return port.name
}
