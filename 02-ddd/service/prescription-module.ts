// A composição: o módulo do Nest.
//
// POR QUE ELE MORA EM `service/` E NÃO EM `infrastructure/`. Na arquitetura em
// camadas de Evans, a infraestrutura é a camada de APOIO: as de cima a usam e
// ela não conhece nenhuma delas. A regra `ddd-service-is-the-edge` escreve isso
// e quebra o build se `infrastructure/` olhar para `service/`. Um módulo
// precisa conhecer o controller, os serviços de aplicação e os repositórios
// concretos ao mesmo tempo — e `service/`, a borda, é a única camada
// autorizada a conhecer os três. Pôr o módulo na infraestrutura exigiria
// afrouxar a regra, e a regra é o ponto do repositório.
//
// TODO PROVIDER É REGISTRADO POR FÁBRICA, com `inject` explícito, e nunca
// `providers: [X]`. É a convenção do repositório e aqui ela vale mais do que em
// qualquer outro lugar: é ela que mantém `domain/` e `application/` livres de
// decorator, de `design:paramtypes` e portanto de `reflect-metadata`. O preço é
// este arquivo ser mais verboso que um `@Injectable()` espalhado; o ganho é que
// um agregado continua sendo construível com `new` dentro de um teste que não
// sobe contêiner nenhum — que é precisamente o que a métrica de isolamento do
// domínio mede.
import { Module } from '@nestjs/common'
import { FindPrescriptionAuthorizationService } from '../application/find-prescription-authorization-service.ts'
import { IssuePrescriptionService } from '../application/issue-prescription-service.ts'
import { PrescribingContextAssembler } from '../application/prescribing-context-assembler.ts'
import { RenewPrescriptionService } from '../application/renew-prescription-service.ts'
import { createPrescriptionRepository } from '../infrastructure/prescription-repository-factory.ts'
import {
  SeededDrugInteractionRepository,
  SeededHealthPlanFormularyRepository,
  SeededMedicationRepository,
  SeededPatientRepository,
  SeededPractitionerRepository,
} from '../infrastructure/seeded-repositories.ts'
import { SeedSource } from '../infrastructure/seed-source.ts'
import { PrescriptionController } from './prescription-controller.ts'
import {
  DRUG_INTERACTION_REPOSITORY,
  FIND_PRESCRIPTION_AUTHORIZATION_SERVICE,
  HEALTH_PLAN_FORMULARY_REPOSITORY,
  ISSUE_PRESCRIPTION_SERVICE,
  MEDICATION_REPOSITORY,
  PATIENT_REPOSITORY,
  PRACTITIONER_REPOSITORY,
  PRESCRIBING_CONTEXT_ASSEMBLER,
  PRESCRIPTION_REPOSITORY,
  RENEWAL_POLICY,
  RENEW_PRESCRIPTION_SERVICE,
  SECOND_PRESCRIBER_POLICY,
  SEED_SOURCE,
} from './tokens.ts'
import type { DrugInteractionRepository } from '../domain/repositories/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from '../domain/repositories/health-plan-formulary-repository.ts'
import type { MedicationRepository } from '../domain/repositories/medication-repository.ts'
import type { PatientRepository } from '../domain/repositories/patient-repository.ts'
import type { PractitionerRepository } from '../domain/repositories/practitioner-repository.ts'
import type { PrescriptionRepository } from '../domain/repositories/prescription-repository.ts'
import type { RenewalPolicy } from '../domain/model/renewal-policy.ts'
import type { SecondPrescriberPolicy } from '../domain/model/second-prescriber-policy.ts'

