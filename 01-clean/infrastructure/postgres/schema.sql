-- O esquema do `01-clean`, versionado e aplicado por script idempotente na
-- subida (`apply-schema.ts`). Sem framework de migração: não é o assunto desta
-- medição, e um só acrescentaria uma dependência cujo custo cairia igual nos
-- dois lados sem dizer nada sobre arquitetura nenhuma.
--
-- ESQUEMA PRÓPRIO POR ARQUITETURA — `clean` aqui, `ddd` do outro lado — e não
-- um par de tabelas compartilhado. As duas arquiteturas não compartilham uma
-- linha de código, e compartilhar o esquema seria compartilhar a decisão de
-- modelagem de persistência, que é precisamente uma das coisas que esta task
-- mede. O efeito colateral útil é que os dois serviços sobem contra o MESMO
-- banco do compose sem colidir.
--
-- `issued_on` É `date` E SAI COMO TEXTO. A leitura usa
-- `to_char(issued_on, 'YYYY-MM-DD')` de propósito: o driver `pg` converte uma
-- coluna `date` para um `Date` de JavaScript no fuso do processo, e um
-- contêiner em UTC e um Windows em GMT-3 devolveriam dias diferentes para a
-- mesma linha. Este repositório não tem relógio em lugar nenhum e não vai
-- ganhar um pela porta da persistência.
CREATE SCHEMA IF NOT EXISTS clean;

-- A identidade é uma SEQUÊNCIA do banco, e isso é a `IdentifierGenerator`
-- cumprindo o que a própria porta prometeu: "um dia a do Postgres pode ser uma
-- `sequence` do banco". Com o repositório em memória a sequência reiniciava a
-- cada processo; com persistência de verdade, reiniciar significaria violar a
-- chave primária na segunda subida.
CREATE SEQUENCE IF NOT EXISTS clean.prescription_identity;

CREATE TABLE IF NOT EXISTS clean.prescriptions (
  id            text PRIMARY KEY,
  patient_id    text NOT NULL,
  prescriber_id text NOT NULL,
  issued_on     date NOT NULL,
  -- O dado persistido novo da mudança #1: quem autorizou como segundo
  -- prescritor e em que dia. `NULL` quando ninguém autorizou, que é a imensa
  -- maioria das prescrições.
  authorized_by text NULL,
  authorized_on date NULL
);

-- A MUDANÇA #1 ACRESCENTOU DUAS COLUNAS, e é aqui que o corte "sem framework
-- de migração" começa a cobrar. Para um banco novo, as colunas estão na
-- definição acima. Para um banco que já existe — um volume do compose criado
-- antes deste commit —, o `CREATE TABLE IF NOT EXISTS` não faz nada, e as
-- colunas precisam de um `ALTER` próprio. `ADD COLUMN IF NOT EXISTS` é
-- idempotente, então as duas linhas abaixo são seguras nos dois casos.
--
-- O que elas NÃO resolvem: renomear coluna, mudar tipo, ou preencher dado
-- antigo. Um esquema que evolua de verdade precisa de migração de verdade, e
-- isso continua fora do escopo desta medição — dito aqui, onde a limitação
-- aparece, em vez de descoberto depois.
ALTER TABLE clean.prescriptions ADD COLUMN IF NOT EXISTS authorized_by text NULL;
ALTER TABLE clean.prescriptions ADD COLUMN IF NOT EXISTS authorized_on date NULL;

-- O item não tem identidade própria: ele é identificado pela prescrição mais a
-- posição, e some junto com ela. É o que `PrescriptionItem` já dizia no código
-- do `01-clean`, dito agora em chave primária.
CREATE TABLE IF NOT EXISTS clean.prescription_items (
  prescription_id   text    NOT NULL REFERENCES clean.prescriptions (id) ON DELETE CASCADE,
  position          integer NOT NULL,
  medication_id     text    NOT NULL,
  amount            numeric NOT NULL,
  unit              text    NOT NULL,
  frequency_per_day integer NOT NULL,
  duration_days     integer NOT NULL,
  -- O dado persistido novo da MUDANÇA #2: a justificativa de não-substituição,
  -- `NULL` na imensa maioria dos itens. Ela é a RAZÃO PELA QUAL a prescrição
  -- foi aceita quando o item está fora do formulário do plano, e é o que um
  -- auditor vai querer ler depois — não um campo de conveniência.
  substitution_refusal_reason text NULL,
  PRIMARY KEY (prescription_id, position)
);

-- A MUDANÇA #2 ACRESCENTOU UMA COLUNA, pelo mesmo motivo e com a mesma
-- limitação das duas da mudança #1: `CREATE TABLE IF NOT EXISTS` não toca uma
-- tabela que já existe, e um volume do compose criado antes deste commit
-- precisa do `ALTER`. Ele é idempotente.
--
-- ESTA LINHA É TRABALHO QUE O MERGE EXIGIU e que nenhum dos dois diffs medidos
-- contém: a mudança #2 foi implementada a partir da tag `baseline`, onde a
-- persistência ainda era em memória, e a troca de infraestrutura foi medida a
-- partir da mesma tag, onde a justificativa ainda não existia. As duas só se
-- encontram aqui. O mesmo aconteceu com a autorização de segundo prescritor,
-- e `medicao/README.md` declara os dois casos.
ALTER TABLE clean.prescription_items
  ADD COLUMN IF NOT EXISTS substitution_refusal_reason text NULL;
