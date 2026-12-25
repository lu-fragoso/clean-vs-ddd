// A fachada do `01-clean` para a tabela de conformidade.
//
// Ela monta o sistema PELO NEST, e não à mão, de propósito. O ponto cego nº 1
// do `.dependency-cruiser.js` é injeção por token: o grafo fica impecável mesmo
// com o wiring errado, porque o caso de uso nunca importa a implementação. Uma
// fachada que instanciasse as classes diretamente passaria verde sobre um
// módulo quebrado — e a tabela de conformidade existe justamente para
// exercitar o sistema montado.
//
// O que esta fachada NÃO faz: regra nenhuma. Ela traduz o comando da tabela
// para o comando do caso de uso e o desfecho de volta. Se precisasse decidir
// qualquer coisa, a tabela deixaria de medir a arquitetura e passaria a medir
// este arquivo.
import 'reflect-metadata'
import type { INestApplicationContext } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import {
  ISSUE_PRESCRIPTION_USE_CASE,
  RENEW_PRESCRIPTION_USE_CASE,
} from '../../01-clean/adapters/injection-tokens.ts'
import { CleanModule } from '../../01-clean/infrastructure/clean.module.ts'
import type { IssuePrescriptionCommand } from '../../01-clean/usecases/commands.ts'
import type { IssuePrescriptionUseCase } from '../../01-clean/usecases/issue-prescription.ts'
import type { PrescriptionOutcome } from '../../01-clean/usecases/outcome.ts'
import type { RenewPrescriptionUseCase } from '../../01-clean/usecases/renew-prescription.ts'
import type {
  ConformanceCommand,
  ConformancePrescription,
  ConformanceResult,
  PrescriptionFacade,
} from '../runner.ts'

export interface CleanConformanceFacade {
  readonly run: PrescriptionFacade
  close(): Promise<void>
}

function toIssueCommand(prescription: ConformancePrescription): IssuePrescriptionCommand {
  const authorization = prescription.authorization
  return {
    patientId: prescription.patientId,
    prescribedBy: prescription.prescribedBy,
    issuedOn: prescription.issuedOn,
    items: prescription.items.map((item) => ({
      medicationId: item.medicationId,
      substitutionRefusalReason: item.substitutionRefusalReason,
      dosage: {
        amount: item.dosage.amount,
        unit: item.dosage.unit,
        frequencyPerDay: item.dosage.frequencyPerDay,
        durationDays: item.dosage.durationDays,
      },
    })),
    // A chave só aparece quando a tabela a traz: `authorization: undefined`
    // e ausência de `authorization` são a mesma coisa para o caso de uso, e
    // repetir a chave vazia faria o comando mentir sobre o que foi pedido.
    ...(authorization === undefined ? {} : { authorization }),
  }
}

function toConformanceResult(outcome: PrescriptionOutcome): ConformanceResult {
  if (outcome.outcome === 'accepted') return { outcome: 'accepted' }
  return { outcome: 'rejected', code: outcome.code }
}

export async function createCleanConformanceFacade(): Promise<CleanConformanceFacade> {
  const context: INestApplicationContext = await NestFactory.createApplicationContext(CleanModule, {
    logger: false,
  })
  const issue = context.get<IssuePrescriptionUseCase>(ISSUE_PRESCRIPTION_USE_CASE)
  const renew = context.get<RenewPrescriptionUseCase>(RENEW_PRESCRIPTION_USE_CASE)

  const run: PrescriptionFacade = async (command: ConformanceCommand) => {
    if (command.type === 'issuePrescription') {
      return toConformanceResult(await issue.execute(toIssueCommand(command)))
    }
    return toConformanceResult(
      await renew.execute({
        renewedOn: command.renewedOn,
        original: toIssueCommand(command.original),
      }),
    )
  }

  return { run, close: async () => context.close() }
}
