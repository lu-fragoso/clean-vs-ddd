# Linguagem ubíqua — prescrição médica

O vocabulário do domínio, em português e em inglês, com os nomes exatos que
aparecem no código das duas implementações.

**Por que existe um glossário bilíngue.** A §2.6 do spec manda identificadores,
nomes de classe, valores de domínio e códigos de erro em **inglês**, e
documentação em **português**. Um domínio clínico discutido em português e
escrito em inglês precisa do par registrado em algum lugar, ou a "linguagem
ubíqua" vira duas linguagens — que é exatamente o problema que o DDD nomeia.

**Por que ele vale para as duas pastas.** O `01-clean` e o `02-ddd` não
compartilham uma linha de código. O que eles compartilham é dado
(`fixtures/seed.json`, `fixtures/conformance.json`) e vocabulário — este
arquivo. Se os dois lados chamarem a mesma coisa por nomes diferentes, a
comparação de custo de mudança passa a medir também a tradução.

---

## Conceitos

| Português | Inglês (no código) | O que é |
|---|---|---|
| Prescrição | `Prescription` | A receita emitida. Raiz do agregado no `02-ddd`. |
| Item da prescrição | `PrescriptionItem` | Um medicamento prescrito, com sua posologia. Vive **dentro** da prescrição; não existe sozinho. |
| Paciente | `Patient` | Quem recebe a prescrição. Carrega `allergies`. |
| Profissional / Prescritor | `Practitioner` / `prescriber` | Ver a nota sobre este par logo abaixo. |
| Medicamento | `Medication` | `activeIngredient`, `controlled`, `maxDailyDose`, `maxDurationDays`. |
| Princípio ativo | `ActiveIngredient` | A substância. É por princípio ativo que alergia e interação são avaliadas, nunca por marca. |
| Medicamento controlado | `controlled: boolean` em `Medication` | Exige prescritor com licença para controlados (R4). |
| Interação medicamentosa | `DrugInteraction` | Par de princípios ativos mais a severidade. |
| Severidade | `severity` | `'mild' \| 'moderate' \| 'severe'`. Só `severe` recusa (R2). |
| Posologia | `Dosage` | Objeto de valor: `amount` + `unit` + `frequencyPerDay` + `durationDays`. |
| Dose | `amount` | A quantidade de uma tomada. |
| Frequência diária | `frequencyPerDay` | Quantas tomadas por dia. |
| Duração | `durationDays` | Por quantos dias. |
| Dose diária máxima | `maxDailyDose` | Teto de `amount × frequencyPerDay` (R5). |
| Duração máxima | `maxDurationDays` | Teto de `durationDays` (R3). |
| CRM | `Crm` | Objeto de valor: registro profissional. Formato `CRM/<UF> <números>`. |
| Licença para controlados | `controlledLicense` | Atributo do `Practitioner` exigido por R4. |
| Renovação | `renewal` | Reemissão de uma prescrição dentro da janela de validade (R6). |
| Janela de validade | `validityWindowDays` | Por quantos dias a prescrição pode ser renovada. |
| Autorização de segundo prescritor | `SecondPrescriberAuthorization` | Quem autorizou (`authorizedBy`) e quando (`authorizedOn`). Exigida por R7. **Entrou com a mudança #1.** |
| Limiar do segundo prescritor | `secondPrescriberAuthorizationAboveDays` | Acima de quantos dias um medicamento controlado exige segundo prescritor (R7). Dado do seed, hoje 30. |
| Dispensação | `Dispensation` | **Está no glossário e fora do código.** Ver abaixo. |
| Plano de saúde | `HealthPlan` / `healthPlanId` | A operadora a que o paciente é filiado. O paciente guarda a **referência**, nunca o plano inteiro. |
| Formulário do plano | `HealthPlanFormulary` | A lista de princípios ativos que um plano **cobre**. Dado de terceiro, consultado na emissão (R8, R9). |
| Cobertura | `covers(ingredient)` | A pergunta que o formulário responde. É por princípio ativo, como alergia e interação — nunca por marca. |
| Justificativa de não-substituição | `SubstitutionRefusalReason` | Objeto de valor: o texto que o prescritor escreve ao prescrever **fora** do formulário (R8, R9, R10). |

