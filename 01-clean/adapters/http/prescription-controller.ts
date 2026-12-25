import { Body, Controller, Get, Inject, Param, Post, Res } from '@nestjs/common'
import { UnknownReferenceError } from '../../usecases/errors.ts'
import { FindPrescriptionAuthorizationUseCase } from '../../usecases/find-prescription-authorization.ts'
import { IssuePrescriptionUseCase } from '../../usecases/issue-prescription.ts'
import type { PrescriptionOutcome } from '../../usecases/outcome.ts'
import { RenewPrescriptionUseCase } from '../../usecases/renew-prescription.ts'
import {
  FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE,
  ISSUE_PRESCRIPTION_USE_CASE,
  RENEW_PRESCRIPTION_USE_CASE,
} from '../injection-tokens.ts'
import type { HttpResponder } from './http-responder.ts'
import {
  presentAuthorization,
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
    @Inject(FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE)
    private readonly findAuthorization: FindPrescriptionAuthorizationUseCase,
  ) {}

  @Post()
  async issue(@Body() body: unknown, @Res() response: HttpResponder): Promise<void> {
    await this.respond(response, async () => this.issuePrescription.execute(toIssueCommand(body)))
  }

  @Post('renewals')
  async renew(@Body() body: unknown, @Res() response: HttpResponder): Promise<void> {
    await this.respond(response, async () => this.renewPrescription.execute(toRenewCommand(body)))
  }

  /**
   * A ROTA NOVA DA MUDANÇA #1: lê a autorização guardada com uma prescrição.
   *
   * Ela não passa por `respond`, que é específico de desfecho de emissão: uma
   * leitura não produz `PrescriptionOutcome` e forçá-la nesse molde faria a
   * borda engrossar — que é exatamente o que a §6.7 do spec proíbe. O
   * tratamento de `UnknownReferenceError` é o mesmo, e é o único que esta rota
   * pode produzir.
   */
  @Get(':prescriptionId/authorization')
  async authorization(
    @Param('prescriptionId') prescriptionId: string,
    @Res() response: HttpResponder,
  ): Promise<void> {
    let payload: HttpPayload
    try {
      payload = presentAuthorization(await this.findAuthorization.execute(prescriptionId))
    } catch (error) {
      if (!(error instanceof UnknownReferenceError)) throw error
      payload = presentUnknownReference(error.message)
    }
    response.status(payload.status).json(payload.body)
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
