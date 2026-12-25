// O controle metodológico, verificado antes de existir quem o execute.
//
// `seed.json` e `conformance.json` são a única coisa que as duas arquiteturas
// compartilham. Se eles estiverem errados, as duas implementações concordam em
// cima de um erro e a comparação de custo de mudança não mede nada — e o erro
// só apareceria na Task 2, depois de alguém ter escrito código contra ele.
//
// AVISO, e ele é importante: o avaliador que este arquivo usa para conferir a
// propriedade "cada recusa dispara exatamente uma regra" é um verificador da
// TABELA, não uma implementação do domínio. Ele vive aqui dentro, num `.spec`,
// e NÃO PODE ser importado por `01-clean/` nem por `02-ddd/` — um terceiro
// modelo do domínio, compartilhado pelos dois lados, apagaria exatamente a
// contribuição que cada abordagem tem a dar. O que os dois lados compartilham é
// dado; isto aqui é o conferente do dado.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

interface Seed {
  policy: {
    renewalValidityWindowDays: number
    rejectingInteractionSeverity: string
    secondPrescriberAuthorizationAboveDays: number
  }
  activeIngredients: ReadonlyArray<{ id: string }>
  medications: ReadonlyArray<{
    id: string
    activeIngredient: string
    controlled: boolean
    maxDailyDose: number
    maxDurationDays: number
  }>
  drugInteractions: ReadonlyArray<{ pair: readonly [string, string]; severity: string }>
  patients: ReadonlyArray<{ id: string; allergies: readonly string[] }>
  practitioners: ReadonlyArray<{ id: string; crm: string; controlledLicense: boolean }>
}

interface Item {
  medicationId: string
  dosage: { amount: number; unit: string; frequencyPerDay: number; durationDays: number }
}

interface Authorization {
  authorizedBy: string
  authorizedOn: string
}

interface Case {
  id: string
  description: string
  rule: string | null
  boundary?: boolean
  command: {
    type: 'issuePrescription' | 'renewPrescription'
    patientId?: string
    prescribedBy?: string
    issuedOn?: string
    items?: readonly Item[]
    authorization?: Authorization
    renewedOn?: string
    original?: {
      patientId: string
      prescribedBy: string
      issuedOn: string
      items: readonly Item[]
      authorization?: Authorization
    }
  }
  expected: { outcome: 'accepted' | 'rejected'; code?: string }
}

const fixturesDirectory = join(process.cwd(), 'fixtures')
const read = <T>(file: string): T =>
  JSON.parse(readFileSync(join(fixturesDirectory, file), 'utf8')) as T

const seed = read<Seed>('seed.json')
const table = read<{ cases: readonly Case[] }>('conformance.json')

/**
 * Os sete códigos do glossário, literais. Nenhum a mais, nenhum a menos.
 *
 * `SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED` entrou com a MUDANÇA #1; os seis
 * primeiros são do baseline.
 */
const RULE_CODES = [
  'ALLERGY_CONFLICT',
  'CONTROLLED_LICENSE_REQUIRED',
  'DAILY_DOSE_EXCEEDED',
  'DRUG_INTERACTION',
  'MAX_DURATION_EXCEEDED',
  'RENEWAL_WINDOW_EXPIRED',
  'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
]

const medicationsById = new Map(seed.medications.map((medication) => [medication.id, medication]))
const patientsById = new Map(seed.patients.map((patient) => [patient.id, patient]))
const practitionersById = new Map(
  seed.practitioners.map((practitioner) => [practitioner.id, practitioner]),
)
const ingredientIds = new Set(seed.activeIngredients.map((ingredient) => ingredient.id))
const severeInteractions = new Set(
  seed.drugInteractions
    .filter((interaction) => interaction.severity === seed.policy.rejectingInteractionSeverity)
    .map((interaction) => [...interaction.pair].sort().join('+')),
)

function prescriptionOf(testCase: Case): {
  patientId: string
  prescribedBy: string
  issuedOn: string
  items: readonly Item[]
  authorization?: Authorization
} {
  const command = testCase.command
  if (command.type === 'renewPrescription') {
    const original = command.original
    if (original === undefined) throw new Error(`${testCase.id}: renewal without an original`)
    return original
  }
  return {
    patientId: command.patientId ?? '',
    prescribedBy: command.prescribedBy ?? '',
    issuedOn: command.issuedOn ?? '',
    items: command.items ?? [],
    ...(command.authorization === undefined ? {} : { authorization: command.authorization }),
  }
}

