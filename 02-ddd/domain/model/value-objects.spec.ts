// Os objetos de valor, e as invariantes que cada um recusa violar.
//
// Eles são o que separa este modelo de um registro de dados. Um `amount:
// number` aceita `-1`; um `Dosage` não. Um `crm: string` aceita `"banana"`; um
// `Crm` não. E, principalmente: `amount × frequencyPerDay` escrito em três
// lugares é três chances de errar, enquanto `dosage.dailyDose` é uma.
//
// A distinção entre `InvariantViolation` e `PrescriptionRejected` é exercitada
// aqui de propósito: nada neste arquivo produz um dos seis códigos, porque
// nenhuma destas recusas é clínica.
import { describe, expect, it } from 'vitest'
import { InvariantViolation } from '../errors/invariant-violation.ts'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { RenewalPolicy } from './renewal-policy.ts'
import { InvalidIdentifier, PatientId } from './identifiers.ts'

describe('Dosage', () => {
  it('computes the daily dose instead of leaving the multiplication to its callers', () => {
    expect(Dosage.of({ amount: 850, unit: 'mg', frequencyPerDay: 3, durationDays: 30 }).dailyDose).toBe(
      2550,
    )
  })

  it('refuses a dose, a frequency or a duration that is not one', () => {
    expect(() =>
      Dosage.of({ amount: 0, unit: 'mg', frequencyPerDay: 1, durationDays: 1 }),
    ).toThrow(InvariantViolation)
    expect(() =>
      Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 0, durationDays: 1 }),
    ).toThrow(InvariantViolation)
    expect(() =>
      Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 1.5, durationDays: 1 }),
    ).toThrow(InvariantViolation)
    expect(() =>
      Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 1, durationDays: 0 }),
    ).toThrow(InvariantViolation)
    expect(() =>
      Dosage.of({ amount: 10, unit: '  ', frequencyPerDay: 1, durationDays: 1 }),
    ).toThrow(InvariantViolation)
  })

  it('is compared by value and not by identity', () => {
    const one = Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 7 })
    const other = Dosage.of({ amount: 10, unit: 'mg', frequencyPerDay: 2, durationDays: 7 })
    expect(one === other).toBe(false)
    expect(one.equals(other)).toBe(true)
  })
})

describe('Crm', () => {
  it('accepts the registered form and reads the state out of it', () => {
    expect(Crm.parse('CRM/MG 112233').toString()).toBe('CRM/MG 112233')
    expect(Crm.parse('CRM/SP 445566').state).toBe('SP')
  })

  it('refuses anything that is not a CRM', () => {
    for (const invalid of ['112233', 'CRM/mg 112233', 'CRM/MG', 'CRM MG 112233', 'banana']) {
      expect(() => Crm.parse(invalid), invalid).toThrow(InvariantViolation)
    }
  })
})

describe('PrescriptionDate', () => {
  it('counts the window without ever reading a clock', () => {
    expect(PrescriptionDate.parse('2026-03-01').plusDays(30).toString()).toBe('2026-03-31')
    expect(PrescriptionDate.parse('2026-03-31').isAfter(PrescriptionDate.parse('2026-03-31'))).toBe(
      false,
    )
    expect(PrescriptionDate.parse('2026-04-01').isAfter(PrescriptionDate.parse('2026-03-31'))).toBe(
      true,
    )
  })

  it('crosses a month and a leap day correctly', () => {
    expect(PrescriptionDate.parse('2024-02-28').plusDays(1).toString()).toBe('2024-02-29')
    expect(PrescriptionDate.parse('2026-02-28').plusDays(1).toString()).toBe('2026-03-01')
    expect(PrescriptionDate.parse('2026-12-31').plusDays(1).toString()).toBe('2027-01-01')
  })

  it('refuses a day that looks like a date and is not one', () => {
    // `2026-02-31` casa com a forma e o `Date` a desliza para março sem
    // reclamar. É a razão de o parse conferir a volta.
    expect(() => PrescriptionDate.parse('2026-02-31')).toThrow(InvariantViolation)
    expect(() => PrescriptionDate.parse('01/03/2026')).toThrow(InvariantViolation)
    expect(() => PrescriptionDate.parse('2026-3-1')).toThrow(InvariantViolation)
  })
})

describe('RenewalPolicy', () => {
  it('puts the last day of the window inside it', () => {
    const policy = RenewalPolicy.ofDays(30)
    const issuedOn = PrescriptionDate.parse('2026-03-01')
    expect(policy.lastDayFor(issuedOn).toString()).toBe('2026-03-31')
    expect(policy.allowsRenewalOn(issuedOn, PrescriptionDate.parse('2026-03-31'))).toBe(true)
    expect(policy.allowsRenewalOn(issuedOn, PrescriptionDate.parse('2026-04-01'))).toBe(false)
  })

  it('refuses a window that is not a window', () => {
    expect(() => RenewalPolicy.ofDays(0)).toThrow(InvariantViolation)
    expect(() => RenewalPolicy.ofDays(-1)).toThrow(InvariantViolation)
  })
})

describe('identifiers', () => {
  it('refuses a blank identity', () => {
    expect(() => PatientId.of('   ')).toThrow(InvalidIdentifier)
  })
})
