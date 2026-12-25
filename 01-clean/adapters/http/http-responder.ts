/**
 * O MÍNIMO que o controller precisa de um objeto de resposta HTTP.
 *
 * Declarado aqui em vez de importado do `express` de propósito. O `express` é
 * detalhe do anel de fora — ele entra por `@nestjs/platform-express`, em
 * `main.ts` —, e um controller que importasse `Response` do express passaria a
 * conhecer o servidor que por acaso o hospeda hoje.
 *
 * Em tempo de execução o Nest entrega o `Response` do express, que satisfaz
 * esta forma estruturalmente. Nenhuma adaptação é necessária; é o sistema de
 * tipos estrutural do TypeScript fazendo o trabalho que uma interface de porta
 * faria em outra linguagem.
 */
export interface HttpResponder {
  status(code: number): HttpResponder
  json(body: unknown): void
}
