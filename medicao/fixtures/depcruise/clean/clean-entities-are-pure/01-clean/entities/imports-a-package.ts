// VIOLA `clean-entities-are-pure` pela outra metade da regra: um pacote de
// `node_modules` que não é builtin do Node. `rxjs` está aqui de propósito por
// NÃO ser framework — se fosse `@nestjs`, esta fixture dispararia também
// `clean-no-framework-inside` e deixaria de provar algo sobre a regra que ela
// nomeia.
import { firstValueFrom } from 'rxjs'

export const settle = firstValueFrom
