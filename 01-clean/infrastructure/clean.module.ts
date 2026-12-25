import { Module } from '@nestjs/common'
import { PrescriptionController } from '../adapters/http/prescription-controller.ts'
import { InMemoryDrugInteractionRepository } from '../adapters/in-memory/in-memory-drug-interaction-repository.ts'
import { InMemoryHealthPlanFormularyRepository } from '../adapters/in-memory/in-memory-health-plan-formulary-repository.ts'
import { InMemoryMedicationRepository } from '../adapters/in-memory/in-memory-medication-repository.ts'
import { InMemoryPatientRepository } from '../adapters/in-memory/in-memory-patient-repository.ts'
import { InMemoryPractitionerRepository } from '../adapters/in-memory/in-memory-practitioner-repository.ts'
import {
  FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE,
  ISSUE_PRESCRIPTION_USE_CASE,
  RENEW_PRESCRIPTION_USE_CASE,
} from '../adapters/injection-tokens.ts'
import type { SeedData } from '../adapters/seed-data.ts'
import { RenewalPolicy } from '../entities/renewal-policy.ts'
import { SecondPrescriberPolicy } from '../entities/second-prescriber-policy.ts'
import { FindPrescriptionAuthorizationUseCase } from '../usecases/find-prescription-authorization.ts'
import { IssuePrescriptionUseCase } from '../usecases/issue-prescription.ts'
import type { DrugInteractionRepository } from '../usecases/ports/drug-interaction-repository.ts'
import type { HealthPlanFormularyRepository } from '../usecases/ports/health-plan-formulary-repository.ts'
import type { IdentifierGenerator } from '../usecases/ports/identifier-generator.ts'
import type { MedicationRepository } from '../usecases/ports/medication-repository.ts'
import type { PatientRepository } from '../usecases/ports/patient-repository.ts'
import type { PractitionerRepository } from '../usecases/ports/practitioner-repository.ts'
import type { PrescriptionRepository } from '../usecases/ports/prescription-repository.ts'
import { PrescriptionAssembler } from '../usecases/prescription-assembler.ts'
import { RenewPrescriptionUseCase } from '../usecases/renew-prescription.ts'
import { seedFilePath } from './configuration.ts'
import {
  DRUG_INTERACTION_REPOSITORY,
  HEALTH_PLAN_FORMULARY_REPOSITORY,
  IDENTIFIER_GENERATOR,
  MEDICATION_REPOSITORY,
  PATIENT_REPOSITORY,
  PRACTITIONER_REPOSITORY,
  PRESCRIPTION_ASSEMBLER,
  PRESCRIPTION_REPOSITORY,
  RENEWAL_POLICY,
  SECOND_PRESCRIBER_POLICY,
  SEED_DATA,
} from './injection-tokens.ts'
import { createIdentifierGenerator, createPrescriptionRepository } from './repository-selection.ts'
import { readSeedFile } from './seed-file-reader.ts'

/**
 * A RAIZ DE COMPOSIÇÃO. É o único arquivo do `01-clean` que conhece todos os
 * anéis ao mesmo tempo, e é por isso que ele está no mais externo deles.
 *
 * TODO provider é registrado por FÁBRICA com `inject` explícito, e nunca
 * `providers: [X]`. A convenção é do repositório inteiro, e aqui ela vale mais
 * do que em qualquer outro lugar: `providers: [X]` faria o Nest resolver as
 * dependências de `X` pelo `design:paramtypes`, o que obrigaria `X` a carregar
 * decorator e `reflect-metadata`. Como `X` é um caso de uso, isso significaria
 * `@nestjs/common` dentro de `usecases/` — exatamente o que
 * `clean-no-framework-inside` proíbe. A convenção de wiring é o que mantém a
 * regra de dependência cumprível.
 *
 * Note o que este arquivo NÃO precisa fazer: nenhuma linha dele interpreta uma
 * regra clínica. Trocar `InMemoryPrescriptionRepository` por um de Postgres é
 * mudar uma fábrica — e na Task 5 isso foi EXERCIDO em vez de prometido: as
 * duas fábricas abaixo passaram a chamar `repository-selection.ts`, e nenhum
 * arquivo de `entities/`, `usecases/` ou `adapters/` mudou por causa disso.
 * O número está em `infraSwap.clean.outsideInfraFilesChanged`.
 */
