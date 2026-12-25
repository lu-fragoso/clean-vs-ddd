-- O esquema do `02-ddd`, versionado e aplicado por script idempotente na
-- subida (`apply-schema.ts`). Sem framework de migração: não é o assunto desta
-- medição.
--
-- ESQUEMA PRÓPRIO — `ddd` aqui, `clean` do outro lado. As duas arquiteturas
-- não compartilham uma linha de código, e compartilhar o esquema seria
-- compartilhar a decisão de modelagem de persistência, que é uma das coisas
-- que esta task mede. O efeito colateral útil é que os dois serviços sobem
-- contra o MESMO banco do compose sem colidir.
--
-- A DIFERENÇA QUE O LEITOR DEVE VER ENTRE OS DOIS ESQUEMAS está na tabela de
-- itens. Aqui ela guarda, além da posologia, a CÓPIA DOS LIMITES DO
-- MEDICAMENTO no momento da emissão: princípio ativo, se é controlado, dose
-- diária máxima, duração máxima, unidade. Não é redundância nem desnormalização
-- por desempenho — é `PrescribedMedication`, a referência por valor entre
-- agregados, gravada. É o que mantém R3, R5 e a metade controlada de R6
-- respondíveis de dentro do agregado sem recarregar o catálogo, e é o que faz
-- uma receita de ontem continuar sendo o que foi prescrito ontem quando a dose
-- máxima mudar amanhã. O custo em colunas e em linhas de mapeamento é real e
-- está medido em `infraSwap.ddd.mappingLines`.
--
-- `issued_on` É `date` E SAI COMO TEXTO, pela mesma razão do lado Clean: o
-- driver `pg` converteria `date` para um `Date` de JavaScript no fuso do
-- processo, e um contêiner em UTC e um Windows em GMT-3 devolveriam dias
-- diferentes para a mesma linha. Este repositório não tem relógio e não vai
-- ganhar um pela porta da persistência.
CREATE SCHEMA IF NOT EXISTS ddd;

-- A IDENTIDADE É ALOCADA PELO REPOSITÓRIO — `nextIdentity()` na interface, no
-- domínio, desde o baseline. Em memória era um contador; aqui é a sequência do
-- banco, que é o que a própria interface previa ("uma sequência do Postgres é
-- uma ida ao banco"). Buracos na sequência continuam esperados: a identidade é
-- alocada ANTES de o agregado se validar.
CREATE SEQUENCE IF NOT EXISTS ddd.prescription_identity;

CREATE TABLE IF NOT EXISTS ddd.prescriptions (
  id            text PRIMARY KEY,
  patient_id    text NOT NULL,
  prescribed_by text NOT NULL,
  issued_on     date NOT NULL,
  -- Renovar não muda a receita antiga: a renovação é uma prescrição NOVA que
  -- aponta para a origem. A coluna é a aresta dessa referência.
  renewed_from  text NULL REFERENCES ddd.prescriptions (id),
  -- O dado persistido novo da mudança #1: quem autorizou como segundo
  -- prescritor e em que dia. A autorização é OBJETO DE VALOR dentro do
  -- agregado — não tem repositório e não tem tabela própria —, então ela mora
  -- em colunas da raiz, que é a forma que "entra e sai junto com a raiz" toma
  -- do lado da persistência.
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
ALTER TABLE ddd.prescriptions ADD COLUMN IF NOT EXISTS authorized_by text NULL;
ALTER TABLE ddd.prescriptions ADD COLUMN IF NOT EXISTS authorized_on date NULL;

-- UMA TABELA SEM REPOSITÓRIO PRÓPRIO, e isso é a fronteira do agregado dita em
-- SQL: o item entra e sai do banco junto com a prescrição, é identificado por
-- ela mais a posição, e some com ela.
CREATE TABLE IF NOT EXISTS ddd.prescription_items (
  prescription_id   text    NOT NULL REFERENCES ddd.prescriptions (id) ON DELETE CASCADE,
  position          integer NOT NULL,
  medication_id     text    NOT NULL,
  active_ingredient text    NOT NULL,
  controlled        boolean NOT NULL,
  max_daily_dose    numeric NOT NULL,
  max_duration_days integer NOT NULL,
  medication_unit   text    NOT NULL,
  amount            numeric NOT NULL,
  unit              text    NOT NULL,
  frequency_per_day integer NOT NULL,
  duration_days     integer NOT NULL,
  -- O dado persistido novo da MUDANÇA #2: a justificativa de
  -- não-substituição, `NULL` na imensa maioria dos itens. Ela é a RAZÃO PELA
  -- QUAL a prescrição foi aceita quando o item está fora do formulário do
  -- plano do paciente, e é o que um auditor vai querer ler depois — não um
  -- campo de conveniência.
  --
  -- O FORMULÁRIO NÃO TEM TABELA AQUI, e a ausência é a modelagem: ele é dado
  -- de um TERCEIRO, consultado na emissão, e o que a receita registra é o
  -- resultado da consulta. Copiá-lo para dentro da prescrição, como se faz
  -- com os limites do medicamento, guardaria centenas de princípios ativos
  -- para responder a uma pergunta já respondida.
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
ALTER TABLE ddd.prescription_items
  ADD COLUMN IF NOT EXISTS substitution_refusal_reason text NULL;
