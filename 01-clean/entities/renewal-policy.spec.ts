// R6, as duas metades e a fronteira.
import { describe, expect, it } from 'vitest'
import { Crm } from './crm.ts'
import { Dosage } from './dosage.ts'
import { Medication } from './medication.ts'
import { Patient } from './patient.ts'
import { Practitioner } from './practitioner.ts'
import { Prescription, PrescriptionItem } from './prescription.ts'
import { PrescriptionDate } from './prescription-date.ts'
import { RenewalPolicy } from './renewal-policy.ts'

const METFORMIN = new Medication(
  'med-metformin-850',
  'Metformina 850 mg',
  'metformin',
  false,
  2550,
  'mg',
  180,
)
const MORPHINE = new Medication('med-morphine-10', 'Morfina 10 mg', 'morphine', true, 60, 'mg', 30)

const policy = new RenewalPolicy(30)

function issuedOn(date: string, medication: Medication): Prescription {
  return new Prescription(
    'presc-0001',
    new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
    new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
    PrescriptionDate.fromIso(date),
    [new PrescriptionItem(medication, new Dosage(850, 'mg', 2, 30), null)],
  )
}

describe('renewal window', () => {
  it('accepts a renewal inside the window', () => {
    const violation = policy.firstViolation(
      issuedOn('2026-03-01', METFORMIN),
      PrescriptionDate.fromIso('2026-03-10'),
    )

    expect(violation).toBeNull()
  })

  it('accepts a renewal on the last day of the window', () => {
    // 2026-03-01 mais 30 dias é 2026-03-31, e esse dia ainda renova.
    const violation = policy.firstViolation(
      issuedOn('2026-03-01', METFORMIN),
      PrescriptionDate.fromIso('2026-03-31'),
    )

    expect(violation).toBeNull()
  })

  it('rejects a renewal on the first day after the window', () => {
    const violation = policy.firstViolation(
      issuedOn('2026-03-01', METFORMIN),
      PrescriptionDate.fromIso('2026-04-01'),
    )

    expect(violation?.code).toBe('RENEWAL_WINDOW_EXPIRED')
  })
})

describe('renewal of a controlled prescription', () => {
  it('rejects it even well inside the window', () => {
    const violation = policy.firstViolation(
      issuedOn('2026-03-01', MORPHINE),
      PrescriptionDate.fromIso('2026-03-10'),
    )

    expect(violation?.code).toBe('RENEWAL_WINDOW_EXPIRED')
  })

  it('says why in the detail, because the two halves share one code', () => {
    const outsideWindow = policy.firstViolation(
      issuedOn('2026-03-01', METFORMIN),
      PrescriptionDate.fromIso('2026-04-01'),
    )
    const controlled = policy.firstViolation(
      issuedOn('2026-03-01', MORPHINE),
      PrescriptionDate.fromIso('2026-03-10'),
    )

    expect(outsideWindow?.code).toBe(controlled?.code)
    expect(outsideWindow?.detail).not.toBe(controlled?.detail)
  })
})
