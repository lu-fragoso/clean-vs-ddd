// A INVARIANTE NA FRONTEIRA DO AGREGADO.
//
// É o teste que o plano pede com estas palavras: "um teste assere que não
// existe caminho público que deixe um `Prescription` inválido ser construído".
// Ele tem duas metades, e as duas são necessárias:
//
//   1. A METADE ESTRUTURAL — varre a superfície pública da classe e exige que
//      os únicos caminhos de criação sejam os nomeados numa lista LITERAL. Se
//      alguém acrescentar um `Prescription.fromRaw(...)` para facilitar a vida
//      da persistência, este teste quebra pelo nome do método novo. É o guarda
//      contra o atalho que normalmente aparece na Task 5, quando alguém precisa
//      reconstituir um agregado vindo do banco.
//
//      ELE DISPAROU NA TASK 5, que é exatamente o que ele existia para fazer.
//      A troca de infraestrutura precisou de `reconstitute`, o guarda ficou
//      vermelho, a porta nova foi examinada em vez de aceita e a lista foi
//      ampliada por UMA entrada, de propósito — não afrouxada para uma
//      desigualdade nem para um "começa com". O terceiro caso deste bloco
//      constrói a quebra que prova que `reconstitute` continua recusando um
//      item inválido.
//   2. A METADE COMPORTAMENTAL — constrói, para cada regra, o cenário que a
//      viola, e exige a recusa. Construir a quebra em vez de imaginá-la é a
//      disciplina deste repositório.
//
// A metade estrutural sozinha não prova que as regras existem; a comportamental
// sozinha não prova que não há porta dos fundos. Juntas, provam.
import { describe, expect, it } from 'vitest'
import { PrescriptionRejected } from '../errors/prescription-rejected.ts'
import { InvariantViolation } from '../errors/invariant-violation.ts'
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
import { PrescriptionItem } from './prescription-item.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { SevereInteractionPolicy } from '../services/severe-interaction-policy.ts'
import { SecondPrescriberPolicy } from './second-prescriber-policy.ts'
import { SecondPrescriberAuthorization } from './second-prescriber-authorization.ts'

const amoxicillin = Medication.register({
  id: MedicationId.of('med-amoxicillin-500'),
  name: 'Amoxicilina 500 mg',
  activeIngredient: ActiveIngredientId.of('amoxicillin'),
  controlled: false,
  maxDailyDose: 3000,
  maxDurationDays: 10,
  unit: 'mg',
})

const morphine = Medication.register({
  id: MedicationId.of('med-morphine-10'),
  name: 'Morfina 10 mg',
  activeIngredient: ActiveIngredientId.of('morphine'),
  controlled: true,
  maxDailyDose: 60,
  maxDurationDays: 30,
  unit: 'mg',
})

const metformin = Medication.register({
  id: MedicationId.of('med-metformin-850'),
  name: 'Metformina 850 mg',
  activeIngredient: ActiveIngredientId.of('metformin'),
  controlled: false,
  maxDailyDose: 2550,
  maxDurationDays: 180,
  unit: 'mg',
})

const plan = HealthPlanId.of('plan-pleno')

/**
 * Um formulário que cobre os três medicamentos deste arquivo.
 *
 * R8 e R9 têm spec próprio — `formulary-coverage.spec.ts` —, e aqui elas
 * precisam estar FORA DO CAMINHO: um formulário vazio faria toda emissão deste
 * arquivo ser recusada por falta de justificativa, e os testes de R1, R3, R4 e
 * R5 passariam a falhar por uma regra que não é a deles. O cenário escolhido é
 * o que isola a regra sob teste, que é a razão de este formulário cobrir tudo.
 */
const coveringEverything = HealthPlanFormulary.of(plan, [
  ActiveIngredientId.of('amoxicillin'),
  ActiveIngredientId.of('metformin'),
  ActiveIngredientId.of('morphine'),
])

const allergicToAmoxicillin = Patient.register({
  id: PatientId.of('pat-ana'),
  name: 'Ana Ribeiro',
  allergies: [ActiveIngredientId.of('amoxicillin')],
  healthPlanId: plan,
})

const withoutAllergies = Patient.register({
  id: PatientId.of('pat-bruno'),
  name: 'Bruno Teixeira',
  allergies: [],
  healthPlanId: plan,
})

const licensed = Practitioner.register({
  id: PractitionerId.of('prac-silva'),
  name: 'Dra. Helena Silva',
  crm: Crm.parse('CRM/MG 112233'),
  controlledLicense: true,
})

const unlicensed = Practitioner.register({
  id: PractitionerId.of('prac-souza'),
  name: 'Dr. Rafael Souza',
  crm: Crm.parse('CRM/SP 445566'),
  controlledLicense: false,
})

