# Clean Architecture vs DDD

> O mesmo domínio modelado nas duas abordagens, comparado pelo custo de mudar.
> **Status:** as duas implementações estão prontas e verdes na mesma tabela de
> conformidade; a mudança **#1** está implementada e medida nas duas. Faltam a
> troca de infraestrutura e a mudança **#2**, que é a sorteada.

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

## As duas mudanças, e por que são duas

Medir "custo de implementar um requisito novo" tem um furo metodológico grave se feito de forma ingênua: **se eu conheço a mudança enquanto escrevo as duas arquiteturas, inconscientemente construo ambas para acomodá-la.** O resultado vira profecia autorrealizável.

A correção usual é escrever a mudança em `docs/mudanca-planejada.md` e commitá-la antes de qualquer linha das implementações, usando o `git log` como prova. **Esse mecanismo resolve uma ameaça e é cego contra outra**, e este repositório diz quais:

- **a mudança ser reescrita depois dos fatos** — o commit-antes resolve isso por inteiro;
- **as implementações serem construídas para acomodar a mudança** — o commit-antes não faz nada contra esta.

E a mudança abaixo é pública desde o **primeiro commit deste README**:

> Medicamento controlado passa a exigir autorização de um segundo prescritor quando a duração ultrapassa 30 dias.

Logo, **o envelope dela já está aberto, e não há como fechá-lo.** Em vez de fingir o contrário, o repositório usa duas mudanças:

| | Mudança #1 | Mudança #2 |
|---|---|---|
| Texto | `docs/mudanca-planejada.md` — a de cima, literal | Um de três candidatos em `docs/mudancas-lacradas/`, revelado na Task 6 |
| Conhecida ao construir as arquiteturas? | **Sim.** Está publicada | O **pool** é conhecido; **qual dos três** não |
| Papel | **Calibração.** Valida o medidor, o classificador de camadas e o guarda de prosa, com o viés declarado em `contaminated: true` no próprio artefato | **Carrega a conclusão.** É dela que o ADR fala de custo de mudança |
| Ordem de implementação | Clean primeiro | DDD primeiro — a alternância é parte do desenho |

A mudança #2 está lacrada por `sha256` em [`docs/mudancas-lacradas.lock`](docs/mudancas-lacradas.lock), que é o primeiro commit do repositório depois deste README, e será sorteada por uma rodada futura da rede **drand** — um valor que não existia quando o lacre foi feito. Qualquer pessoa reverifica a rodada contra a rede, hoje ou em cinco anos.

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

## O que já foi medido

A mudança #1 foi implementada nos dois lados e medida. Todo número abaixo tem campo em [`medicao/results.json`](medicao/results.json), e um teste falha se esta página divergir dele.

| | Clean | DDD |
|---|---|---|
| Arquivos de produção tocados | `19` <!-- medicao:change.open.clean.filesTouched.production --> | `17` <!-- medicao:change.open.ddd.filesTouched.production --> |
| Linhas acrescentadas | `774` <!-- medicao:change.open.clean.lines.added --> | `831` <!-- medicao:change.open.ddd.lines.added --> |
| Camadas atravessadas | `4` <!-- medicao:change.open.clean.layersTouchedCount --> | `4` <!-- medicao:change.open.ddd.layersTouchedCount --> |
| Violações da própria regra de dependência | `0` <!-- medicao:dependencyRule.clean.violations --> | `0` <!-- medicao:dependencyRule.ddd.violations --> |

As duas passam nos `18` <!-- medicao:conformanceCases --> casos da mesma tabela de conformidade.

Contra o limiar escrito em `docs/mudancas-lacradas.lock` **antes de qualquer número existir**, essa diferença é **indistinguível ao ruído de estilo de um autor só** — e, como a mudança #1 está contaminada por desenho, ela não é a base da conclusão. O [`medicao/README.md`](medicao/README.md) traz os números completos, o veredito contra o limiar e a seção que mais importa: **o que a calibração descobriu que o medidor erra.**

## A decisão registrada

`docs/adr-001-clean-ou-ddd.md`. O desfecho esperado **não** é "X venceu" — é delimitar em que contexto cada uma compensa, e em que contexto as duas juntas são exagero.

## Origem acadêmica

Módulo 2 — Arquitetura de Back End (Prof. Marco Mendes), **Unidade 2 — Estilo Arquitetural em Camadas**.

Cobre: MVC, MVVM, DDD (linguagem ubíqua, camadas, ignorância de persistência e infraestrutura, padrões de desenho), Arquitetura Limpa (Regra da Dependência, Princípio do Reuso Comum) e a comparação objetivos / princípios / abordagem entre as duas.

Complementado por Módulo 1, documento *Arquitetura CLEAN*, que trata dos mesmos pilares aplicados ao front-end.

## Relação com os outros repositórios

Os serviços do [`hospital-integration`](../hospital-integration) são escritos na abordagem que se mostrar mais adequada ao domínio clínico — que tem regras de negócio densas e vocabulário próprio, dois sinais que historicamente favorecem DDD. A decisão fica registrada lá, apontando para aqui.

## Roadmap

- [x] `docs/linguagem-ubiqua.md` — vocabulário do domínio de prescrição
- [x] `docs/mudanca-planejada.md` — **commitado antes de qualquer implementação**
- [x] `01-clean` — implementação em camadas concêntricas
- [x] `02-ddd` — implementação com agregados e repositórios
- [x] `.dependency-cruiser.js` — regras das duas; violação quebra o build
- [x] Teste de isolamento do domínio nas duas
- [ ] Repositório Postgres, só para o teste de troca de infraestrutura
- [x] A mudança **#1** (aberta, de calibração) implementada nas duas, com contagem de impacto
- [ ] A mudança **#2** (lacrada e sorteada) implementada nas duas
- [x] `medicao/` — contagens e grafos de dependência
- [ ] `docs/adr-001` — em que contexto cada uma compensa

## Explicitamente fora de escopo

- **Camada HTTP elaborada** — as duas expõem o mesmo REST fino. A comparação é sobre o miolo, não sobre a borda.
- **MVC e MVVM** — estão na mesma unidade da ementa, mas são padrões de apresentação. Entrariam como ruído numa comparação sobre organização de domínio.

## Stack

TypeScript · Node.js · NestJS · Vitest · **Yarn 4**

## Como rodar

```sh
corepack enable
yarn install --immutable

yarn build        # tsc --noEmit sobre as duas arquiteturas
yarn lint:deps    # a Regra da Dependência; violação sai com código 1
yarn test         # a suíte inteira, incluindo a tabela de conformidade
yarn medir        # regenera medicao/results.json
yarn graph        # regenera medicao/grafo/

yarn start:clean  # 01-clean na 3100
yarn start:ddd    # 02-ddd na 3200
```

`yarn medir` precisa das tags (`baseline`, `measure/change-1/*`) resolvendo no clone — num clone raso ele recusa rodar em vez de produzir um número errado em silêncio.

O `docker compose up` entra com a troca de infraestrutura, que ainda não foi feita.
