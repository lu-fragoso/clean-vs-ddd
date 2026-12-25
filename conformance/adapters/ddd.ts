// A fachada do `02-ddd` para a tabela de conformidade: comando entra,
// resultado sai.
//
// ELA SOBE O CONTÊINER DE VERDADE. `NestFactory.createApplicationContext`
// monta o mesmo `PrescriptionModule` que o `main.ts` levanta na 3200, e os
// serviços de aplicação são RESOLVIDOS por token em vez de instanciados à mão.
// Esse detalhe é o ponto inteiro: injeção por token é o ponto cego nº 1 do
// `dependency-cruiser` — o grafo fica impecável mesmo que o wiring esteja
// errado —, e a tabela de conformidade só fecha esse buraco se ela exercitar o
// sistema MONTADO. Uma fachada que fizesse `new IssuePrescriptionService(...)`
// passaria 100% com o módulo quebrado.
//
// A TRADUÇÃO DE ERRO MORA AQUI, e não no domínio. O agregado lança
// `PrescriptionRejected` com um dos seis códigos; esta fachada transforma isso
// em `{ outcome: 'rejected', code }`, que é a forma que `fixtures/conformance.json`
// descreve. É o mesmo trabalho que `service/prescription-presenter.ts` faz para
// HTTP, feito para outro protocolo — e é por isso que os dois são adaptadores
// separados sobre o mesmo serviço de aplicação.
//
// O QUE ELA DESCARTA, DELIBERADAMENTE: a identidade da prescrição emitida. A
// tabela só fala de desfecho e de código, então `presc-0001` não cabe no
// contrato comum. A identidade continua existindo, continua sendo devolvida
// pela borda REST e continua sendo assertada em
// `02-ddd/application/prescription-services.spec.ts` — ela é descartada aqui e
// não inexistente.
import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type { INestApplicationContext } from '@nestjs/common'
import { PrescriptionModule } from '../../02-ddd/service/prescription-module.ts'
import {
  ISSUE_PRESCRIPTION_SERVICE,
  RENEW_PRESCRIPTION_SERVICE,
} from '../../02-ddd/service/tokens.ts'
import { PrescriptionRejected } from '../../02-ddd/domain/errors/prescription-rejected.ts'
import type { IssuePrescriptionService } from '../../02-ddd/application/issue-prescription-service.ts'
import type { RenewPrescriptionService } from '../../02-ddd/application/renew-prescription-service.ts'
import type { IssuePrescriptionCommand } from '../../02-ddd/application/prescription-commands.ts'
import type {
  ConformanceCommand,
  ConformancePrescription,
  ConformanceResult,
  PrescriptionFacade,
} from '../runner.ts'

export interface DddConformanceFacade {
  readonly run: PrescriptionFacade
  close(): Promise<void>
}

/**
 * A tradução do comando da tabela para o comando do serviço de aplicação.
 *
 * Ela virou função com a MUDANÇA #1: a autorização entrou no contrato comum, e
 * emissão e renovação precisam da mesma conversão. Escrevê-la duas vezes
 * abriria a chance de as duas divergirem em silêncio.
 *
 * A chave `authorization` só aparece quando a tabela a traz: ausente e
 * `undefined` são a mesma coisa para o serviço, e repetir a chave vazia faria
 * o comando mentir sobre o que foi pedido.
 */
function toIssueCommand(prescription: ConformancePrescription): IssuePrescriptionCommand {
  const authorization = prescription.authorization
  return {
    patientId: prescription.patientId,
    prescribedBy: prescription.prescribedBy,
    issuedOn: prescription.issuedOn,
    items: prescription.items.map((item) => ({
      medicationId: item.medicationId,
      dosage: item.dosage,
      substitutionRefusalReason: item.substitutionRefusalReason,
    })),
    ...(authorization === undefined ? {} : { authorization }),
  }
}

export async function createDddConformanceFacade(): Promise<DddConformanceFacade> {
  const context: INestApplicationContext = await NestFactory.createApplicationContext(
    PrescriptionModule,
    // O contêiner escreve sete linhas de log por boot, e a tabela sobe um
    // contêiner por suíte. Silenciar o logger é sobre ruído de saída, não
    // sobre esconder erro: uma falha de resolução ainda lança.
    { logger: false },
  )

  const issuing = context.get<IssuePrescriptionService>(ISSUE_PRESCRIPTION_SERVICE)
  const renewing = context.get<RenewPrescriptionService>(RENEW_PRESCRIPTION_SERVICE)

  const run: PrescriptionFacade = async (
    command: ConformanceCommand,
  ): Promise<ConformanceResult> => {
    try {
      if (command.type === 'issuePrescription') {
        await issuing.execute(toIssueCommand(command))
      } else {
        await renewing.execute({
          renewedOn: command.renewedOn,
          original: toIssueCommand(command.original),
        })
      }
      return { outcome: 'accepted' }
    } catch (error) {
      if (PrescriptionRejected.is(error)) {
        return { outcome: 'rejected', code: error.code }
      }
      // Qualquer outra coisa SOBE. Uma referência desconhecida, um comando
      // malformado ou um defeito não são recusas clínicas, e devolvê-los como
      // `rejected` faria a tabela passar sobre um erro — que é a forma mais
      // cara de verde falso que este repositório conhece.
      throw error
    }
  }

  return {
    run,
    close: async (): Promise<void> => {
      await context.close()
    },
  }
}
