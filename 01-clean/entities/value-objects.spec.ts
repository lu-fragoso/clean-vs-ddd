// Os objetos de valor: `Crm`, `Dosage` e `PrescriptionDate`.
//
// O teste que mais importa aqui é o do calendário. Datas são a fonte de
// não-determinismo mais discreta que existe, e este repositório proíbe relógio
// em qualquer caminho que produza artefato versionado.
import { describe, expect, it } from 'vitest'
import { Crm, InvalidCrmError } from './crm.ts'
import { Dosage, InvalidDosageError } from './dosage.ts'
import { InvalidPrescriptionDateError, PrescriptionDate } from './prescription-date.ts'

describe('Crm', () => {
  it('parses the seed format and prints it back unchanged', () => {
    expect(Crm.parse('CRM/MG 112233').toString()).toBe('CRM/MG 112233')
    expect(Crm.parse('CRM/SP 445566').toString()).toBe('CRM/SP 445566')
  })

  it('compares by value and not by identity', () => {
    expect(Crm.parse('CRM/MG 112233').equals(Crm.parse('CRM/MG 112233'))).toBe(true)
    expect(Crm.parse('CRM/MG 112233').equals(Crm.parse('CRM/SP 445566'))).toBe(false)
  })

  it('refuses anything that is not the registered form', () => {
    expect(() => Crm.parse('112233')).toThrow(InvalidCrmError)
    expect(() => Crm.parse('CRM/mg 112233')).toThrow(InvalidCrmError)
    expect(() => Crm.parse('CRM/MG')).toThrow(InvalidCrmError)
  })
})

describe('Dosage', () => {
  it('computes the daily dose as amount times frequency', () => {
    expect(new Dosage(850, 'mg', 3, 30).dailyDose()).toBe(2550)
  })

  it('refuses a dosage that cannot be administered', () => {
    expect(() => new Dosage(0, 'mg', 1, 1)).toThrow(InvalidDosageError)
    expect(() => new Dosage(1, 'mg', 0, 1)).toThrow(InvalidDosageError)
    expect(() => new Dosage(1, 'mg', 1, 0)).toThrow(InvalidDosageError)
    expect(() => new Dosage(1, '  ', 1, 1)).toThrow(InvalidDosageError)
  })
})

describe('PrescriptionDate', () => {
  it('round-trips the ISO form it was built from', () => {
    expect(PrescriptionDate.fromIso('2026-03-01').toIso()).toBe('2026-03-01')
  })

  it('crosses a month boundary without a clock', () => {
    expect(PrescriptionDate.fromIso('2026-03-01').plusDays(30).toIso()).toBe('2026-03-31')
    expect(PrescriptionDate.fromIso('2026-03-31').plusDays(1).toIso()).toBe('2026-04-01')
  })

  it('orders two dates by calendar day', () => {
    const earlier = PrescriptionDate.fromIso('2026-03-31')
    const later = PrescriptionDate.fromIso('2026-04-01')

    expect(later.isAfter(earlier)).toBe(true)
    expect(earlier.isAfter(later)).toBe(false)
    expect(earlier.isAfter(PrescriptionDate.fromIso('2026-03-31'))).toBe(false)
  })

  it('refuses a day that does not exist instead of rolling it over', () => {
    // `Date.UTC(2026, 1, 31)` devolveria 3 de março sem reclamar. Uma data que
    // rola em silêncio é o tipo de defeito que só aparece num resultado errado.
    expect(() => PrescriptionDate.fromIso('2026-02-31')).toThrow(InvalidPrescriptionDateError)
    expect(() => PrescriptionDate.fromIso('2026-13-01')).toThrow(InvalidPrescriptionDateError)
    expect(() => PrescriptionDate.fromIso('01/03/2026')).toThrow(InvalidPrescriptionDateError)
  })
})