@Module({
  controllers: [PrescriptionController],
  providers: [
    { provide: SEED_SOURCE, useFactory: (): SeedSource => SeedSource.load() },
    {
      provide: RENEWAL_POLICY,
      useFactory: (seed: SeedSource): RenewalPolicy => seed.renewalPolicy,
      inject: [SEED_SOURCE],
    },
    {
      // O limiar de R7, da mudança #1. Dado do seed, como a janela de
      // renovação: quem o lê é a infraestrutura, quem o aplica é o domínio.
      provide: SECOND_PRESCRIBER_POLICY,
      useFactory: (seed: SeedSource): SecondPrescriberPolicy => seed.secondPrescriberPolicy,
      inject: [SEED_SOURCE],
    },
    {
      provide: PATIENT_REPOSITORY,
      useFactory: (seed: SeedSource): PatientRepository => new SeededPatientRepository(seed),
      inject: [SEED_SOURCE],
    },
    {
      provide: PRACTITIONER_REPOSITORY,
      useFactory: (seed: SeedSource): PractitionerRepository =>
        new SeededPractitionerRepository(seed),
      inject: [SEED_SOURCE],
    },
    {
      provide: MEDICATION_REPOSITORY,
      useFactory: (seed: SeedSource): MedicationRepository => new SeededMedicationRepository(seed),
      inject: [SEED_SOURCE],
    },
    {
      provide: DRUG_INTERACTION_REPOSITORY,
      useFactory: (seed: SeedSource): DrugInteractionRepository =>
        new SeededDrugInteractionRepository(seed),
      inject: [SEED_SOURCE],
    },
    {
      // A única porta cuja implementação a Task 5 trocou por Postgres. As
      // A PORTA DE SAÍDA NOVA da mudança #2. Ela lê o seed como as outras
      // quatro de referência: o formulário é dado compartilhado pelas duas
      // arquiteturas, e trocá-lo por uma chamada de rede mediria
      // infraestrutura em vez de arquitetura.
      provide: HEALTH_PLAN_FORMULARY_REPOSITORY,
      useFactory: (seed: SeedSource): HealthPlanFormularyRepository =>
        new SeededHealthPlanFormularyRepository(seed),
      inject: [SEED_SOURCE],
    },
    {
      // A única porta cuja implementação a Task 5 troca por Postgres. As
      // outras quatro leem o seed, que é dado compartilhado e continua em
      // memória nos dois lados.
      //
      // ESTA LINHA É O CUSTO DA TROCA FORA DA INFRAESTRUTURA, deste lado. A
      // decisão de qual implementação usar mora em
      // `infrastructure/prescription-repository-factory.ts`, para que a borda
      // não passe a conhecer `pg`; mas alguém tem de CHAMAR a fábrica, e quem
      // compõe é este arquivo, que é de `service/`. É uma consequência da
      // taxonomia de camadas de Evans — infraestrutura é camada de APOIO e a
      // composição é da borda —, não um descuido, e está contada em
      // `infraSwap.ddd.outsideInfraFiles`.
      provide: PRESCRIPTION_REPOSITORY,
      useFactory: (): PrescriptionRepository => createPrescriptionRepository(),
    },
    {
      provide: PRESCRIBING_CONTEXT_ASSEMBLER,
      useFactory: (
        patients: PatientRepository,
        practitioners: PractitionerRepository,
        medications: MedicationRepository,
        interactions: DrugInteractionRepository,
        secondPrescriber: SecondPrescriberPolicy,
        formularies: HealthPlanFormularyRepository,
      ): PrescribingContextAssembler =>
        new PrescribingContextAssembler(
          patients,
          practitioners,
          medications,
          interactions,
          secondPrescriber,
          formularies,
        ),
      inject: [
        PATIENT_REPOSITORY,
        PRACTITIONER_REPOSITORY,
        MEDICATION_REPOSITORY,
        DRUG_INTERACTION_REPOSITORY,
        SECOND_PRESCRIBER_POLICY,
        HEALTH_PLAN_FORMULARY_REPOSITORY,
      ],
    },
    {
      provide: FIND_PRESCRIPTION_AUTHORIZATION_SERVICE,
      useFactory: (prescriptions: PrescriptionRepository): FindPrescriptionAuthorizationService =>
        new FindPrescriptionAuthorizationService(prescriptions),
      inject: [PRESCRIPTION_REPOSITORY],
    },
    {
      provide: ISSUE_PRESCRIPTION_SERVICE,
      useFactory: (
        assembler: PrescribingContextAssembler,
        prescriptions: PrescriptionRepository,
      ): IssuePrescriptionService => new IssuePrescriptionService(assembler, prescriptions),
      inject: [PRESCRIBING_CONTEXT_ASSEMBLER, PRESCRIPTION_REPOSITORY],
    },
    {
      provide: RENEW_PRESCRIPTION_SERVICE,
      useFactory: (
        assembler: PrescribingContextAssembler,
        prescriptions: PrescriptionRepository,
        policy: RenewalPolicy,
      ): RenewPrescriptionService =>
        new RenewPrescriptionService(assembler, prescriptions, policy),
      inject: [PRESCRIBING_CONTEXT_ASSEMBLER, PRESCRIPTION_REPOSITORY, RENEWAL_POLICY],
    },
  ],
})
export class PrescriptionModule {}
