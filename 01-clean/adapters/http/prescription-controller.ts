import { Body, Controller, Inject, Post, Res } from '@nestjs/common'
import { UnknownReferenceError } from '../../usecases/errors.ts'
import { IssuePrescriptionUseCase } from '../../usecases/issue-prescription.ts'
import type { PrescriptionOutcome } from '../../usecases/outcome.ts'
import { RenewPrescriptionUseCase } from '../../usecases/renew-prescription.ts'
import { ISSUE_PRESCRIPTION_USE_CASE, RENEW_PRESCRIPTION_USE_CASE } from '../injection-tokens.ts'
import type { HttpResponder } from './http-responder.ts'
import {
  presentMalformedRequest,
  presentOutcome,
  presentUnknownReference,
  type HttpPayload,
} from './prescription-presenter.ts'
import { MalformedRequestError, toIssueCommand, toRenewCommand } from './prescription-request.ts'

/**
 * A borda REST, fina de propósito.
 *
 * O que este arquivo faz: converte corpo em comando, chama UM caso de uso,
 * entrega o desfecho ao *presenter*. O que ele não faz: decidir qualquer coisa
 * sobre prescrição. A §6.7 do spec diz que a camada HTTP é fina porque a
 * comparação entre as duas arquiteturas é sobre o miolo, e um controller gordo
 * moveria para a borda exatamente o que está sendo comparado.
 *
 * `@Inject` explícito nos dois parâmetros, e não injeção por tipo: é a mesma
 * convenção do registro de provider por fábrica, e é ela que mantém os anéis
 * internos livres de `design:paramtypes` e portanto de `reflect-metadata`.
 */
@Controller('prescriptions')
export class PrescriptionController {
  constructor(
    @Inject(ISSUE_PRESCRIPTION_USE_CASE)
    private readonly issuePrescription: IssuePrescriptionUseCase,
    @Inject(RENEW_PRESCRIPTION_USE_CASE)
    private readonly renewPrescription: RenewPrescriptionUseCase,
  ) {}

  @Post()
  async issue(@Body() body: unknown, @Res() response: HttpResponder): Promise<void> {
    await this.respond(response, async () => this.issuePrescription.execute(toIssueCommand(body)))
  }

  @Post('renewals')
  async renew(@Body() body: unknown, @Res() response: HttpResponder): Promise<void> {
    await this.respond(response, async () => this.renewPrescription.execute(toRenewCommand(body)))
  }

  private async respond(
    response: HttpResponder,
    run: () => Promise<PrescriptionOutcome>,
  ): Promise<void> {
    let payload: HttpPayload
    try {
      payload = presentOutcome(await run())
    } catch (error) {
      if (error instanceof MalformedRequestError) {
        payload = presentMalformedRequest(error.message)
      } else if (error instanceof UnknownReferenceError) {
        payload = presentUnknownReference(error.message)
      } else {
        throw error
      }
    }
    response.status(payload.status).json(payload.body)
  }
}
