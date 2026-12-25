// R8, R9 e R10 — a cobertura do formulário do plano e a justificativa de
// não-substituição.
//
// As três regras da mudança #2 (a sorteada; o texto é
// `docs/mudancas-lacradas/b.md`), exercitadas sobre as entidades e nada além
// delas: nenhum contêiner, nenhum repositório, nenhum dublê. O formulário entra
// em `PrescriptionRules` já resolvido, que é como o caso de uso o entrega em
// produção.
//
// AS TRÊS FRONTEIRAS ESTÃO AQUI AO LADO DAS RECUSAS: 19 e 20 caracteres, e 20
// caracteres com espaço nas pontas. É onde `<` e `<=` são indistinguíveis para
// quem só testa o caso bem fora do limite.
//
// O QUE ESTE ARQUIVO NÃO TESTA, de propósito: que o formulário vem do seed, que
// a *port* devolve `null` para plano sem cadastro, e que o caso de uso traduz
// esse `null` em formulário vazio. Isso é `issue-prescription.spec.ts`, porque
// é lá que a *port* existe.
import { describe, expect, it } from 'vitest'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { DrugInteractionIndex } from './drug-interaction.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'
import { HealthPlanFormulary } from './health-plan.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { Prescription, PrescriptionItem } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { PrescriptionRules } from './prescription-rules.ts'
import { SubstitutionRefusalReason } from './substitution-refusal-reason.ts'

const METFORMIN = new Medication(
  'med-metformin-850',
  'Metformina 850 mg',
  'metformin',
  false,
  2550,
  'mg',
  180,
)
const IBUPROFEN = new Medication(
  'med-ibuprofen-400',
  'Ibuprofeno 400 mg',
  'ibuprofen',
  false,
  1200,
  'mg',
  15,
)

/** Cobre a metformina e não cobre o ibuprofeno. É o eixo deste arquivo. */
const FORMULARY = new HealthPlanFormulary('plan-essencial', ['metformin'])

/** Sem alergia a nenhum dos dois: R1 não pode ser o motivo de nada aqui. */
const PATIENT = new Patient('pat-ana', 'Ana Ribeiro', [], 'plan-essencial')
const PRESCRIBER = new Practitioner(
  'prac-silva',
  'Dra. Helena Silva',
  Crm.parse('CRM/MG 112233'),
  true,
)

const A_VALID_REASON = new SubstitutionRefusalReason('patient reacted badly to generic version')

function violationOf(
  medication: Medication,
  reason: SubstitutionRefusalReason | null,
  formulary: HealthPlanFormulary = FORMULARY,
): string | null {
  const rules = new PrescriptionRules(
    new DrugInteractionIndex([], 'severe'),
    // A política de R7, da mudança #1. Nenhum caso deste arquivo a dispara —
    // os dois medicamentos não são controlados —, e ela está aqui porque
    // `PrescriptionRules` passou a exigi-la quando as duas mudanças se
    // encontraram na `main`.
    new SecondPrescriberPolicy(30),
    formulary,
  )
  const prescription = new Prescription(
    'presc-0001',
    PATIENT,
    PRESCRIBER,
    PrescriptionDate.fromIso('2026-03-01'),
    [new PrescriptionItem(medication, new Dosage(400, 'mg', 2, 7), reason)],
  )
  return rules.firstViolation(prescription)?.code ?? null
}

