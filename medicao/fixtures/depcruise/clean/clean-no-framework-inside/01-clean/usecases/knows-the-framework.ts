// VIOLA `clean-no-framework-inside`. A origem é `usecases/` e não `entities/`
// de propósito: a partir de `entities/` este mesmo import dispararia também
// `clean-entities-are-pure`, e uma fixture que viola duas regras não prova nada
// sobre nenhuma das duas.
import { Injectable } from '@nestjs/common'

@Injectable()
export class IssuePrescriptionUseCase {
  execute(): string {
    return 'issued'
  }
}
