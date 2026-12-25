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
  issued_on     date NOT NULL
);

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
  PRIMARY KEY (prescription_id, position)
);
