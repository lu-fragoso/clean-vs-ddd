# Clean Architecture vs DDD

> O mesmo domínio modelado nas duas abordagens, comparado pelo custo de mudar.
> **Status:** planejamento — ainda sem implementação.

## A decisão que este repositório investiga

Arquitetura Limpa e DDD são frequentemente tratados como sinônimos, ou como se um substituísse o outro. Não são, e não substitui. Eles respondem perguntas diferentes:

- **Arquitetura Limpa** foca na **organização do código** — separação de preocupações, independência de frameworks, testabilidade. Baseia-se em SOLID e inversão de dependências, com camadas concêntricas: Entidades → Casos de Uso → Adaptadores → Estruturas.
- **DDD** foca na **modelagem do domínio** — alinhar o software ao conhecimento do negócio, com linguagem ubíqua compartilhada entre dev e especialista. Baseia-se em Entidades, Objetos de Valor, Agregados, Repositórios e Serviços de Domínio, com o sistema dividido em contextos limitados.

Este repositório implementa o **mesmo domínio** nas duas e força a comparação a ser concreta.

## Alternativas implementadas

| Pasta | Abordagem | Estrutura |
|---|---|---|
| `01-clean/` | Arquitetura Limpa | Camadas concêntricas; a Regra da Dependência aponta sempre para dentro |
| `02-ddd/` | DDD | Camadas Domínio / Aplicação / Serviço / Infraestrutura; domínio ignorante de persistência e infraestrutura |

## Como a decisão será medida

Comparar arquiteturas é mais difícil que comparar APIs — não dá para medir latência de uma decisão de design. A métrica aqui é **custo de mudança**, que é o que arquitetura realmente compra:

1. **Teste de isolamento do domínio** — é possível testar as regras de negócio sem banco, sem HTTP, sem framework? Quantas linhas de setup cada teste exige?
2. **Custo de um requisito novo** — implementar a *mesma* regra de negócio nova nas duas versões e contar: arquivos tocados, linhas alteradas, testes quebrados.
3. **Custo de trocar infraestrutura** — substituir o repositório de Postgres por um em memória. Quantos arquivos fora da camada de infra precisam mudar? (Idealmente: zero.)
4. **Direção das dependências** — verificada automaticamente, não por inspeção visual. Uma violação da Regra da Dependência deve **quebrar o build**, não passar no code review.

O item 4 é o mais valioso: arquitetura que não é verificada por ferramenta é arquitetura que já foi violada e ninguém percebeu. É exatamente o risco descrito no material da disciplina — a arquitetura executável em produção acaba diferente da arquitetura imaginada pelo arquiteto.

## A decisão registrada

`docs/adr-001-clean-ou-ddd.md`. O desfecho esperado **não** é "X venceu" — é delimitar em que contexto cada uma compensa, e em que contexto as duas juntas são exagero.

## Origem acadêmica

Módulo 2 — Arquitetura de Back End (Prof. Marco Mendes), **Unidade 2 — Estilo Arquitetural em Camadas**.

Cobre: MVC, MVVM, DDD (linguagem ubíqua, camadas, ignorância de persistência e infraestrutura, padrões de desenho), Arquitetura Limpa (Regra da Dependência, Princípio do Reuso Comum) e a comparação objetivos / princípios / abordagem entre as duas.

Complementado por Módulo 1, documento *Arquitetura CLEAN*, que trata dos mesmos pilares aplicados ao front-end.

## Relação com os outros repositórios

Os serviços do [`hospital-integration`](../hospital-integration) são escritos na abordagem que se mostrar mais adequada ao domínio clínico — que tem regras de negócio densas e vocabulário próprio, dois sinais que historicamente favorecem DDD. A decisão fica registrada lá, apontando para aqui.

## Roadmap

- [ ] Escolher o domínio (candidato: um subdomínio clínico, para alimentar o `hospital-integration`)
- [ ] Levantar a linguagem ubíqua do domínio escolhido
- [ ] `01-clean` — implementação em camadas concêntricas
- [ ] `02-ddd` — implementação com agregados e repositórios
- [ ] Teste automatizado de direção de dependências nas duas
- [ ] Requisito novo implementado nas duas, com contagem de impacto
- [ ] `docs/adr-001` — em que contexto cada uma compensa

## Stack

TypeScript · Node.js · NestJS · Vitest

## Como rodar

Ainda não aplicável — o repositório está na fase de definição de escopo.
