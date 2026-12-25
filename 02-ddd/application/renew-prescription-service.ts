// Serviço de aplicação: renovar uma prescrição.
//
// O comando da tabela de conformidade entrega a prescrição ORIGINAL inteira,
// não uma identidade — não há estado compartilhado entre os casos da tabela, e
// é esse o contrato que as duas arquiteturas recebem. Então este serviço faz a
// original existir antes de renová-la, e a faz existir pelo ÚNICO caminho que
// há: `Prescription.issue`. A original passa pelas mesmas R1–R5 que qualquer
// emissão, e só depois é renovada.
//
// Não há atalho de reconstituição — nada como `Prescription.fromRaw(...)` —, e
// isso é deliberado: um segundo construtor que não avalia as regras seria
// exatamente o caminho público que deixa um agregado inválido existir, e é o
// que o spec de invariante existe para proibir.
//
// AS DUAS PRESCRIÇÕES SÃO PERSISTIDAS: a original e a renovação. A renovação
// aponta para a original por `renewedFrom`, e guardar uma referência para algo
// que não está lá seria registrar uma mentira. Se a renovação for recusada, só
// a original fica — ela não foi recusada de nada.
import type { RenewalPolicy } from '../domain/model/renewal-policy.ts'
import { Prescription } from '../domain/model/prescription.ts'
import { PrescriptionDate } from '../domain/model/prescription-date.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'
import type { PrescribingContextAssembler } from './prescribing-context-assembler.ts'
import type { PrescriptionIssued, RenewPrescriptionCommand } from './prescription-commands.ts'

export class RenewPrescriptionService {
  constructor(
    private readonly assembler: PrescribingContextAssembler,
    private readonly prescriptions: PrescriptionRepository,
    /**
     * A janela de validade, injetada como VALOR.
     *
     * Ela vem de `fixtures/seed.json` (`policy.renewalValidityWindowDays`), que
     * é dado compartilhado pelas duas arquiteturas. Não há
     * `RenewalPolicyRepository`: a disciplina deste lado é um repositório por
     * raiz de agregado, e uma política de configuração não é raiz de agregado.
     * Quem a lê do seed é a infraestrutura; quem a entrega aqui é a fábrica do
     * módulo.
     */
    private readonly renewalPolicy: RenewalPolicy,
  ) {}

  async execute(command: RenewPrescriptionCommand): Promise<PrescriptionIssued> {
    const assembled = await this.assembler.assemble(command.original)

    const original = Prescription.issue(
      {
        id: await this.prescriptions.nextIdentity(),
        issuedOn: assembled.issuedOn,
        lines: assembled.lines,
        ...(assembled.authorization === null
          ? {}
          : { authorization: assembled.authorization }),
      },
      assembled.context,
    )
    await this.prescriptions.save(original)

    const renewal = original.renew({
      id: await this.prescriptions.nextIdentity(),
      renewedOn: PrescriptionDate.parse(command.renewedOn),
      policy: this.renewalPolicy,
    })
    await this.prescriptions.save(renewal)

    return {
      prescriptionId: renewal.id,
      issuedOn: renewal.issuedOn.toString(),
      itemCount: renewal.itemCount,
      renewedFrom: renewal.renewedFrom,
    }
  }
}
