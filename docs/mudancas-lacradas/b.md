# Candidata B — cobertura de formulário do plano de saúde e justificativa de não-cobertura

> Uma das três candidatas do pool lacrado da Task 1. O `sha256` deste arquivo,
> exatamente como ele está, consta de `docs/mudancas-lacradas.lock`.

## O requisito, em uma frase

Todo paciente passa a ter um **plano de saúde**, cada plano tem um
**formulário** (a lista de princípios ativos que ele cobre), e prescrever um
medicamento fora do formulário do plano do paciente só é aceito se o item
trouxer uma **justificativa de não-substituição** escrita pelo prescritor.

## O requisito, por extenso

`Patient` ganha `healthPlanId`. Nasce o conceito `HealthPlanFormulary`: a
associação entre um plano e o conjunto de `ActiveIngredientId` que ele cobre.
Um item de prescrição ganha o campo opcional `substitutionRefusalReason`.

Regras novas, com os códigos de erro em inglês:

| Id | Regra | Código |
|---|---|---|
| R7 | Item cujo princípio ativo não está no formulário do plano do paciente e que não traz `substitutionRefusalReason` é recusado | `UNCOVERED_WITHOUT_JUSTIFICATION` |
| R8 | `substitutionRefusalReason` presente num item **coberto** pelo formulário é recusado — justificativa sem o que justificar é ruído no prontuário | `UNNECESSARY_SUBSTITUTION_REASON` |
| R9 | `substitutionRefusalReason` com menos de 20 caracteres úteis (depois de aparar espaços) é recusada | `SUBSTITUTION_REASON_TOO_SHORT` |

O formulário **não** pertence ao agregado `Prescription` nem ao `Patient`: é
dado de um terceiro (a operadora), consultado no momento da emissão. É essa a
propriedade que faz esta candidata diferente das outras duas — a regra de
domínio depende de um fato que o agregado não tem como carregar consigo, e
alguém tem de ir buscá-lo.

Decisão deliberada, para que a mudança não vire um exercício de infraestrutura:
o formulário vem de `fixtures/seed.json` como qualquer outro dado do seed, por
trás de uma **porta de leitura** nova. Não há chamada de rede, não há segundo
serviço, não há cache. O que se mede é o custo de **abrir uma porta nova** e
fazê-la chegar até onde a regra mora.

## Dado persistido novo

Dois:

- `patient.health_plan_id` — a filiação do paciente, que não existia.
- `prescription_item.substitution_refusal_reason` — texto livre, nulo na
  maioria dos itens, e **a razão pela qual a prescrição foi aceita** quando
  não é nulo. É dado que o auditor vai querer ler depois, não um campo de
  conveniência.

## Camadas atravessadas

Quatro, nas duas arquiteturas, e é a candidata cujo peso cai mais longe do
centro:

1. **Domínio / entidades** — R7, R8 e R9; `Patient` ganha um atributo; nasce
   a interface da porta de leitura do formulário (que no Clean é uma *port*
   em `usecases/` e no DDD é uma interface de repositório em `domain/` — e
   essa diferença de endereço é exatamente o tipo de coisa que a medição
   registra).
2. **Caso de uso / serviço de aplicação** — a orquestração passa a resolver o
   formulário antes de validar, e precisa decidir o que acontece quando o
   plano do paciente não tem formulário cadastrado (resposta: trata-se como
   formulário vazio, portanto tudo exige justificativa, e isso vai escrito no
   glossário).
3. **Borda REST** — o item do corpo da requisição ganha
   `substitutionRefusalReason`.
4. **Infraestrutura** — implementação em memória da porta nova; na Task 5, a
   implementação Postgres, com a coluna nova no item e a tabela de formulário.

## Por que esta candidata é interessante como medida

É a mudança que **acrescenta uma dependência de saída**. As outras duas se
resolvem com o que o sistema já sabe; esta obriga a atravessar a fronteira de
dentro para fora e voltar, que é precisamente a direção que as duas
arquiteturas dizem controlar. A pergunta que ela responde é: quanto custa
abrir uma porta nova em cada uma, e onde a interface dessa porta acaba
morando.

## Casos a acrescentar à tabela de conformidade

- Item coberto pelo formulário, sem justificativa → **aceito**.
- Item não coberto, com justificativa de 40 caracteres → **aceito**.
- Item não coberto, sem justificativa → `UNCOVERED_WITHOUT_JUSTIFICATION`.
- Item coberto, com justificativa → `UNNECESSARY_SUBSTITUTION_REASON`.
- Item não coberto, justificativa de 19 caracteres →
  `SUBSTITUTION_REASON_TOO_SHORT`.
- Fronteira: item não coberto, justificativa de **exatamente** 20 caracteres
  → **aceito**.
- Fronteira: justificativa de 20 caracteres mais espaços nas pontas → **aceito**
  (o aparo acontece antes da contagem).
- Paciente cujo plano não tem formulário no seed, item sem justificativa →
  `UNCOVERED_WITHOUT_JUSTIFICATION`.