function contextFor(patient: Patient, prescriber: Practitioner): PrescribingContext {
  return PrescribingContext.of({
    patient,
    prescriber,
    medications: [amoxicillin, morphine, metformin],
    interactions: SevereInteractionPolicy.over(DrugInteractionCatalogue.of([])),
    secondPrescriber: SecondPrescriberPolicy.aboveDays(30),
    formulary: coveringEverything,
  })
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

describe('the public surface of the aggregate root', () => {
  it('offers no way in other than issue, reconstitute and renew', () => {
    // Criação só pelas fábricas estáticas: a lista é LITERAL, e um `fromRaw`
    // ou um `restore` novo quebra aqui pelo nome.
    const staticMembers = Object.getOwnPropertyNames(Prescription)
      .filter((name) => !['length', 'name', 'prototype'].includes(name))
      .sort()
    expect(staticMembers).toEqual(['issue', 'reconstitute'])

    // E nenhuma mutação de item na instância: nada de `addItem`, `setDosage`
    // ou `removeItem`, que são os nomes pelos quais a invariante de conjunto
    // (R2) costuma ser contornada depois da construção.
    const instanceMembers = Object.getOwnPropertyNames(Prescription.prototype)
      .filter((name) => name !== 'constructor')
      .sort()
    expect(instanceMembers).toEqual(['containsControlledMedication', 'itemCount', 'items', 'renew'])
  })

  it('cannot be constructed directly, and the compiler is what enforces it', () => {
    // DUAS TENTATIVAS ANTERIORES DESTE GUARDA PASSARAM PELO MOTIVO ERRADO, e
    // vale deixar as duas escritas, porque é a armadilha mais comum deste
    // repositório:
    //
    //   1. `expect(() => new Prescription()).toThrow()`. O `private` do
    //      TypeScript é apagado na emissão: em runtime a construção direta
    //      DEVOLVE um objeto com campos indefinidos em vez de lançar. O teste
    //      ficou vermelho na primeira execução e foi assim que apareceu.
    //   2. `// @ts-expect-error` sobre `new Prescription()`. Esse guarda ficou
    //      verde com o construtor PÚBLICO: sobrava o erro de aridade para a
    //      directive suprimir, e ela nunca virava "unused". Verificado tornando
    //      o construtor público e vendo o `yarn build` continuar verde — a
    //      directive provava que a chamada era inválida por ALGUM motivo, e não
    //      que o construtor era privado.
    //
    // O guarda abaixo não depende de aridade nenhuma: `typeof Prescription` só
    // é atribuível a uma assinatura de construção quando o construtor é
    // acessível. Com construtor privado o tipo condicional dá `true` e a
    // atribuição compila; tornando o construtor público ele dá `false`, a
    // atribuição vira erro de tipo e o `yarn build` — `tsc --noEmit` sobre
    // `02-ddd/**/*`, specs incluídos — fica vermelho. Foi conferido pelos dois
    // lados.
    type ConstructorIsInaccessible = typeof Prescription extends new (
      ...args: never[]
    ) => unknown
      ? false
      : true
    const constructorIsInaccessible: ConstructorIsInaccessible = true

    expect(constructorIsInaccessible).toBe(true)
  })

  it('hands out a copy of its items, not the list it keeps', () => {
    const prescription = Prescription.issue(
      {
        id: PrescriptionId.of('presc-0001'),
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        lines: [
          {
            medicationId: metformin.id,
            dosage: Dosage.of({ amount: 850, unit: 'mg', frequencyPerDay: 2, durationDays: 30 }),
            substitutionRefusalReason: null,
          },
        ],
      },
      contextFor(withoutAllergies, licensed),
    )

    const escaped = prescription.items as PrescriptionItem[]
    escaped.pop()
    expect(escaped).toHaveLength(0)

    expect(prescription.itemCount).toBe(1)
  })

  // --------------------------------------------------------------------
  // `reconstitute`, a porta que a troca de infraestrutura abriu.
  //
  // Os três testes abaixo existem para que ela seja uma porta DECLARADA e não
  // uma porta dos fundos. Eles respondem, nesta ordem: o que ela preserva, o
  // que ela recusa, e por que não existe item inválido para entregar a ela.
  // --------------------------------------------------------------------
  it('brings a stored prescription back without re-running the context rules', () => {
    const stored = Prescription.reconstitute({
      id: PrescriptionId.of('presc-0007'),
      patientId: allergicToAmoxicillin.id,
      prescribedBy: unlicensed.id,
      issuedOn: PrescriptionDate.parse('2026-03-01'),
      items: [
        PrescriptionItem.of(
          morphine.asPrescribed(),
          Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 20 }),
          null,
        ),
      ],
      renewedFrom: PrescriptionId.of('presc-0003'),
      // O dado novo da mudança #1 volta inteiro e NÃO é rejulgado: R7 foi
      // avaliada na emissão. Aqui ele só precisa chegar de volta.
      authorization: SecondPrescriberAuthorization.given({
        authorizedBy: licensed.id,
        authorizedOn: PrescriptionDate.parse('2026-02-28'),
      }),
    })

    // O paciente é alérgico a OUTRA coisa e o prescritor não tem licença para
    // controlados: por `issue` isto seria recusado por R4. Lido do banco, não
    // é — R1, R2 e R4 foram avaliadas na emissão, e reavaliá-las na leitura
    // faria o passado mudar quando o catálogo mudasse. É deliberado e é o
    // ponto do teste.
    expect(stored.id).toBe('presc-0007')
    expect(stored.renewedFrom).toBe('presc-0003')
    expect(stored.itemCount).toBe(1)
    expect(stored.containsControlledMedication()).toBe(true)
    expect(stored.authorization?.authorizedBy).toBe('prac-silva')
    expect(stored.authorization?.authorizedOn.toString()).toBe('2026-02-28')
  })

  it('refuses to bring back a stored prescription with no item', () => {
    expect(() =>
      Prescription.reconstitute({
        id: PrescriptionId.of('presc-0008'),
        patientId: withoutAllergies.id,
        prescribedBy: licensed.id,
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        items: [],
        renewedFrom: null,
        authorization: null,
      }),
    ).toThrow(InvariantViolation)
  })

  it('cannot be handed an item that breaks R3 or R5, because no such item can be built', () => {
    // A QUEBRA CONSTRUÍDA: uma linha corrompida no banco, com duração acima do
    // teto que a PRÓPRIA LINHA declara. Ela é recusada na leitura, porque o
    // único caminho para um `PrescriptionItem` é `PrescriptionItem.of`, que
    // avalia R3 e R5 contra o `PrescribedMedication` gravado dentro do item.
    expect(
      rejectionCodeOf(() =>
        PrescriptionItem.of(
          amoxicillin.asPrescribed(),
          Dosage.of({ amount: 500, unit: 'mg', frequencyPerDay: 3, durationDays: 11 }),
          null,
        ),
      ),
    ).toBe('MAX_DURATION_EXCEEDED')

    // E o guarda estrutural que sustenta a frase "não existe outro caminho":
    // uma fábrica estática só, e construtor inacessível — a mesma técnica de
    // tipo condicional usada acima para `Prescription`, pelo mesmo motivo
    // (`private` do TypeScript não existe em runtime).
    const staticMembers = Object.getOwnPropertyNames(PrescriptionItem)
      .filter((name) => !['length', 'name', 'prototype'].includes(name))
      .sort()
    expect(staticMembers).toEqual(['of'])

    type ItemConstructorIsInaccessible = typeof PrescriptionItem extends new (
      ...args: never[]
    ) => unknown
      ? false
      : true
    const itemConstructorIsInaccessible: ItemConstructorIsInaccessible = true
    expect(itemConstructorIsInaccessible).toBe(true)
  })
})

