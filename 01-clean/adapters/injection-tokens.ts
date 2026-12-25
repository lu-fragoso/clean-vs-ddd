/**
 * Os tokens de injeção que o CONTROLLER precisa conhecer.
 *
 * Eles moram em `adapters/` e não em `infrastructure/` por causa da própria
 * Regra da Dependência: o controller está neste anel e não pode importar o anel
 * de fora. `infrastructure/` importa daqui livremente, porque essa seta aponta
 * para dentro.
 *
 * O resto dos tokens — repositórios, seed, política — está em
 * `infrastructure/injection-tokens.ts`, que é o único lugar que precisa deles.
 *
 * E o aviso que o `.dependency-cruiser.js` já traz: injeção por token é um
 * PONTO CEGO da verificação estática. O grafo fica impecável porque o caso de
 * uso nunca importa a implementação; se o wiring estiver errado, o depcruise
 * não tem como saber. Quem pega isso é a tabela de conformidade, que exercita o
 * sistema montado pelo Nest de verdade.
 */
export const ISSUE_PRESCRIPTION_USE_CASE = 'ISSUE_PRESCRIPTION_USE_CASE'
export const RENEW_PRESCRIPTION_USE_CASE = 'RENEW_PRESCRIPTION_USE_CASE'
// A mudança #1 trouxe a rota de leitura da autorização, e com ela o terceiro
// caso de uso que o controller precisa conhecer.
export const FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE =
  'FIND_PRESCRIPTION_AUTHORIZATION_USE_CASE'
