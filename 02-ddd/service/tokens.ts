// Os tokens de injeção, num lugar só.
//
// Eles existem porque este repositório registra provider POR FÁBRICA com
// `inject` explícito, e nunca `providers: [X]`. A consequência é a que
// interessa: nem o serviço de aplicação nem o agregado carregam decorator
// nenhum, e portanto nem `reflect-metadata` nem `design:paramtypes` — as
// camadas internas continuam construíveis com `new` num teste, sem contêiner.
//
// E o custo, declarado: injeção por token é o PONTO CEGO Nº 1 do
// `dependency-cruiser`. O grafo fica impecável porque o domínio nunca importa a
// implementação, e se o wiring estiver errado a ferramenta não tem como saber.
// É por isso que a tabela de conformidade roda contra o contêiner MONTADO, e
// não contra classes instanciadas à mão.
export const PATIENT_REPOSITORY = 'PATIENT_REPOSITORY'
export const PRACTITIONER_REPOSITORY = 'PRACTITIONER_REPOSITORY'
export const MEDICATION_REPOSITORY = 'MEDICATION_REPOSITORY'
export const DRUG_INTERACTION_REPOSITORY = 'DRUG_INTERACTION_REPOSITORY'
export const HEALTH_PLAN_FORMULARY_REPOSITORY = 'HEALTH_PLAN_FORMULARY_REPOSITORY'
export const PRESCRIPTION_REPOSITORY = 'PRESCRIPTION_REPOSITORY'
export const SEED_SOURCE = 'SEED_SOURCE'
export const RENEWAL_POLICY = 'RENEWAL_POLICY'
export const PRESCRIBING_CONTEXT_ASSEMBLER = 'PRESCRIBING_CONTEXT_ASSEMBLER'
export const ISSUE_PRESCRIPTION_SERVICE = 'ISSUE_PRESCRIPTION_SERVICE'
export const RENEW_PRESCRIPTION_SERVICE = 'RENEW_PRESCRIPTION_SERVICE'
// Os dois que a MUDANÇA #1 trouxe: o limiar de R7 e o serviço da rota de
// leitura da autorização.
export const SECOND_PRESCRIBER_POLICY = 'SECOND_PRESCRIBER_POLICY'
export const FIND_PRESCRIPTION_AUTHORIZATION_SERVICE = 'FIND_PRESCRIPTION_AUTHORIZATION_SERVICE'
