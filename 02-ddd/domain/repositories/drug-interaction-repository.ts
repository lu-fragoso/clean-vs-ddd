// O repositório das interações medicamentosas.
//
// É O ÚNICO REPOSITÓRIO DESTE MODELO QUE NÃO DEVOLVE UMA RAIZ DE AGREGADO, e a
// exceção está declarada aqui em vez de escondida. `DrugInteraction` é objeto
// de valor: não tem identidade própria além do par, não tem ciclo de vida e não
// é alterado — é dado de referência. O que se busca dele não é uma instância, é
// o CATÁLOGO inteiro, que o `SevereInteractionPolicy` consulta em memória.
//
// A alternativa seria `severityBetween(a, b): Promise<...>` no repositório, com
// uma ida à persistência por par de itens. Isso poria a regra R2 do lado de lá
// da fronteira: a decisão sobre o conjunto passaria a depender de N consultas
// assíncronas e o agregado deixaria de poder decidir sozinho. Carregar o
// catálogo e deixar o serviço de domínio percorrê-lo é o que mantém
// `Prescription.issue` síncrono e a invariante dentro do agregado.
import type { DrugInteractionCatalogue } from '../model/drug-interaction.ts'

export interface DrugInteractionRepository {
  catalogue(): Promise<DrugInteractionCatalogue>
}