### O par `Prescritor` / `prescriber` / `Practitioner`

A §6.1 do spec lista "Prescritor" como linguagem ubíqua; a §2.6 manda
`Practitioner`, seguindo o FHIR. As duas se resolvem sem conflito assim:

- **`Practitioner`** é a **pessoa** — a entidade que tem nome, `Crm` e
  `controlledLicense`. É o nome do tipo.
- **`prescriber`** é o **papel** que ela exerce numa prescrição específica. É o
  nome do campo: `prescribedBy: PractitionerId`.

Um `Practitioner` só é "prescritor" em relação a uma prescrição. A distinção não
é preciosismo de nomenclatura: a mudança #1 (`docs/mudanca-planejada.md`)
introduz um **segundo prescritor** que autoriza sem prescrever, e sem separar a
pessoa do papel esse conceito não tem onde morar.

### `Dispensation` fica no glossário e fora do código

A §6.1 lista "Dispensação" na linguagem ubíqua, e ela é vocabulário real do
domínio — por isso está na tabela. Mas implementá-la acrescenta um **segundo
agregado** (quem dispensou, quando, quanto, saldo restante) sem acrescentar
sinal nenhum à comparação entre Arquitetura Limpa e DDD: as duas abordagens
fariam a mesma coisa duas vezes.

Ela vai para o `hospital-integration`, onde a SAGA precisa dela de verdade.
Está **declarado**, e não omitido, porque um leitor que conhece a §6.1 vai
procurá-la.

---

## As regras

Os dez códigos de erro, em inglês, exatamente como aparecem em
`fixtures/conformance.json` e nas duas implementações. **R1 a R6 são do
baseline; R7 entrou com a mudança #1** (`docs/mudanca-planejada.md`) e **R8 a
R10 entraram com a mudança #2** (`docs/mudancas-lacradas/b.md`, a sorteada), e
esse registro importa: o leitor tem direito de saber quais regras as duas
arquiteturas já conheciam quando foram escritas.

O texto lacrado numera as três regras dele como R7, R8 e R9, porque foi escrito
antes de existir uma linha de implementação, quando R7 ainda estava livre. Elas
entraram no código deslocadas de um para não colidir com a mudança #1. **Os
códigos são os do texto lacrado, letra por letra** — e são os códigos, não os
números, que a tabela de conformidade compara entre as duas arquiteturas.

R1 a R6 são o baseline. **R7 é a mudança #1** (a aberta, da §6.2 do spec) e
**R8 a R10 são a mudança #2** (a lacrada e sorteada, cujo texto está em
`docs/mudancas-lacradas/b.md`). O texto lacrado numera as três regras dele como
R7, R8 e R9, porque foi escrito antes de existir uma linha de implementação,
quando R7 ainda estava livre; elas entraram no código deslocadas de um para não
colidir com a mudança #1. **Os códigos são os do texto lacrado, letra por
letra** — e são os códigos, não os números, que a tabela de conformidade compara
entre as duas arquiteturas.

| Id | Regra | Código |
|---|---|---|
| R1 | Não prescrever medicamento cujo princípio ativo está nas alergias do paciente | `ALLERGY_CONFLICT` |
| R2 | Dois itens da **mesma** prescrição com interação severa entre princípios ativos | `DRUG_INTERACTION` |
| R3 | `durationDays` do item acima do `maxDurationDays` do medicamento | `MAX_DURATION_EXCEEDED` |
| R4 | Medicamento controlado exige prescritor com licença para controlados | `CONTROLLED_LICENSE_REQUIRED` |
| R5 | `amount × frequencyPerDay` acima do `maxDailyDose` do medicamento | `DAILY_DOSE_EXCEEDED` |
| R6 | Renovação só dentro da janela de validade e só se nenhum item for controlado | `RENEWAL_WINDOW_EXPIRED` |
| R7 | Medicamento controlado com `durationDays` acima do limiar exige autorização de um **segundo** prescritor | `SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED` |
| R8 | Item fora do formulário do plano do paciente e sem justificativa de não-substituição | `UNCOVERED_WITHOUT_JUSTIFICATION` |
| R9 | Justificativa de não-substituição num item que o formulário **cobre** | `UNNECESSARY_SUBSTITUTION_REASON` |
| R10 | Justificativa com menos de 20 caracteres úteis, depois de aparados os espaços | `SUBSTITUTION_REASON_TOO_SHORT` |

