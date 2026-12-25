import {
  DrugInteraction,
  DrugInteractionIndex,
  type InteractionSeverity,
} from '../../entities/drug-interaction.ts'
import type { DrugInteractionRepository } from '../../usecases/ports/drug-interaction-repository.ts'
import type { SeedDrugInteraction } from '../seed-data.ts'

const SEVERITIES: readonly InteractionSeverity[] = ['mild', 'moderate', 'severe']

export class UnknownInteractionSeverityError extends Error {
  constructor(value: string) {
    super(`unknown interaction severity: "${value}". Expected one of ${SEVERITIES.join(', ')}.`)
    this.name = 'UnknownInteractionSeverityError'
  }
}

function toSeverity(value: string): InteractionSeverity {
  const severity = SEVERITIES.find((candidate) => candidate === value)
  if (severity === undefined) throw new UnknownInteractionSeverityError(value)
  return severity
}

export class InMemoryDrugInteractionRepository implements DrugInteractionRepository {
  private readonly built: DrugInteractionIndex

  constructor(rows: readonly SeedDrugInteraction[], rejectingSeverity: string) {
    this.built = new DrugInteractionIndex(
      rows.map((row) => new DrugInteraction(row.pair[0], row.pair[1], toSeverity(row.severity))),
      toSeverity(rejectingSeverity),
    )
  }

  async index(): Promise<DrugInteractionIndex> {
    return this.built
  }
}