@Module({
  controllers: [PrescriptionController],
  providers: [
    {
      provide: SEED_DATA,
      useFactory: (): SeedData => readSeedFile(seedFilePath()),
    },
    {
      provide: PATIENT_REPOSITORY,
      useFactory: (seed: SeedData): PatientRepository =>
        new InMemoryPatientRepository(seed.patients),
      inject: [SEED_DATA],
    },
    {
      provide: MEDICATION_REPOSITORY,
      useFactory: (seed: SeedData): MedicationRepository =>
        new InMemoryMedicationRepository(seed.medications),
      inject: [SEED_DATA],
    },
    {
      provide: PRACTITIONER_REPOSITORY,
      useFactory: (seed: SeedData): PractitionerRepository =>
        new InMemoryPractitionerRepository(seed.practitioners),
      inject: [SEED_DATA],
    },
    {
      provide: DRUG_INTERACTION_REPOSITORY,
      useFactory: (seed: SeedData): DrugInteractionRepository =>
        new InMemoryDrugInteractionRepository(
          seed.drugInteractions,
          seed.policy.rejectingInteractionSeverity,
        ),
      inject: [SEED_DATA],
    },
    {
      // A ÚNICA PORTA QUE ESCREVE, e portanto a coisa que a troca de
      // infraestrutura troca. `REPOSITORY=memory|postgres`, memória por
      // padrão; a decisão mora em `repository-selection.ts`, deste mesmo anel.
      // A PORTA DE SAÍDA NOVA da mudança #2. Ela lê o seed como as outras
      // quatro de referência: o formulário é dado compartilhado pelas duas
      // arquiteturas, e trocá-lo por uma chamada de rede mediria
      // infraestrutura em vez de arquitetura.
      provide: HEALTH_PLAN_FORMULARY_REPOSITORY,
      useFactory: (seed: SeedData): HealthPlanFormularyRepository =>
        new InMemoryHealthPlanFormularyRepository(seed.healthPlanFormularies),
      inject: [SEED_DATA],
    },
    {
      provide: PRESCRIPTION_REPOSITORY,
      useFactory: (
        patients: PatientRepository,
        medications: MedicationRepository,
        practitioners: PractitionerRepository,
      ): PrescriptionRepository =>
        createPrescriptionRepository({ patients, medications, practitioners }),
      // A implementação em Postgres precisa dos três para reidratar: a entidade
      // `Prescription` do `01-clean` guarda os OBJETOS e não as identidades.
      inject: [PATIENT_REPOSITORY, MEDICATION_REPOSITORY, PRACTITIONER_REPOSITORY],
    },
    {
      provide: IDENTIFIER_GENERATOR,
      useFactory: (): IdentifierGenerator => createIdentifierGenerator(),
    },
    {
      provide: RENEWAL_POLICY,
      useFactory: (seed: SeedData): RenewalPolicy =>
        new RenewalPolicy(seed.policy.renewalValidityWindowDays),
      inject: [SEED_DATA],
    },
    {
      // O limiar de R7 é dado do seed, do mesmo jeito que a janela de
      // renovação é. Quem lê o seed é este anel; quem aplica a comparação é a
      // entidade.
      provide: SECOND_PRESCRIBER_POLICY,
      useFactory: (seed: SeedData): SecondPrescriberPolicy =>
        new SecondPrescriberPolicy(seed.policy.secondPrescriberAuthorizationAboveDays),
      inject: [SEED_DATA],
    },
    {
      provide: PRESCRIPTION_ASSEMBLER,
      useFactory: (
        patients: PatientRepository,
        medications: MedicationRepository,
        practitioners: PractitionerRepository,
        identifiers: IdentifierGenerator,
      ): PrescriptionAssembler =>
        new PrescriptionAssembler(patients, medications, practitioners, identifiers),
      inject: [
        PATIENT_REPOSITORY,
        MEDICATION_REPOSITORY,
        PRACTITIONER_REPOSITORY,
        IDENTIFIER_GENERATOR,
      ],
    },
    {
      provide: ISSUE_PRESCRIPTION_USE_CASE,
      useFactory: (
        assembler: PrescriptionAssembler,
        interactions: DrugInteractionRepository,
        prescriptions: PrescriptionRepository,
        secondPrescriber: SecondPrescriberPolicy,
        formularies: HealthPlanFormularyRepository,
      ): IssuePrescriptionUseCase =>
        new IssuePrescriptionUseCase(
          assembler,
          interactions,
          prescriptions,
          secondPrescriber,
          formularies,
        ),
      inject: [
        PRESCRIPTION_ASSEMBLER,
        DRUG_INTERACTION_REPOSITORY,
        PRESCRIPTION_REPOSITORY,
        SECOND_PRESCRIBER_POLICY,
        HEALTH_PLAN_FORMULARY_REPOSITORY,
      ],
    },
    {
      provide: FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE,
      useFactory: (prescriptions: PrescriptionRepository): FindPrescriptionAuthorizationUseCase =>
        new FindPrescriptionAuthorizationUseCase(prescriptions),
      inject: [PRESCRIPTION_REPOSITORY],
    },
    {
      provide: RENEW_PRESCRIPTION_USE_CASE,
      useFactory: (
        assembler: PrescriptionAssembler,
        interactions: DrugInteractionRepository,
        prescriptions: PrescriptionRepository,
        renewalPolicy: RenewalPolicy,
        secondPrescriber: SecondPrescriberPolicy,
        formularies: HealthPlanFormularyRepository,
      ): RenewPrescriptionUseCase =>
        new RenewPrescriptionUseCase(
          assembler,
          interactions,
          prescriptions,
          renewalPolicy,
          secondPrescriber,
          formularies,
        ),
      inject: [
        PRESCRIPTION_ASSEMBLER,
        DRUG_INTERACTION_REPOSITORY,
        PRESCRIPTION_REPOSITORY,
        RENEWAL_POLICY,
        SECOND_PRESCRIBER_POLICY,
        HEALTH_PLAN_FORMULARY_REPOSITORY,
      ],
    },
  ],
})
export class CleanModule {}