/** Dias entre duas datas `YYYY-MM-DD`, em UTC. Nenhum relógio envolvido. */
function daysBetween(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  return Math.round((end - start) / 86_400_000)
}

/** Quais das sete regras este caso viola. A resposta tem de ser 0 ou 1. */
function rulesViolatedBy(testCase: Case): readonly string[] {
  const prescription = prescriptionOf(testCase)
  const patient = patientsById.get(prescription.patientId)
  const practitioner = practitionersById.get(prescription.prescribedBy)
  const medications = prescription.items.map((item) => medicationsById.get(item.medicationId))
  const violated: string[] = []

  if (
    medications.some(
      (medication) => medication !== undefined && patient?.allergies.includes(medication.activeIngredient) === true,
    )
  ) {
    violated.push('ALLERGY_CONFLICT')
  }

  const ingredients = medications
    .map((medication) => medication?.activeIngredient)
    .filter((ingredient): ingredient is string => ingredient !== undefined)
  for (let left = 0; left < ingredients.length; left += 1) {
    for (let right = left + 1; right < ingredients.length; right += 1) {
      const key = [ingredients[left], ingredients[right]].sort().join('+')
      if (severeInteractions.has(key) && !violated.includes('DRUG_INTERACTION')) {
        violated.push('DRUG_INTERACTION')
      }
    }
  }

  prescription.items.forEach((item, index) => {
    const medication = medications[index]
    if (medication === undefined) return
    if (item.dosage.durationDays > medication.maxDurationDays) {
      if (!violated.includes('MAX_DURATION_EXCEEDED')) violated.push('MAX_DURATION_EXCEEDED')
    }
    if (item.dosage.amount * item.dosage.frequencyPerDay > medication.maxDailyDose) {
      if (!violated.includes('DAILY_DOSE_EXCEEDED')) violated.push('DAILY_DOSE_EXCEEDED')
    }
  })

  const hasControlled = medications.some((medication) => medication?.controlled === true)
  if (hasControlled && practitioner?.controlledLicense !== true) {
    violated.push('CONTROLLED_LICENSE_REQUIRED')
  }

  // R7, da MUDANÇA #1. As três cláusulas, na ordem em que o glossário as
  // escreve: só medicamento controlado, só acima do limiar, e quem autoriza
  // não pode ser quem prescreve. A terceira está aqui porque uma autorização
  // do próprio prescritor existe e NÃO vale — se este conferente a tratasse
  // como válida, o caso `rejected-self-authorized-...` apareceria violando
  // zero regras e a asserção de "exatamente uma" acusaria.
  const needsSecondPrescriber = prescription.items.some((item, index) => {
    const medication = medications[index]
    if (medication?.controlled !== true) return false
    return item.dosage.durationDays > seed.policy.secondPrescriberAuthorizationAboveDays
  })
  if (needsSecondPrescriber) {
    const authorization = prescription.authorization
    if (authorization === undefined || authorization.authorizedBy === prescription.prescribedBy) {
      violated.push('SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED')
    }
  }

  if (testCase.command.type === 'renewPrescription') {
    const renewedOn = testCase.command.renewedOn ?? ''
    const outsideWindow =
      daysBetween(prescription.issuedOn, renewedOn) > seed.policy.renewalValidityWindowDays
    if (outsideWindow || hasControlled) violated.push('RENEWAL_WINDOW_EXPIRED')
  }

  return violated.sort()
}

