// O caso de uso de leitura da mudança #1, com o mesmo dublê escrito à mão.
//
// O que este arquivo prova, e é a razão de a rota nova existir: a autorização
// SOBREVIVE ao `save`. Sem um caminho de leitura, "a autorização é dado
// persistido" seria afirmação que nenhum teste consegue derrubar — a regra
// passaria igual se o dado fosse validado e jogado fora.
import { describe, expect, it } from 'vitest'
import { Crm } from '../entities/crm.ts'
import { Dosage } from '../entities/dosage.ts'
import { Medication } from '../entities/medication.ts'
import { Patient } from '../entities/patient.ts'
import { Practitioner } from '../entities/practitioner.ts'
import { Prescription, PrescriptionItem, type PrescriptionId } from '../entities/prescription.ts'
import { PrescriptionDate } from '../entities/prescription-date.ts'
import { SecondPrescriberAuthorization } from '../entities/second-prescriber-authorization.ts'
import { UnknownReferenceError } from './errors.ts'
import { FindPrescriptionAuthorizationUseCase } from './find-prescription-authorization.ts'
import type { PrescriptionRepository } from './ports/prescription-repository.ts'

class RecordingPrescriptionRepository implements PrescriptionRepository {
  readonly saved: Prescription[] = []
  async save(prescription: Prescription): Promise<void> {
    this.saved.push(prescription)
  }
  async findById(id: PrescriptionId): Promise<Prescription | null> {
    return this.saved.find((prescription) => prescription.id === id) ?? null
  }
}

const CLONAZEPAM = new Medication(
  'med-clonazepam-2',
  'Clonazepam 2 mg',
  'clonazepam',
  true,
  6,
  'mg',
  90,
)

function prescriptionOf(authorization: SecondPrescriberAuthorization | null): Prescription {
  return new Prescription(
    'presc-0001',
    new Patient('pat-bruno', 'Bruno Teixeira', [], 'plan-pleno'),
    new Practitioner('prac-silva', 'Dra. Helena Silva', Crm.parse('CRM/MG 112233'), true),
    PrescriptionDate.fromIso('2026-03-01'),
    [new PrescriptionItem(CLONAZEPAM, new Dosage(2, 'mg', 1, 45), null)],
    authorization,
  )
}

describe('reading the authorization of a prescription', () => {
  it('returns who authorized it and when, in primitive types', async () => {
    const prescriptions = new RecordingPrescriptionRepository()
    await prescriptions.save(
      prescriptionOf(
        new SecondPrescriberAuthorization('prac-souza', PrescriptionDate.fromIso('2026-03-01')),
      ),
    )

    const view = await new FindPrescriptionAuthorizationUseCase(prescriptions).execute(
      'presc-0001',
    )

    expect(view).toEqual({
      prescriptionId: 'presc-0001',
      authorization: { authorizedBy: 'prac-souza', authorizedOn: '2026-03-01' },
    })
  })

  it('answers null for a prescription nobody authorized, which is not an error', async () => {
    const prescriptions = new RecordingPrescriptionRepository()
    await prescriptions.save(prescriptionOf(null))

    const view = await new FindPrescriptionAuthorizationUseCase(prescriptions).execute(
      'presc-0001',
    )

    expect(view).toEqual({ prescriptionId: 'presc-0001', authorization: null })
  })

  it('refuses an identity the repository does not have', async () => {
    const prescriptions = new RecordingPrescriptionRepository()

    await expect(
      new FindPrescriptionAuthorizationUseCase(prescriptions).execute('presc-9999'),
    ).rejects.toThrow(UnknownReferenceError)
  })
})
