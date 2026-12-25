// VIOLA `ddd-domain-is-ignorant` pela outra metade da regra: um pacote de
// `node_modules` que não é builtin do Node. `rxjs` está aqui de propósito por
// NÃO ser nem framework nem driver — se fosse `@nestjs` ou `pg`, esta fixture
// dispararia também `ddd-no-orm-in-domain` e deixaria de provar algo sobre a
// regra que ela nomeia.
import { firstValueFrom } from 'rxjs'

export const settle = firstValueFrom