describe('the aggregate refuses to be built in a state that breaks a rule', () => {
  it('rejects an allergy conflict with ALLERGY_CONFLICT', () => {
    expect(
      rejectionCodeOf(() =>
        Prescription.issue(
          {
            id: PrescriptionId.of('presc-0001'),
            issuedOn: PrescriptionDate.parse('2026-03-01'),
            lines: [
              {
                medicationId: amoxicillin.id,
                dosage: Dosage.of({
                  amount: 500,
                  unit: 'mg',
                  frequencyPerDay: 3,
                  durationDays: 7,
                }),
                substitutionRefusalReason: null,
              },
            ],
          },
          contextFor(allergicToAmoxicillin, licensed),
        ),
      ),
    ).toBe('ALLERGY_CONFLICT')
  })

  it('rejects a duration above the maximum with MAX_DURATION_EXCEEDED', () => {
    expect(
      rejectionCodeOf(() =>
        Prescription.issue(
          {
            id: PrescriptionId.of('presc-0001'),
            issuedOn: PrescriptionDate.parse('2026-03-01'),
            lines: [
              {
                medicationId: amoxicillin.id,
                dosage: Dosage.of({
                  amount: 500,
                  unit: 'mg',
                  frequencyPerDay: 3,
                  durationDays: 11,
                }),
                substitutionRefusalReason: null,
              },
            ],
          },
          contextFor(withoutAllergies, licensed),
        ),
      ),
    ).toBe('MAX_DURATION_EXCEEDED')
  })

  it('accepts a duration exactly at the maximum', () => {
    // A fronteira, escrita ao lado da recusa de propósito: "acima" e "até" é
    // onde se erra, e um `>=` no lugar do `>` passaria no teste anterior.
    const prescription = Prescription.issue(
      {
        id: PrescriptionId.of('presc-0001'),
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        lines: [
          {
            medicationId: amoxicillin.id,
            dosage: Dosage.of({ amount: 500, unit: 'mg', frequencyPerDay: 3, durationDays: 10 }),
            substitutionRefusalReason: null,
          },
        ],
      },
      contextFor(withoutAllergies, licensed),
    )
    expect(prescription.itemCount).toBe(1)
  })

  it('rejects a daily dose above the maximum with DAILY_DOSE_EXCEEDED', () => {
    expect(
      rejectionCodeOf(() =>
        Prescription.issue(
          {
            id: PrescriptionId.of('presc-0001'),
            issuedOn: PrescriptionDate.parse('2026-03-01'),
            lines: [
              {
                medicationId: metformin.id,
                dosage: Dosage.of({
                  amount: 850,
                  unit: 'mg',
                  frequencyPerDay: 4,
                  durationDays: 30,
                }),
                substitutionRefusalReason: null,
              },
            ],
          },
          contextFor(withoutAllergies, licensed),
        ),
      ),
    ).toBe('DAILY_DOSE_EXCEEDED')
  })

  it('accepts a daily dose exactly at the maximum', () => {
    const prescription = Prescription.issue(
      {
        id: PrescriptionId.of('presc-0001'),
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        lines: [
          {
            medicationId: metformin.id,
            dosage: Dosage.of({ amount: 850, unit: 'mg', frequencyPerDay: 3, durationDays: 30 }),
            substitutionRefusalReason: null,
          },
        ],
      },
      contextFor(withoutAllergies, licensed),
    )
    expect(prescription.itemCount).toBe(1)
  })

  it('rejects a controlled medication from an unlicensed prescriber with CONTROLLED_LICENSE_REQUIRED', () => {
    expect(
      rejectionCodeOf(() =>
        Prescription.issue(
          {
            id: PrescriptionId.of('presc-0001'),
            issuedOn: PrescriptionDate.parse('2026-03-01'),
            lines: [
              {
                medicationId: morphine.id,
                dosage: Dosage.of({
                  amount: 10,
                  unit: 'mg',
                  frequencyPerDay: 2,
                  durationDays: 20,
                }),
                substitutionRefusalReason: null,
              },
            ],
          },
          contextFor(withoutAllergies, unlicensed),
        ),
      ),
    ).toBe('CONTROLLED_LICENSE_REQUIRED')
  })

  it('accepts the same controlled medication from a licensed prescriber', () => {
    const prescription = Prescription.issue(
      {
        id: PrescriptionId.of('presc-0001'),
        issuedOn: PrescriptionDate.parse('2026-03-01'),
        lines: [
          {
            medicationId: morphine.id,
            dosage: Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 20 }),
            substitutionRefusalReason: null,
          },
        ],
      },
      contextFor(withoutAllergies, licensed),
    )
    expect(prescription.containsControlledMedication()).toBe(true)
  })

  it('refuses a prescription with no item at all', () => {
    // Não é recusa clínica: é pedido malformado, e por isso
    // `InvariantViolation` e não um dos seis códigos. A distinção entre as
    // duas está escrita em `domain/errors/invariant-violation.ts`.
    expect(() =>
      Prescription.issue(
        {
          id: PrescriptionId.of('presc-0001'),
          issuedOn: PrescriptionDate.parse('2026-03-01'),
          lines: [],
        },
        contextFor(withoutAllergies, licensed),
      ),
    ).toThrow(InvariantViolation)
  })

  it('refuses to prescribe a medication the context never loaded', () => {
    // O contexto incompleto é falha de quem o montou, não regra de negócio. Um
    // `null` silencioso aqui faria uma falha de carregamento parecer uma
    // decisão clínica.
    expect(() =>
      Prescription.issue(
        {
          id: PrescriptionId.of('presc-0001'),
          issuedOn: PrescriptionDate.parse('2026-03-01'),
          lines: [
            {
              medicationId: MedicationId.of('med-that-was-never-loaded'),
              dosage: Dosage.of({ amount: 1, unit: 'mg', frequencyPerDay: 1, durationDays: 1 }),
              substitutionRefusalReason: null,
            },
          ],
        },
        contextFor(withoutAllergies, licensed),
      ),
    ).toThrow(InvariantViolation)
  })
})
