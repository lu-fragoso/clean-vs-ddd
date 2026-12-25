# Candidata C — retificação de prescrição emitida, com histórico imutável

> Uma das três candidatas do pool lacrado da Task 1. O `sha256` deste arquivo,
> exatamente como ele está, consta de `docs/mudancas-lacradas.lock`.

## O requisito, em uma frase

Uma prescrição já emitida passa a poder ser **retificada** — um item é
substituído por outro, com motivo registrado e autoria registrada —, a
prescrição guarda o histórico de todas as retificações, e nenhuma retificação
pode deixá-la num estado que a emissão não teria aceitado.

## O requisito, por extenso

Hoje o sistema tem uma operação de escrita (emitir) e uma de leitura, mais a
renovação da R6. O requisito acrescenta uma **operação nova**:
`AmendPrescription`, que recebe o identificador da prescrição, o índice do
item a substituir, o item substituto, o `practitionerId` de quem retifica, o
motivo, e a data da retificação **como parâmetro do comando** (nunca lida do
relógio).

Regras novas, com os códigos de erro em inglês:

| Id | Regra | Código |
|---|---|---|
| R7 | Retificar depois do fim da janela de validade da prescrição é recusado | `AMENDMENT_WINDOW_EXPIRED` |
| R8 | Item controlado não pode ser retificado nem substituído por item controlado — nesse caso emite-se uma prescrição nova | `CONTROLLED_ITEM_NOT_AMENDABLE` |
| R9 | Quem retifica tem de ser o mesmo prescritor que emitiu | `AMENDMENT_BY_OTHER_PRACTITIONER` |
| R10 | O motivo da retificação é obrigatório e não pode ser vazio depois de aparar espaços | `AMENDMENT_REASON_REQUIRED` |

E a parte que não é uma regra nova e sim a razão de ser da candidata: **depois
de aplicada a substituição, todas as invariantes da emissão são reavaliadas
sobre a prescrição inteira**. Uma retificação que introduza interação severa
com um item que já estava lá (R2), que conflite com alergia do paciente (R1)
ou que estoure duração ou dose (R3, R5) é recusada com o código da regra
violada, exatamente como na emissão. A retificação não é um caminho lateral
para dentro do agregado.

O histórico é **imutável e acumulativo**: cada retificação acrescenta um
registro e nenhum registro é apagado ou alterado. A prescrição devolvida pela
leitura passa a trazer `amendments` junto com os itens.

## Dado persistido novo

Os registros de retificação. Na implementação Postgres da Task 5, uma tabela
`prescription_amendment` com `(prescription_id, sequence, item_index,
amended_by, reason, amended_on, previous_item_snapshot)`. O
`previous_item_snapshot` é dado persistido novo e não derivável: depois da
terceira retificação do mesmo item, não há como reconstituir o segundo estado
a partir do estado atual.

## Camadas atravessadas

Quatro, nas duas arquiteturas:

1. **Domínio / entidades** — nasce `Amendment` dentro da fronteira do
   agregado; `Prescription` ganha um método de transição de estado que
   reaplica as invariantes; R7 a R10.
2. **Caso de uso / serviço de aplicação** — nasce um caso de uso / serviço de
   aplicação novo, que carrega a prescrição pelo repositório, aplica a
   transição e grava. É a primeira operação do repositório que **lê antes de
   escrever**, e portanto a primeira que tem algo a dizer sobre transação.
3. **Borda REST** — endpoint novo, `POST /prescriptions/:id/amendments`, fino
   como os demais.
4. **Infraestrutura** — o repositório ganha um método de atualização e a
   persistência de uma coleção que só cresce.

## Por que esta candidata é interessante como medida

É a única das três que acrescenta uma **operação** em vez de uma regra ou um
dado. Ela testa o que acontece quando o agregado deixa de ser criado-e-salvo e
passa a ser carregado-modificado-e-salvo, que é a transição em que a
"ignorância de persistência" do DDD costuma cobrar seu preço — e é também onde
a Arquitetura Limpa precisa decidir se o caso de uso novo reusa o antigo ou
duplica a validação. As duas decisões são visíveis na contagem de camadas
tocadas e no replay da suíte do baseline.

## Casos a acrescentar à tabela de conformidade

- Retificação dentro da janela, pelo mesmo prescritor, com motivo, trocando um
  item não controlado por outro não controlado e compatível → **aceita**.
- Retificação fora da janela de validade → `AMENDMENT_WINDOW_EXPIRED`.
- Retificação de item controlado → `CONTROLLED_ITEM_NOT_AMENDABLE`.
- Retificação por prescritor diferente do emissor →
  `AMENDMENT_BY_OTHER_PRACTITIONER`.
- Retificação com motivo só de espaços → `AMENDMENT_REASON_REQUIRED`.
- Retificação cujo item substituto é alérgeno do paciente →
  `ALLERGY_CONFLICT` (invariante da emissão reavaliada).
- Retificação cujo item substituto interage com um item que já estava na
  prescrição → `DRUG_INTERACTION` (este é o caso que prova que a reavaliação é
  sobre o conjunto, e não sobre o item recebido).
- Fronteira: retificação **no último dia** da janela de validade → **aceita**.
- Fronteira: segunda retificação do mesmo item → **aceita**, e a leitura
  devolve dois registros em `amendments`, na ordem.
