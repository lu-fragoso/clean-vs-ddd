import type {
  IssuePrescriptionCommand,
  PrescriptionItemInput,
  RenewPrescriptionCommand,
} from '../../usecases/commands.ts'

/**
 * A tradução de um corpo HTTP qualquer para o comando do caso de uso.
 *
 * A borda é FINA de propósito: ela converte formato e recusa o que não é
 * formato, e não conhece regra clínica nenhuma. Nenhum dos seis códigos de
 * domínio aparece neste arquivo — se aparecesse, a mesma regra estaria escrita
 * em dois lugares, que é o modo de falha nº 3 do `.dependency-cruiser.js`:
 * duplicação passa verde na verificação de dependência e é pior que o import
 * que a regra proíbe.
 */
export class MalformedRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MalformedRequestError'
  }
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new MalformedRequestError(`${what} must be an object`)
  }
  return value as Record<string, unknown>
}

function asString(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new MalformedRequestError(`${what} must be a non-empty string`)
  }
  return value
}

function asNumber(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new MalformedRequestError(`${what} must be a finite number`)
  }
  return value
}

/**
 * A justificativa de não-substituição, se o corpo trouxer uma.
 *
 * AUSENTE VIRA `undefined` E PRESENTE TEM DE SER STRING. Um número ou um
 * objeto aqui é formato errado, e formato errado é 400 — recusá-lo como
 * `SUBSTITUTION_REASON_TOO_SHORT` faria a borda devolver um código CLÍNICO para
 * um pedido que o domínio nem chegou a ler. `''` e `'   '` passam: são strings,
 * portanto formato certo, e quem decide se servem é R10.
 */
function asOptionalString(value: unknown, what: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new MalformedRequestError(`${what} must be a string when present`)
  }
  return value
}

function toItem(value: unknown, index: number): PrescriptionItemInput {
  const item = asRecord(value, `items[${index}]`)
  const dosage = asRecord(item['dosage'], `items[${index}].dosage`)
  return {
    medicationId: asString(item['medicationId'], `items[${index}].medicationId`),
    substitutionRefusalReason: asOptionalString(
      item['substitutionRefusalReason'],
      `items[${index}].substitutionRefusalReason`,
    ),
    dosage: {
      amount: asNumber(dosage['amount'], `items[${index}].dosage.amount`),
      unit: asString(dosage['unit'], `items[${index}].dosage.unit`),
      frequencyPerDay: asNumber(
        dosage['frequencyPerDay'],
        `items[${index}].dosage.frequencyPerDay`,
      ),
      durationDays: asNumber(dosage['durationDays'], `items[${index}].dosage.durationDays`),
    },
  }
}

export function toIssueCommand(body: unknown): IssuePrescriptionCommand {
  const payload = asRecord(body, 'body')
  const items = payload['items']
  if (!Array.isArray(items) || items.length === 0) {
    throw new MalformedRequestError('items must be a non-empty array')
  }
  return {
    patientId: asString(payload['patientId'], 'patientId'),
    prescribedBy: asString(payload['prescribedBy'], 'prescribedBy'),
    issuedOn: asString(payload['issuedOn'], 'issuedOn'),
    items: items.map(toItem),
  }
}

export function toRenewCommand(body: unknown): RenewPrescriptionCommand {
  const payload = asRecord(body, 'body')
  return {
    renewedOn: asString(payload['renewedOn'], 'renewedOn'),
    original: toIssueCommand(payload['original']),
  }
}
