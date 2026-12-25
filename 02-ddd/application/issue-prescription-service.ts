// Serviço de aplicação: emitir uma prescrição.
//
// Ele faz TRÊS coisas e nenhuma delas é regra de negócio: monta o contexto,
// pede ao agregado que se emita, e persiste o que o agregado devolveu. Se a
// emissão for recusada, `Prescription.issue` lança e este método nem chega ao
// `save` — é assim que "uma prescrição recusada não é persistida" deixa de ser
// um `if` e passa a ser uma consequência da fronteira do agregado.
//
// SOBRE TRANSAÇÃO. A camada de aplicação é, no material da disciplina, a dona
// do limite transacional, e aqui esse limite é exatamente uma chamada de
// `execute` — uma prescrição é salva inteira ou não é salva. Não existe uma
// porta de transação no baseline, e isso é escolha e não esquecimento: a
// persistência é em memória até a Task 5, e um `TransactionRunner` com
// implementação vazia seria um ponto de extensão que nada no baseline usa.
// Quando o Postgres entrar, o limite já está escrito aqui, num lugar só.
import { Prescription } from '../domain/model/prescription.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'
import type { PrescribingContextAssembler } from './prescribing-context-assembler.ts'
import type { IssuePrescriptionCommand, PrescriptionIssued } from './prescription-commands.ts'

export class IssuePrescriptionService {
  constructor(
    private readonly assembler: PrescribingContextAssembler,
    private readonly prescriptions: PrescriptionRepository,
  ) {}

  async execute(command: IssuePrescriptionCommand): Promise<PrescriptionIssued> {
    const assembled = await this.assembler.assemble(command)

    const prescription = Prescription.issue(
      {
        id: await this.prescriptions.nextIdentity(),
        issuedOn: assembled.issuedOn,
        lines: assembled.lines,
        // A chave só aparece quando o comando a trouxe. R7 dispara dentro do
        // agregado, nunca aqui: este serviço monta, delega e persiste.
        ...(assembled.authorization === null
          ? {}
          : { authorization: assembled.authorization }),
      },
      assembled.context,
    )

    await this.prescriptions.save(prescription)

    return {
      prescriptionId: prescription.id,
      issuedOn: prescription.issuedOn.toString(),
      itemCount: prescription.itemCount,
      renewedFrom: prescription.renewedFrom,
    }
  }
}