**Fronteiras, ditas por extenso porque "acima" e "até" são onde se erra:**

- R3 recusa quando `durationDays > maxDurationDays`. Exatamente no limite,
  **aceita**.
- R5 recusa quando `amount × frequencyPerDay > maxDailyDose`. Exatamente no
  limite, **aceita**.
- R6 recusa quando a data de renovação é **posterior** a
  `issuedOn + validityWindowDays`. No último dia da janela, **aceita**.
- R7 recusa quando `durationDays > secondPrescriberAuthorizationAboveDays` **e**
  o medicamento é controlado. Exatamente no limiar — 30 dias —, **aceita**;
  31 dias exige. "Ultrapassa 30" é `> 30`, nunca `>= 30`.
- R10 recusa quando o texto aparado tem **menos de 20** caracteres. Com
  exatamente 20, **aceita** — e o aparo acontece **antes** da contagem, de modo
  que 20 caracteres com espaços nas pontas também são aceitos.

**R7, por extenso, porque ela tem três cláusulas e não uma:**

1. **Só medicamento controlado.** Metformina por 180 dias não exige segundo
   prescritor, por mais longa que seja a duração.
2. **Só acima do limiar.** Clonazepam por 30 dias exatos não exige.
3. **Quem autoriza não pode ser quem prescreve.** Uma autorização dada pelo
   próprio prescritor existe e não vale: o código devolvido é o mesmo de não
   haver autorização nenhuma, com `detail` diferente. Um oitavo código para
   esse caso seria uma recusa que `docs/mudanca-planejada.md` não pede.

**O que R7 NÃO exige, dito porque a ausência parece descuido e não é:** o
segundo prescritor **não** precisa ter licença para controlados. O texto da
mudança pede "o `practitionerId` de quem autoriza e a data da autorização", e
nada além disso. Acrescentar a licença seria inventar requisito depois de o
envelope ter sido aberto — exatamente a classe de erro que este repositório
existe para medir. A `authorizedOn` também é **guardada e não comparada com
nada**, pelo mesmo motivo: nenhuma janela de validade foi pedida para ela.

**`med-clonazepam-2` existe por causa de R7.** É o primeiro medicamento
controlado do seed cuja `maxDurationDays` passa de 30. Sem ele, nenhum caso
capaz de exercitar R7 poderia existir: a morfina tem `maxDurationDays: 30`, e
qualquer duração acima disso violaria R3 antes de R7 — e a tabela de
conformidade exige que cada recusa dispare exatamente uma regra.

**Plano sem formulário cadastrado é formulário vazio.** Um paciente cujo plano
não tem linha em `healthPlanFormularies` é tratado como se o plano não cobrisse
**nada**: todo item da receita dele exige justificativa. A decisão é de domínio
e tem nome no código — `HealthPlanFormulary.empty(...)` nos dois lados —, em vez
de ser um valor padrão escondido num `??`. O seed traz um plano assim
(`plan-basico`) e um paciente nele, para que essa metade da regra seja
exercitada pela tabela de conformidade e não só descrita aqui.

**Ausente não é vazio.** Um item sem o campo de justificativa não tem
justificativa, e cai em R8 se estiver fora do formulário. Um item com o campo
presente e em branco (`""` ou só espaços) é uma **tentativa** de justificar que
não serve, e cai em R10. Os dois têm código próprio de propósito: quem recebeu a
recusa precisa saber se esqueceu de escrever ou se o que escreveu foi recusado.