describe('R8 — an item outside the formulary needs a justification', () => {
  it('rejects the uncovered item that brings none, with UNCOVERED_WITHOUT_JUSTIFICATION', () => {
    expect(violationOf(IBUPROFEN, null)).toBe('UNCOVERED_WITHOUT_JUSTIFICATION')
  })

  it('accepts the same uncovered item once it brings one', () => {
    // A outra metade. Sem ela, uma implementação que recusasse TODO item fora
    // do formulário passaria no teste de cima e ninguém saberia.
    expect(violationOf(IBUPROFEN, A_VALID_REASON)).toBeNull()
  })

  it('accepts a covered item with no justification at all', () => {
    expect(violationOf(METFORMIN, null)).toBeNull()
  })

  it('names the medication, the ingredient and the plan in the rejection', () => {
    // O detalhe é prosa e o código é o contrato — mas uma recusa que não diz
    // QUAL item e QUAL plano manda quem a recebeu procurar sozinho.
    const rules = new PrescriptionRules(
      new DrugInteractionIndex([], 'severe'),
      new SecondPrescriberPolicy(30),
      FORMULARY,
    )
    const detail =
      rules.firstViolation(
        new Prescription('presc-0001', PATIENT, PRESCRIBER, PrescriptionDate.fromIso('2026-03-01'), [
          new PrescriptionItem(IBUPROFEN, new Dosage(400, 'mg', 2, 7), null),
        ]),
      )?.detail ?? ''

    expect(detail).toContain('med-ibuprofen-400')
    expect(detail).toContain('ibuprofen')
    expect(detail).toContain('plan-essencial')
  })

  it('treats a plan with an empty formulary as covering nothing', () => {
    // O plano sem formulário cadastrado chega às regras como formulário VAZIO,
    // e aí até a metformina precisa de justificativa. É a metade da regra que a
    // tabela de conformidade exercita com `plan-basico`.
    const empty = HealthPlanFormulary.empty('plan-basico')
    expect(empty.coveredCount).toBe(0)
    expect(violationOf(METFORMIN, null, empty)).toBe('UNCOVERED_WITHOUT_JUSTIFICATION')
  })
})

describe('R9 — a justification on a covered item is noise', () => {
  it('rejects it with UNNECESSARY_SUBSTITUTION_REASON', () => {
    expect(violationOf(METFORMIN, A_VALID_REASON)).toBe('UNNECESSARY_SUBSTITUTION_REASON')
  })

  it('is about coverage and not about the text, so the same text passes elsewhere', () => {
    // O mesmo objeto de valor, aceito no item não coberto e recusado no
    // coberto: prova que R9 olha a cobertura e não a justificativa.
    expect(violationOf(IBUPROFEN, A_VALID_REASON)).toBeNull()
  })
})

describe('R10 — a justification below the minimum is not a justification', () => {
  it('rejects nineteen useful characters with SUBSTITUTION_REASON_TOO_SHORT', () => {
    const nineteen = 'prior adverse event'
    expect(nineteen).toHaveLength(19)
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason(nineteen))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('accepts exactly the minimum, which is the boundary', () => {
    const twenty = 'brand change refused'
    expect(twenty).toHaveLength(SubstitutionRefusalReason.MINIMUM_USEFUL_CHARACTERS)
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason(twenty))).toBeNull()
  })

  it('trims before counting, and keeps the trimmed text', () => {
    const padded = '  brand change refused  '
    expect(padded).toHaveLength(24)
    expect(new SubstitutionRefusalReason(padded).text).toBe('brand change refused')
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason(padded))).toBeNull()
  })

  it('refuses whitespace and the empty string, which are not absences', () => {
    // Ausência é `null` no item; `''` e `'   '` são TENTATIVAS de justificar
    // que não servem, e por isso caem em R10 e não em R8. Os dois casos têm
    // código próprio de propósito, e esta é a asserção que os separa.
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason('   '))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason(''))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('counts zero useful characters for something that is not a string', () => {
    // A borda já recusa o que não é string com 400, e um chamador de dentro
    // que passasse outra coisa faria `.trim()` lançar `TypeError`.
    expect(new SubstitutionRefusalReason(7 as unknown as string).usefulLength).toBe(0)
    expect(violationOf(IBUPROFEN, new SubstitutionRefusalReason(7 as unknown as string))).toBe(
      'SUBSTITUTION_REASON_TOO_SHORT',
    )
  })

  it('compares by value, because it is a value object', () => {
    expect(
      new SubstitutionRefusalReason('brand change refused').equals(
        new SubstitutionRefusalReason('  brand change refused  '),
      ),
    ).toBe(true)
    expect(new SubstitutionRefusalReason('brand change refused').equals(A_VALID_REASON)).toBe(false)
  })
})
