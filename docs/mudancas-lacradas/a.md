# Candidata A — esquema de desmame (`taper schedule`) no item da prescrição

> Uma das três candidatas do pool lacrado da Task 1. O `sha256` deste arquivo,
> exatamente como ele está, consta de `docs/mudancas-lacradas.lock`.

## O requisito, em uma frase

Um item de prescrição passa a poder descrever a posologia como uma **sequência
ordenada de fases de desmame** em vez de uma dose única fixa, e medicamento
controlado com esquema de desmame só é aceito se a dose diária **nunca subir**
de uma fase para a seguinte.

## O requisito, por extenso

Hoje `Dosage` é um objeto de valor único por item: `amount`, `unit`,
`frequencyPerDay`, `durationDays`. O requisito acrescenta uma alternativa: o
item pode trazer, no lugar da posologia única, uma lista de **fases**
(`TaperPhase`), cada uma com `amount`, `unit`, `frequencyPerDay` e
`durationDays` próprios, na ordem em que o paciente deve segui-las.

Regras novas, com os códigos de erro em inglês:

| Id | Regra | Código |
|---|---|---|
| R7 | A soma dos `durationDays` das fases tem de ser igual ao `durationDays` declarado no item | `TAPER_SCHEDULE_DURATION_MISMATCH` |
| R8 | Nenhuma fase pode ter unidade (`unit`) diferente das demais fases do mesmo item | `TAPER_UNIT_INCONSISTENT` |
| R9 | Para medicamento **controlado**, a dose diária (`amount × frequencyPerDay`) de uma fase não pode ser maior que a da fase anterior | `TAPER_NOT_DECREASING` |

Regras existentes que passam a ser avaliadas **por fase**, e não mais uma vez
por item:

- **R3** (`MAX_DURATION_EXCEEDED`) continua sobre o `durationDays` total do
  item — o esquema de desmame não é uma forma de furar a duração máxima.
- **R5** (`DAILY_DOSE_EXCEEDED`) passa a valer para **cada** fase: basta uma
  fase acima do `maxDailyDose` para o item inteiro ser recusado.

O que **não** muda: um item sem esquema de desmame continua válido e continua
sendo avaliado exatamente como hoje. As duas formas convivem; a antiga é o
caso comum.

## Dado persistido novo

As fases. Um item deixa de ser uma linha com quatro colunas de posologia e
passa a poder ter uma coleção ordenada associada — na implementação Postgres
da Task 5, uma tabela `prescription_item_taper_phase` com
`(prescription_id, item_index, phase_index, amount, unit, frequency_per_day,
duration_days)` e chave primária composta que preserva a ordem. `phase_index`
é dado persistido novo no sentido mais forte: sem ele a reconstituição do
agregado perde a semântica do requisito, porque "desmame" é uma afirmação
sobre a **ordem**.

## Camadas atravessadas

Quatro, nas duas arquiteturas:

1. **Domínio / entidades** — `Dosage` ganha uma forma alternativa; nasce
   `TaperPhase`; R7/R8/R9 são regras de invariante do item, e R9 depende de
   saber se o medicamento é controlado, informação que já atravessa a
   fronteira hoje por causa de R4.
2. **Caso de uso / serviço de aplicação** — o comando de emissão passa a
   aceitar a forma alternativa e precisa decidir o que fazer quando as duas
   vêm preenchidas (resposta: é erro de comando, não de domínio).
3. **Borda REST** — o corpo da requisição ganha o campo opcional `taper`.
4. **Infraestrutura** — o repositório passa a gravar e reconstituir uma
   coleção ordenada dentro do item, que já era uma coleção dentro da
   prescrição. É um nível a mais de aninhamento na hidratação.

## Por que esta candidata é interessante como medida

Ela é a mudança de **forma de um objeto de valor que já existe e que todo o
resto já depende**. Não acrescenta um colaborador novo nem uma operação nova:
reescreve por dentro algo que está no centro do grafo. Se há uma diferença
entre as duas arquiteturas no custo de mexer no miolo mais profundo, é aqui
que ela aparece.

## Casos a acrescentar à tabela de conformidade

- Item com três fases decrescentes, medicamento controlado, somando exatamente
  o `durationDays` do item → **aceito**.
- Item com fases somando um dia a menos que o `durationDays` do item →
  `TAPER_SCHEDULE_DURATION_MISMATCH`.
- Item com duas fases em unidades diferentes → `TAPER_UNIT_INCONSISTENT`.
- Medicamento controlado com segunda fase de dose diária maior que a primeira
  → `TAPER_NOT_DECREASING`.
- Medicamento **não** controlado com fase crescente → **aceito** (R9 só vale
  para controlado).
- Fronteira: duas fases com **a mesma** dose diária, medicamento controlado →
  **aceito** (a regra proíbe subir, não proíbe manter).
- Fronteira: uma fase exatamente no `maxDailyDose` e as demais abaixo →
  **aceito**; a mesma prescrição com essa fase um passo acima →
  `DAILY_DOSE_EXCEEDED`.