describe('seed', () => {
  it('references only active ingredients it declares', () => {
    for (const medication of seed.medications) {
      expect(ingredientIds, medication.id).toContain(medication.activeIngredient)
    }
    for (const patient of seed.patients) {
      for (const allergy of patient.allergies) expect(ingredientIds, patient.id).toContain(allergy)
    }
    for (const interaction of seed.drugInteractions) {
      for (const ingredient of interaction.pair) expect(ingredientIds).toContain(ingredient)
    }
  })

  it('stores every interaction pair in a canonical order', () => {
    // Um par gravado nas duas ordens seria duas interações para uma ferramenta
    // e uma para a outra, e as duas implementações divergiriam por causa do
    // dado, não da arquitetura.
    for (const interaction of seed.drugInteractions) {
      expect([...interaction.pair]).toEqual([...interaction.pair].sort())
    }
    const keys = seed.drugInteractions.map((interaction) => [...interaction.pair].sort().join('+'))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('uses only declared severities and keeps exactly one that rejects', () => {
    for (const interaction of seed.drugInteractions) {
      expect(['mild', 'moderate', 'severe']).toContain(interaction.severity)
    }
    expect(seed.policy.rejectingInteractionSeverity).toBe('severe')
    expect(severeInteractions.size).toBe(1)
  })
})

describe('conformance table', () => {
  it('holds the pinned number of cases', () => {
    // Pino literal, nunca desigualdade: uma tabela que encolhesse de 18 para 3
    // casos continuaria "cobrindo os sete códigos" e passaria verde numa
    // asserção frouxa. Eram 13 no baseline; a mudança #1 acrescentou cinco.
    expect(table.cases).toHaveLength(18)
    expect(new Set(table.cases.map((testCase) => testCase.id)).size).toBe(18)
  })

  it('references only seed entities', () => {
    for (const testCase of table.cases) {
      const prescription = prescriptionOf(testCase)
      expect(patientsById.has(prescription.patientId), testCase.id).toBe(true)
      expect(practitionersById.has(prescription.prescribedBy), testCase.id).toBe(true)
      if (prescription.authorization !== undefined) {
        // Quem autoriza é um profissional do seed, como quem prescreve. Um id
        // inventado faria o caso passar por R7 por um motivo que não é a regra.
        expect(
          practitionersById.has(prescription.authorization.authorizedBy),
          testCase.id,
        ).toBe(true)
      }
      expect(prescription.items.length, testCase.id).toBeGreaterThan(0)
      for (const item of prescription.items) {
        expect(medicationsById.has(item.medicationId), `${testCase.id}/${item.medicationId}`).toBe(
          true,
        )
      }
    }
  })

  it('rejects at least once for each of the seven rule codes and never for anything else', () => {
    const rejected = table.cases.filter((testCase) => testCase.expected.outcome === 'rejected')
    const codes = rejected
      .map((testCase) => testCase.expected.code ?? '')
      .sort((left, right) => left.localeCompare(right))
    // R6 tem duas condições e um código só, então aparece duas vezes. R7 tem
    // três recusas — sem autorização, auto-autorizada e a fronteira de 31
    // dias — e também um código só. A lista literal é o pino; o `Set` é o que
    // prova que nenhum código fora dos sete apareceu.
    expect(codes).toEqual(
      [
        ...RULE_CODES,
        'RENEWAL_WINDOW_EXPIRED',
        'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
        'SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED',
      ].sort(),
    )
    expect(new Set(codes)).toEqual(new Set(RULE_CODES))
  })

  it('covers every boundary with its own expected outcome, pinned one by one', () => {
    // O par de R7 obrigou a trocar esta asserção. No baseline toda fronteira
    // ACEITAVA, e bastava um `toBe('accepted')` para todas; a fronteira alta de
    // R7 — 31 dias — é uma RECUSA, e manter a asserção antiga obrigaria a
    // tirá-la da lista de fronteiras, que seria esconder o caso que mais
    // importa. O pino agora é por id E por desfecho, que é mais forte do que
    // era antes.
    const boundaries = table.cases
      .filter((testCase) => testCase.boundary === true)
      .map((testCase) => `${testCase.id}: ${testCase.expected.outcome}`)
      .sort((left, right) => left.localeCompare(right))
    expect(boundaries).toEqual([
      'boundary-controlled-duration-exactly-at-the-threshold: accepted',
      'boundary-controlled-duration-one-day-above-the-threshold: rejected',
      'boundary-daily-dose-exactly-at-the-limit: accepted',
      'boundary-duration-exactly-at-the-limit: accepted',
      'boundary-renewal-on-the-last-day-of-the-window: accepted',
    ])
  })

  it('makes every rejection case violate exactly one rule', () => {
    // Esta é a asserção que protege a comparação. Um caso que violasse duas
    // regras faria o código devolvido depender da ORDEM DE AVALIAÇÃO de cada
    // implementação, e as duas passariam a ser comparadas por uma escolha de
    // ordenação em vez de por arquitetura.
    for (const testCase of table.cases) {
      const violated = rulesViolatedBy(testCase)
      if (testCase.expected.outcome === 'accepted') {
        expect(violated, `${testCase.id} should violate nothing`).toEqual([])
        continue
      }
      expect(violated, `${testCase.id} should violate exactly one rule`).toEqual([
        testCase.expected.code,
      ])
    }
  })
})
