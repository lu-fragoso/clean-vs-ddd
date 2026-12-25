// R8, R9 e R10 — a cobertura do formulário do plano e a justificativa de
// não-substituição.
//
// As três regras da mudança #2 (a sorteada; o texto é
// `docs/mudancas-lacradas/b.md`), exercitadas sobre o modelo e nada além dele:
// nenhum contêiner, nenhum repositório, nenhum dublê. O formulário entra no
// contexto já resolvido, que é como o agregado o recebe em produção.
//
// AS TRÊS FRONTEIRAS ESTÃO AQUI AO LADO DAS RECUSAS, e não em outro arquivo:
// 19 e 20 caracteres, e 20 caracteres com espaço nas pontas. É onde `<` e
// `<=` são indistinguíveis para quem só testa o caso bem fora do limite.
//
// O QUE ESTE ARQUIVO NÃO TESTA, de propósito: que o formulário vem do seed,
// que o repositório devolve `null` para plano sem cadastro, e que a camada de
// aplicação traduz esse `null` em formulário vazio. Isso é
// `prescription-services.spec.ts`, porque é lá que a porta existe.
import { describe, expect, it } from 'vitest'
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionCatalogue } from './drug-interaction.ts'
import { HealthPlanFormulary } from './health-plan-formulary.ts'
import {
  ActiveIngredientId,
  HealthPlanId,
  MedicationId,
  PatientId,
  PractitionerId,
  PrescriptionId,
} from './identifiers.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { PrescribingContext } from './prescribing-context.ts'
import { Prescription } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'
import { SubstitutionRefusalReason } from './substitution-refusal-reason.ts'
import { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'

const plan = HealthPlanId.of('plan-essencial')

const metformin = Medication.register({
  id: MedicationId.of('med-metformin-850'),
  name: 'Metformina 850 mg',
  activeIngredient: ActiveIngredientId.of('metformin'),
  controlled: false,
  maxDailyDose: 2550,
  maxDurationDays: 180,
  unit: 'mg',
})

const ibuprofen = Medication.register({
  id: MedicationId.of('med-ibuprofen-400'),
  name: 'Ibuprofeno 400 mg',
  activeIngredient: ActiveIngredientId.of('ibuprofen'),
  controlled: false,
  maxDailyDose: 1200,
  maxDurationDays: 15,
  unit: 'mg',
})

/** Cobre a metformina e não cobre o ibuprofeno. É o eixo deste arquivo. */
const formulary = HealthPlanFormulary.of(plan, [ActiveIngredientId.of('metformin')])

function contextWith(covered: HealthPlanFormulary): PrescribingContext {
  return PrescribingContext.of({
    patient: Patient.register({
      id: PatientId.of('pat-ana'),
      name: 'Ana Ribeiro',
      // Sem alergia a nenhum dos dois: R1 não pode ser o motivo de nada que
      // falhe aqui, ou o teste estaria medindo outra regra.
      allergies: [],
      healthPlanId: plan,
    }),
    prescriber: Practitioner.register({
      id: PractitionerId.of('prac-silva'),
      name: 'Dra. Helena Silva',
      crm: Crm.parse('CRM/MG 112233'),
      controlledLicense: true,
    }),
    medications: [metformin, ibuprofen],
    interactions: SevereInteractionPolicy.over(DrugInteractionCatalogue.of([])),
    // A política de R7, da mudança #1. Nenhum caso deste arquivo a dispara —
    // os dois medicamentos não são controlados —, e ela está aqui porque o
    // contexto passou a exigi-la quando as duas mudanças se encontraram na
    // `main`.
    secondPrescriber: SecondPrescriberPolicy.aboveDays(30),
    formulary: covered,
  })
}

function issue(
  medication: Medication,
  reason: SubstitutionRefusalReason | null,
  covered: HealthPlanFormulary = formulary,
): Prescription {
  return Prescription.issue(
    {
      id: PrescriptionId.of('presc-0001'),
      issuedOn: PrescriptionDate.parse('2026-03-01'),
      lines: [
        {
          medicationId: medication.id,
          dosage: Dosage.of({ amount: 400, unit: 'mg', frequencyPerDay: 2, durationDays: 7 }),
          substitutionRefusalReason: reason,
        },
      ],
    },
    contextWith(covered),
  )
}

function rejectionCodeOf(attempt: () => unknown): string {
  try {
    attempt()
  } catch (error) {
    if (PrescriptionRejected.is(error)) return error.code
    throw error
  }
  throw new Error('the attempt was accepted; it should have been rejected')
}

const aValidReason = SubstitutionRefusalReason.of('patient reacted badly to generic version')

describe('R8 — an item outside the formulary needs a justification', () => {
  it('rejects the uncovered item that brings none, with UNCOVERED_WITHOUT_JUSTIFICATION', () => {
    expect(rejectionCodeOf(() => issue(ibuprofen, null))).toBe('UNCOVERED_WITHOUT_JUSTIFICATION')
  })

  it('accepts the same uncovered item once it brings one', () => {
    // A outra metade. Sem ela, uma implementação que recusasse TODO item fora
    // do formulário passaria no teste de cima e ninguém saberia.
    expect(issue(ibuprofen, aValidReason).itemCount).toBe(1)
  })

  it('accepts a covered item with no justification at all', () => {
    expect(issue(metformin, null).itemCount).toBe(1)
  })

  it('names the medication, the ingredient and the plan in the rejection', () => {
    // A mensagem é prosa e o código é o contrato — mas uma recusa que não diz
    // QUAL item e QUAL plano manda quem a recebeu procurar sozinho.
    let message = ''
    try {
      issue(ibuprofen, null)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('med-ibuprofen-400')
    expect(message).toContain('ibuprofen')
    expect(message).toContain('plan-essencial')
  })

  it('treats a plan with an empty formulary as covering nothing', () => {
    // O plano sem formulário cadastrado chega ao agregado como formulário
    // VAZIO, e aí até a metformina precisa de justificativa. É a metade da
    // regra que a tabela de conformidade exercita com `plan-basico`.
    expect(rejectionCodeOf(() => issue(metformin, null, HealthPlanFormulary.empty(plan)))).toBe(
      'UNCOVERED_WITHOUT_JUSTIFICATION',
    )
    expect(HealthPlanFormulary.empty(plan).coveredCount).toBe(0)
  })
})

describe('R9 — a justification on a covered item is noise', () => {
  it('rejects it with UNNECESSARY_SUBSTITUTION_REASON', () => {
    expect(rejectionCodeOf(() => issue(metformin, aValidReason))).toBe(
      'UNNECESSARY_SUBSTITUTION_REASON',
    )
  })

  it('is about coverage and not about the text, so the same text passes elsewhere', () => {
    // O mesmo objeto de valor, aceito no item não coberto e recusado no
    // coberto: prova que R9 olha a cobertura e não a justificativa.
    expect(issue(ibuprofen, aValidReason).itemCount).toBe(1)
  })
})

describe('R10 — a justification below the minimum is not a justification', () => {
  it('rejects nineteen useful characters with SUBSTITUTION_REASON_TOO_SHORT', () => {
    const nineteen = 'prior adverse event'
    expect(nineteen).toHaveLength(19)
    expect(rejectionCodeOf(() => SubstitutionRefusalReason.of(nineteen))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('accepts exactly the minimum, which is the boundary', () => {
    const twenty = 'brand change refused'
    expect(twenty).toHaveLength(SubstitutionRefusalReason.MINIMUM_USEFUL_CHARACTERS)
    expect(SubstitutionRefusalReason.of(twenty).text).toBe(twenty)
  })

  it('trims before counting, and keeps the trimmed text', () => {
    const padded = '  brand change refused  '
    expect(padded).toHaveLength(24)
    expect(SubstitutionRefusalReason.of(padded).text).toBe('brand change refused')
  })

  it('refuses whitespace and the empty string, which are not absences', () => {
    // Ausência é `null` na linha; `''` e `'   '` são TENTATIVAS de justificar
    // que não servem, e por isso caem em R10 e não em R8. Os dois casos têm
    // código próprio de propósito, e esta é a asserção que os separa.
    expect(rejectionCodeOf(() => SubstitutionRefusalReason.of('   '))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
    expect(rejectionCodeOf(() => SubstitutionRefusalReason.of(''))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('refuses something that is not a string, instead of blowing up on trim', () => {
    // A borda REST recebe JSON: `{"substitutionRefusalReason": 7}` chega aqui
    // por baixo de um tipo que promete `string`. Sem o guarda de forma isto
    // seria um `TypeError` e um 500.
    expect(rejectionCodeOf(() => SubstitutionRefusalReason.of(7 as unknown as string))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('compares by value, because it is a value object', () => {
    expect(
      SubstitutionRefusalReason.of('brand change refused').equals(
        SubstitutionRefusalReason.of('  brand change refused  '),
      ),
    ).toBe(true)
    expect(SubstitutionRefusalReason.of('brand change refused').equals(aValidReason)).toBe(false)
  })
})