**Datas são parâmetro, nunca relógio.** `issuedOn` e `renewedOn` entram no
comando como string `YYYY-MM-DD`. Nenhuma das duas implementações chama
`new Date()` sem argumento em caminho de domínio: dois executores da mesma
tabela de conformidade têm de produzir o mesmo resultado em qualquer dia.

### R2 é a regra da medição de isolamento

Nos dois lados, o teste de isolamento do domínio exercita **R2**, e isso é uma
escolha, não um acaso. R2 é a única das seis que é sobre o **conjunto** de itens
e não sobre um item isolado — é a invariante que justifica a fronteira do
agregado, e é onde as duas abordagens mais divergem sobre onde a regra mora.

Um guarda no medidor assere que os specs de isolamento dos dois lados produzem
`DRUG_INTERACTION`. Medir isolamento com cada lado exercitando uma regra
diferente compararia duas coisas distintas e chamaria o resultado de
comparação.

---

## As camadas, e o nome que cada repositório dá a elas

| `01-clean` | `02-ddd` | Camada em Evans | O que mora ali |
|---|---|---|---|
| `entities/` | `domain/` | Domínio (*Domain*) | As seis regras, as entidades, os objetos de valor, as interfaces de repositório |
| `usecases/` | `application/` | Aplicação (*Application*) | Orquestração, transação, as *ports* de saída |
| `adapters/` | `service/` | Apresentação / Infraestrutura | A borda REST fina, o presenter |
| `infrastructure/` | `infrastructure/` | Infraestrutura | Nest, repositórios concretos, bootstrap |

**Por que `service/` e não `presentation/` no `02-ddd`:** é o nome que o
material do Módulo 2 · Unidade 2 dá à camada de entrada, e este repositório
segue a ementa. Quem conhece o canon de Evans estranha, e é para esse leitor que
esta tabela existe.

**A tabela alinha posição, não direção — e as direções são diferentes.** Isto
precisa estar dito, porque os dois grafos em `medicao/grafo/` mostram setas que
não são espelho uma da outra, e um leitor que supusesse simetria concluiria que
um dos dois lados está furado:

| `01-clean` | `02-ddd` |
|---|---|
| `entities ← usecases ← adapters ← infrastructure ← main.ts` | `domain ← application ← infrastructure ← service ← main.ts` |

No Clean os anéis são **concêntricos** e `infrastructure/` é o anel de fora: é
ele que conhece todos os outros. Na arquitetura em camadas de Evans, que é a
que o `02-ddd` segue, a infraestrutura é a camada de **apoio** — as camadas de
cima a usam e ela não conhece nenhuma delas —, e quem está na ponta é a camada
de entrada, `service/`. É por isso que a regra executável do DDD se chama
`ddd-service-is-the-edge` e proíbe `infrastructure/ → service/`, e não o
contrário, e é também por isso que o módulo do NestJS do `02-ddd` mora em
`service/`: ele precisa conhecer o controller, os serviços de aplicação e os
repositórios concretos ao mesmo tempo, e `service/` é a única camada autorizada
a conhecer os três.

As duas direções satisfazem a mesma exigência — **o domínio não conhece
ninguém** —, que é a única coisa que as duas abordagens realmente compartilham
e a única que a comparação pode tratar como equivalente.

**O que a tabela NÃO autoriza.** Contagem de camadas entre as duas arquiteturas
é comparável **como contagem** e não **como semântica**. A camada `entities` do
Clean e a camada `domain` do DDD ocupam a mesma linha aqui porque estão à mesma
distância da borda, não porque sejam o mesmo objeto. `medicao/results.json`
registra `layersTouched` para os dois lados e o ADR cita os dois números — e
nenhum texto deste repositório pode escrever "as duas tocaram 4 camadas, logo
custaram o mesmo".
