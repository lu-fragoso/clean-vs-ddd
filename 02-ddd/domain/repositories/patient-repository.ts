// O repositório da raiz de agregado `Patient`.
//
// `findById` devolve `null` e não lança: "não existe" é uma resposta legítima
// de um repositório, e quem decide o que fazer com ela é a camada de aplicação
// — ver `UnknownReference` lá. Um repositório que lança por ausência obriga
// todo chamador a tratar exceção para um caso que não é excepcional.
import type { Patient } from '../model/patient.ts'
import type { PatientId } from '../model/identifiers.ts'

export interface PatientRepository {
  findById(id: PatientId): Promise<Patient | null>
}
