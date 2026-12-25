// VIOLA `ddd-domain-is-ignorant`: o modelo olhando para a camada que o
// orquestra. Import `type`-only de propósito — a regra é sobre CONHECIMENTO, e
// um agregado que importa o tipo do serviço de aplicação conhece o serviço de
// aplicação mesmo que o JavaScript final não mostre nada.
import type { IssuePrescriptionCommand } from '../application/command.ts'

export function describeCommand(command: IssuePrescriptionCommand): string {
  return command.patientId
}
