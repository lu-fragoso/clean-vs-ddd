// A borda REST, fina de propósito.
//
// A §6.7 do spec diz que a camada HTTP é fina e que a comparação é sobre o
// miolo. Este controller cumpre isso literalmente: ele lê o corpo, chama um
// serviço de aplicação e traduz a falha. Não há regra de negócio aqui, não há
// `if` sobre domínio, e o dia em que houver, a comparação entre as duas
// arquiteturas passará a medir o que o autor pôs na borda.
//
// `@Inject` com token explícito, e não tipo de construtor: é a mesma convenção
// que faz os providers serem registrados por fábrica. Depender de
// `design:paramtypes` aqui funcionaria — este arquivo já é a borda e já importa
// o Nest —, mas tornaria o controller dependente da emissão de metadata do
// decorator, e o repositório prefere a ligação escrita à ligação inferida.
import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common'
import type { FindPrescriptionAuthorizationService } from '../application/find-prescription-authorization-service.ts'
import type { IssuePrescriptionService } from '../application/issue-prescription-service.ts'
import type { RenewPrescriptionService } from '../application/renew-prescription-service.ts'
import type {
  IssuePrescriptionCommand,
  RenewPrescriptionCommand,
} from '../application/prescription-commands.ts'
import {
  presentAuthorization,
  presentFailure,
  presentIssuedPrescription,
  type PrescriptionAuthorizationResource,
  type PrescriptionResource,
} from './prescription-presenter.ts'
import {
  FIND_PRESCRIPTION_AUTHORIZATION_SERVICE,
  ISSUE_PRESCRIPTION_SERVICE,
  RENEW_PRESCRIPTION_SERVICE,
} from './tokens.ts'

@Controller('prescriptions')
export class PrescriptionController {
  constructor(
    @Inject(ISSUE_PRESCRIPTION_SERVICE)
    private readonly issuing: IssuePrescriptionService,
    @Inject(RENEW_PRESCRIPTION_SERVICE)
    private readonly renewing: RenewPrescriptionService,
    @Inject(FIND_PRESCRIPTION_AUTHORIZATION_SERVICE)
    private readonly findingAuthorization: FindPrescriptionAuthorizationService,
  ) {}

  @Post()
  async issue(@Body() command: IssuePrescriptionCommand): Promise<PrescriptionResource> {
    try {
      return presentIssuedPrescription(await this.issuing.execute(command))
    } catch (error) {
      return presentFailure(error)
    }
  }

  @Post('renewals')
  async renew(@Body() command: RenewPrescriptionCommand): Promise<PrescriptionResource> {
    try {
      return presentIssuedPrescription(await this.renewing.execute(command))
    } catch (error) {
      return presentFailure(error)
    }
  }

  /** A ROTA NOVA DA MUDANÇA #1: a autorização guardada com uma prescrição. */
  @Get(':prescriptionId/authorization')
  async authorization(
    @Param('prescriptionId') prescriptionId: string,
  ): Promise<PrescriptionAuthorizationResource> {
    try {
      return presentAuthorization(await this.findingAuthorization.execute(prescriptionId))
    } catch (error) {
      return presentFailure(error)
    }
  }
}
