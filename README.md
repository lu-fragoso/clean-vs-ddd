# Clean Architecture vs DDD

> O mesmo domínio modelado nas duas abordagens, comparado pelo custo de mudar.
> **Status:** planejamento — ainda sem implementação.

## A decisão que este repositório investiga

Arquitetura Limpa e DDD são frequentemente tratados como sinônimos, ou como se um substituísse o outro. Não são, e não substitui. Eles respondem perguntas diferentes:

- **Arquitetura Limpa** foca na **organização do código** — separação de preocupações, independência de frameworks, testabilidade. Baseia-se em SOLID e inversão de dependências, com camadas concêntricas: Entidades → Casos de Uso → Adaptadores → Estruturas.
- **DDD** foca na **modelagem do domínio** — alinhar o software ao conhecimento do negócio, com linguagem ubíqua compartilhada entre dev e especialista. Baseia-se em Entidades, Objetos de Valor, Agregados, Repositórios e Serviços de Domínio, com o sistema dividido em contextos limitados.

Este repositório implementa o **mesmo domínio** nas duas e força a comparação a ser concreta.

## O domínio: prescrição médica

A escolha não é neutra. Um CRUD tornaria a comparação desonesta — Clean venceria por simplicidade e o repositório não provaria nada. É preciso um domínio com **regras densas e vocabulário próprio**, que são os sinais que historicamente favorecem DDD:

- **Regras densas:** limite de posologia, interação medicamentosa, alergia do paciente, medicamento controlado, duração máxima, renovação
- **Linguagem ubíqua real:** Prescritor, Posologia, Princípio Ativo, Medicamento Controlado, Dispensação, Interação Medicamentosa
- **Agregado natural:** `Prescrição` é raiz, contendo `Itens`. A invariante *"não prescrever medicamento ao qual o paciente é alérgico"* tem que ser garantida na fronteira do agregado — que é exatamente o que um agregado existe para fazer
- **Objetos de valor naturais:** `Posologia` (dose + frequência + duração), `CRM`

É o mesmo domínio da SAGA do [`hospital-integration`](../hospital-integration). O modelo que sair daqui é o que roda lá.

## A mudança em envelope lacrado

Medir "custo de implementar um requisito novo" tem um furo metodológico grave se feito de forma ingênua: **se eu conheço a mudança enquanto escrevo as duas arquiteturas, inconscientemente construo ambas para acomodá-la.** O resultado vira profecia autorrealizável.

A correção: a mudança é escrita em `docs/mudanca-planejada.md` e **commitada antes de qualquer linha das duas implementações**. O histórico do git serve de prova verificável — qualquer avaliador roda `git log` e confirma a ordem.

A mudança lacrada:

> Medicamento controlado passa a exigir autorização de um segundo prescritor quando a duração ultrapassa 30 dias.

Escolhida por atravessar regra de domínio, novo dado persistido, nova entidade, novo endpoint e autorização. Mudança que toca uma camada só não diferencia arquitetura nenhuma.

## Alternativas implementadas

| Pasta | Abordagem | Estrutura |
|---|---|---|
| `01-clean/` | Arquitetura Limpa | Camadas concêntricas; a Regra da Dependência aponta sempre para dentro |
| `02-ddd/` | DDD | Camadas Domínio / Aplicação / Serviço / Infraestrutura; domínio ignorante de persistência e infraestrutura |

## Como a decisão será medida

Comparar arquiteturas é mais difícil que comparar APIs — não dá para medir latência de uma decisão de design. A métrica aqui é **custo de mudança**, que é o que arquitetura realmente compra:

1. **Teste de isolamento do domínio** — é possível testar as regras de negócio sem banco, sem HTTP, sem framework? Quantas linhas de setup cada teste exige?
2. **Custo de um requisito novo** — implementar a *mesma* regra de negócio nova nas duas versões e contar: arquivos tocados, linhas alteradas, testes quebrados.
3. **Custo de trocar infraestrutura** — substituir o repositório em memória por um de Postgres. Quantos arquivos **fora** da camada de infra precisam mudar? (Idealmente: zero.) Este é o único motivo de existir um Postgres aqui — não é para persistir nada de verdade, é para ter o que trocar.
4. **Direção das dependências** — verificada automaticamente, não por inspeção visual. Uma violação da Regra da Dependência deve **quebrar o build**, não passar no code review.

O item 4 é o mais valioso: arquitetura que não é verificada por ferramenta é arquitetura que já foi violada e ninguém percebeu. É exatamente o risco descrito no material da disciplina — a arquitetura executável em produção acaba diferente da arquitetura imaginada pelo arquiteto.

Ferramenta: **`dependency-cruiser`**, configurado com as regras das duas arquiteturas. Bônus prático — ela também gera o grafo de dependências em imagem, reaproveitado neste README: regra, verificação e diagrama saem da mesma configuração.

As contagens e os grafos ficam em `medicao/`. **Desvio consciente da anatomia dos outros repositórios**, onde a pasta é `benchmark/`: aqui não há carga nem latência, apenas contagem de impacto. Chamar isso de benchmark seria impreciso.

## A decisão registrada

`docs/adr-001-clean-ou-ddd.md`. O desfecho esperado **não** é "X venceu" — é delimitar em que contexto cada uma compensa, e em que contexto as duas juntas são exagero.

## Origem acadêmica

Módulo 2 — Arquitetura de Back End (Prof. Marco Mendes), **Unidade 2 — Estilo Arquitetural em Camadas**.

Cobre: MVC, MVVM, DDD (linguagem ubíqua, camadas, ignorância de persistência e infraestrutura, padrões de desenho), Arquitetura Limpa (Regra da Dependência, Princípio do Reuso Comum) e a comparação objetivos / princípios / abordagem entre as duas.

Complementado por Módulo 1, documento *Arquitetura CLEAN*, que trata dos mesmos pilares aplicados ao front-end.

## Relação com os outros repositórios

Os serviços do [`hospital-integration`](../hospital-integration) são escritos na abordagem que se mostrar mais adequada ao domínio clínico — que tem regras de negócio densas e vocabulário próprio, dois sinais que historicamente favorecem DDD. A decisão fica registrada lá, apontando para aqui.

## Roadmap

- [ ] `docs/linguagem-ubiqua.md` — vocabulário do domínio de prescrição
- [ ] `docs/mudanca-planejada.md` — **commitado antes de qualquer implementação**
- [ ] `01-clean` — implementação em camadas concêntricas
- [ ] `02-ddd` — implementação com agregados e repositórios
- [ ] `.dependency-cruiser.js` — regras das duas; violação quebra o build
- [ ] Teste de isolamento do domínio nas duas
- [ ] Repositório Postgres, só para o teste de troca de infraestrutura
- [ ] A mudança lacrada implementada nas duas, com contagem de impacto
- [ ] `medicao/` — contagens e grafos de dependência
- [ ] `docs/adr-001` — em que contexto cada uma compensa

## Explicitamente fora de escopo

- **Camada HTTP elaborada** — as duas expõem o mesmo REST fino. A comparação é sobre o miolo, não sobre a borda.
- **MVC e MVVM** — estão na mesma unidade da ementa, mas são padrões de apresentação. Entrariam como ruído numa comparação sobre organização de domínio.

## Stack

TypeScript · Node.js · NestJS · Vitest · **Yarn 4**

## Como rodar

Ainda não aplicável — o repositório está na fase de definição de escopo.
