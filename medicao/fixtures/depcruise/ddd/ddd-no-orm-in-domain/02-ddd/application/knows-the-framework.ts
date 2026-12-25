// VIOLA `ddd-no-orm-in-domain`. A origem é `application/` e não `domain/` de
// propósito: a partir de `domain/` este mesmo import dispararia também
// `ddd-domain-is-ignorant`, e uma fixture que viola duas regras não prova nada
// sobre nenhuma das duas.
//
// É também a METADE NÃO REDUNDANTE da regra. Para `domain/` ela repete o que a
// ignorância já proíbe; para `application/` ela é a única coisa que impede um
// `@Injectable()` de entrar no serviço de aplicação.
import { Injectable } from '@nestjs/common'

@Injectable()
export class IssuePrescriptionService {
  execute(): string {
    return 'issued'
  }
}
