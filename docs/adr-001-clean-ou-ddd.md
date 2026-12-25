# ADR-001 — Arquitetura Limpa ou DDD, neste domínio

- **Status:** aceito
- **Data:** 2026-12-25
- **Contexto do registro:** este ADR é o produto do repositório. Ele foi escrito
  **depois** dos números e **a partir** deles, contra um limiar que estava
  commitado antes de existir número nenhum.

> **Aviso de forma, e ele vem antes de tudo.** Este documento **não coroa um
> vencedor** — é restrição da §6.6 do spec e está cumprida. Mas essa restrição é
> sobre a **forma** do ADR e nunca sobre o **conteúdo** do número: nenhum valor
> abaixo foi suavizado, arredondado ou omitido para caber na forma. Todo número
> citado aqui tem campo em [`medicao/results.json`](../medicao/results.json), e
> `medicao/prose-guard.spec.ts` falha o build se esta página divergir dele.

---

## Contexto

Arquitetura Limpa e DDD são tratados como sinônimos com frequência suficiente
para que a confusão seja o problema. Eles respondem perguntas diferentes: a
primeira organiza **código** em anéis cuja dependência aponta para dentro; o
segundo organiza **conhecimento de domínio** em agregados, objetos de valor e
linguagem ubíqua. A pergunta prática que resta — e que este repositório existe
para responder com número em vez de adjetivo — é **qual delas absorve melhor uma
mudança**, num domínio escolhido de propósito para favorecer DDD: prescrição
médica, com regras densas, vocabulário próprio e uma invariante de conjunto.

"Absorve melhor" não tem unidade nativa. Transformá-la em contagem exigiu três
compromissos, e os três são anteriores aos números:

1. **Um controle metodológico.** As duas implementações não compartilham uma
   linha de código; compartilham **dado** — `fixtures/seed.json` e
   `fixtures/conformance.json`. As duas passam nos
   `26` <!-- medicao:conformanceCases --> casos da mesma tabela, ou a comparação
   de custo não significa nada porque não se sabe se elas fazem a mesma coisa.
2. **Um limiar pré-registrado**, escrito em `docs/mudancas-lacradas.lock`, o
   primeiro commit deste repositório depois do `README.md`.
3. **Duas mudanças**, uma contaminada por desenho e uma lacrada, porque o
   mecanismo clássico de "commitar a mudança antes de implementar" fecha uma
   ameaça e é cego contra outra.

## As duas opções

| | `01-clean/` | `02-ddd/` |
|---|---|---|
| Organização | Anéis concêntricos: `entities` → `usecases` → `adapters` → `infrastructure` | Camadas de Evans: `domain` → `application` → `service`, com `infrastructure` de apoio |
| Onde a regra mora | Na entidade que tem o dado; o interactor **orquestra** a aplicação das regras | Dentro do agregado; não existe caminho público que construa uma prescrição inválida |
| Validade do objeto | `Prescription` pode ser construída inválida. É deliberado, e está escrito no arquivo | `Prescription.issue` recusa **antes** de chamar o construtor privado |
| Porta de saída | Interface em `usecases/ports/` — pertence a quem a usa | Interface em `domain/repositories/` — o modelo declara do que precisa |
| Raiz de composição | `infrastructure/`, o anel de fora | `service/`, a borda — `ddd-service-is-the-edge` proíbe o contrário |
| Regra verificada por ferramenta | `4` <!-- medicao:dependencyRule.clean.rulesDeclared --> regras no `dependency-cruiser`, `4` <!-- medicao:dependencyRule.clean.rulesWithNegativeFixture --> com fixture negativa | `4` <!-- medicao:dependencyRule.ddd.rulesDeclared --> regras, `4` <!-- medicao:dependencyRule.ddd.rulesWithNegativeFixture --> com fixture negativa |
| Violações da própria regra | `0` <!-- medicao:dependencyRule.clean.violations --> | `0` <!-- medicao:dependencyRule.ddd.violations --> |

Contagem de regras entre arquiteturas **não é comparável**: os dois conjuntos
codificam arquiteturas diferentes, e quatro de um lado não diz que ele é tão
rígido quanto o outro. O que se compara é "cada lado violou a sua própria regra
declarada?" e "cada regra declarada tem fixture que a dispara?".

---

## O sorteio: como a mudança que decide foi escolhida

Três candidatas completas foram escritas **fora do repositório** antes de
existir uma linha de implementação. O que entrou no primeiro commit foi apenas o
`sha256` de cada uma, a restrição de pool, o limiar, e uma **rodada futura** da
rede drand.

| | |
|---|---|
| Rodada corrente quando o lacre foi commitado | `35119358` <!-- medicao:draw.observedRoundAtSealing --> |
| Rodada pinada no lacre | `35125358` <!-- medicao:draw.round --> |
| Distância | `6000` <!-- medicao:draw.roundsAhead --> rodadas — cinco horas |
| `randomness` da rodada | `10749855a5597ff74c5c6bcc37f04aae29c1850104af0a8ecac2526ee3274a90` <!-- medicao:draw.randomness --> |
| `index = Number(BigInt('0x' + randomness) % 3n)` | `1` <!-- medicao:draw.index --> |
| Candidata sorteada | `b` <!-- medicao:draw.drawnId --> |

A candidata **b** é *cobertura de formulário do plano de saúde e justificativa
de não-substituição*: todo paciente passa a ter um plano, cada plano tem um
formulário, e prescrever fora dele só é aceito com uma justificativa escrita.
Três regras novas — `UNCOVERED_WITHOUT_JUSTIFICATION`,
`UNNECESSARY_SUBSTITUTION_REASON` e `SUBSTITUTION_REASON_TOO_SHORT` — e **uma
dependência de saída nova**, que é a propriedade que diferencia esta candidata
das outras duas: o formulário é fato de um terceiro, e o agregado não tem como
carregá-lo consigo.

**As três estão no repositório**, inclusive as duas não sorteadas, em
`docs/mudancas-lacradas/`. Esconder as perdedoras tiraria do leitor a única
forma de julgar se o pool era honesto. Os três `sha256` são recalculados dos
bytes dos arquivos e conferidos contra o lacre em `medicao/draw.spec.ts`, que
roda **offline** no CI.

A rodada também foi conferida contra a rede: `medicao/verificar-assinatura.mjs`
— script separado e fora do CI, porque depende de rede — confirma que a
assinatura da rodada `35125358` <!-- medicao:draw.round --> verifica contra a
chave pública da cadeia `quicknet`, e que a mesma assinatura **não** verifica
para a rodada seguinte.

---

## Os números da mudança sorteada

Medidos entre a tag `baseline` e as duas pontas, com
`git diff --numstat -z --diff-algorithm=histogram -M`, restrito por caminho a
cada arquitetura. **Ordem de implementação: DDD primeiro, Clean depois** — o
inverso da mudança #1, e a alternância é contramedida de viés declarada no
plano.

| | Clean | DDD |
|---|---|---|
| Arquivos de produção tocados | `18` <!-- medicao:change.sealed.clean.filesTouched.production --> | `16` <!-- medicao:change.sealed.ddd.filesTouched.production --> |
| Arquivos de teste tocados | `8` <!-- medicao:change.sealed.clean.filesTouched.test --> | `5` <!-- medicao:change.sealed.ddd.filesTouched.test --> |
| Linhas acrescentadas | `732` <!-- medicao:change.sealed.clean.lines.added --> | `837` <!-- medicao:change.sealed.ddd.lines.added --> |
| Linhas removidas | `45` <!-- medicao:change.sealed.clean.lines.removed --> | `10` <!-- medicao:change.sealed.ddd.lines.removed --> |
| Linhas acrescentadas ignorando espaço | `732` <!-- medicao:change.sealed.clean.lines.addedIgnoringWhitespace --> | `837` <!-- medicao:change.sealed.ddd.lines.addedIgnoringWhitespace --> |
| Camadas atravessadas | `4` <!-- medicao:change.sealed.clean.layersTouchedCount --> | `4` <!-- medicao:change.sealed.ddd.layersTouchedCount --> |
| Superfície pública, linhas acrescentadas | `260` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.added --> | `167` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.added --> |
| Superfície pública, arquivos de declaração mexidos | `13` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.filesChanged --> | `14` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.filesChanged --> |
| Testes da baseline quebrados em camada tocada | `18` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInTouchedLayers --> | `17` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInTouchedLayers --> |
| Quebrados em camada **não** tocada da mesma arquitetura | `0` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> | `0` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> |
| Quebrados no controle compartilhado | `8` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInSharedSpecs --> | `8` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInSharedSpecs --> |

As camadas, por nome:
`clean/adapters, clean/entities, clean/infrastructure, clean/usecases` <!-- medicao:change.sealed.clean.layersTouched -->
e
`ddd/application, ddd/domain, ddd/infrastructure, ddd/service` <!-- medicao:change.sealed.ddd.layersTouched -->.
Quatro de um lado e quatro do outro é comparável **como contagem** e não como
semântica: `clean/entities` e `ddd/domain` estão à mesma distância da borda e
não são o mesmo objeto.

O que não pertence a lado nenhum — seed, tabela de conformidade, contrato comum
das duas fachadas e glossário — está medido à parte:
`8` <!-- medicao:change.sealed.shared.filesTouched.production --> arquivos de
produção, `2` <!-- medicao:change.sealed.shared.filesTouched.test --> de teste e
`768` <!-- medicao:change.sealed.shared.lines.added --> linhas acrescentadas.
Quem quiser o total soma; o que ele não pode é encontrá-los escondidos dentro de
um dos dois lados.

O replay da suíte da `baseline` executou
`162` <!-- medicao:change.sealed.baselineSuiteReplay.testsExecuted --> testes de
`19` <!-- medicao:change.sealed.baselineSuiteReplay.specFilesReplayed --> arquivos
de spec, e a suíte antiga ainda **coleta**:
`true` <!-- medicao:change.sealed.baselineSuiteReplay.compiles -->.

---

## O veredito, contra o limiar pré-registrado

O limiar está em `docs/mudancas-lacradas.lock`, commitado antes de existir uma
linha de implementação e antes de o sorteio decidir qualquer coisa. **Citado
literalmente:**

> - Diferença absoluta em `change.<id>.<arch>.layersTouched` maior ou igual a 1
>   entre as duas arquiteturas → MATERIAL. É a métrica que fala de arquitetura e
>   não de tamanho.
> - Razão em `change.<id>.<arch>.filesTouched.production` maior ou igual a 1,5x
>   (o maior dividido pelo menor) → MATERIAL.
> - Qualquer `change.<id>.<arch>.baselineSuiteReplay.failuresOutsideTouchedLayers`
>   maior que 0 de um lado e igual a 0 do outro → MATERIAL E DECISIVO,
>   independentemente de todo o resto.

Aplicado, critério a critério:

| Critério | Observado | Material? |
|---|---|---|
| `layersTouched`, diferença ≥ 1 | \|4 − 4\| = 0 | não |
| `filesTouched.production`, razão ≥ 1,5× | 18 / 16 = 1,125× | não |
| `failuresOutsideTouchedLayers`, um lado > 0 e o outro == 0 | `8` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresOutsideTouchedLayers --> contra `8` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresOutsideTouchedLayers --> | não |

**Material:** `false` <!-- medicao:change.sealed.threshold.material -->.

E o limiar diz, também literalmente, o que publicar nesse caso:

> Qualquer diferença menor que os limites acima → o resultado a publicar é, com
> estas palavras, **"indistinguível ao ruído de estilo de um autor só"**.
>
> Isso NÃO é fracasso do experimento. É a resposta mais provável, e dizê-la é
> mais útil ao leitor do que arredondar 11 arquivos contra 13 para "o Clean
> venceu".

É esse o veredito, e o artefato o publica com estas palavras:
`indistinguível ao ruído de estilo de um autor só` <!-- medicao:change.sealed.threshold.verdict -->.

**Nestas duas implementações, neste domínio, nesta mudança sorteada, o custo de
absorvê-la não distingue as duas arquiteturas.** Dezoito arquivos contra
dezesseis, 732 linhas contra 837, quatro camadas contra quatro: nenhum desses
pares cruza uma régua que foi escrita antes de os números existirem.

---

## O que esperávamos e não aconteceu

Esta é a seção mais valiosa deste documento, e ela é obrigatória mesmo que
vazia. Ela não está vazia.

### 1. O domínio foi escolhido para favorecer DDD, e ele não favoreceu

A §6.1 do spec escolhe prescrição médica **de propósito**: regras densas,
vocabulário próprio, agregado natural, invariante de conjunto. São os sinais que
a literatura associa a DDD. A hipótese implícita era que, num domínio assim, o
lado DDD absorveria a mudança com menos trabalho.

Os números não sustentam isso **nem o contrário**. O DDD tocou menos arquivos de
produção (`16` <!-- medicao:change.sealed.ddd.filesTouched.production --> contra
`18` <!-- medicao:change.sealed.clean.filesTouched.production -->) e escreveu
mais linhas (`837` <!-- medicao:change.sealed.ddd.lines.added --> contra
`732` <!-- medicao:change.sealed.clean.lines.added -->). As duas direções
aparecem na mesma mudança, e nenhuma delas cruza o limiar. **A hipótese caiu por
falta de diferença, não por diferença contrária** — e esse é um desfecho
diferente de "o DDD perdeu".

### 2. O critério decisivo do limiar não pôde disparar, pela segunda vez

O limiar trata `failuresOutsideTouchedLayers > 0` de um lado e `== 0` do outro
como **material e decisivo**. Ele não discriminou nada, e o motivo é estrutural:

- a mudança atravessou as **quatro** camadas de cada lado, então o conjunto de
  camadas não tocadas é vazio — o artefato publica isso como
  `change.sealed.<arch>.baselineSuiteReplay.untouchedLayers: []`. Não sobrou
  camada onde a falha pudesse aparecer;
- a metade que sobrou é o controle compartilhado, idêntico por construção:
  `8` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInSharedSpecs -->
  quebras em `conformance/` e `fixtures/` nos dois lados, porque a tabela cresceu
  e os pinos antigos falharam. Um número igual nos dois lados nunca distingue os
  dois lados.

**A calibração previu exatamente isto e mandou dizê-lo.** O `medicao/README.md`
da Task 4 escreveu, antes de o sorteio existir: *"Se a sorteada atravessar as
quatro, o critério decisivo volta a ser vacuoso e o ADR precisa dizer isso em vez
de publicar o zero como achado."* Ela atravessou as quatro. **O zero não é
achado**, e publicá-lo como se fosse seria a forma mais discreta de este
repositório mentir.

O que isso custa, dito sem atenuação: **o critério que o próprio limiar chamou de
decisivo nunca pôde operar nas duas mudanças deste repositório.** A restrição de
pool exigia no mínimo três das quatro camadas; as três candidatas escritas
atravessam as quatro. Projetar um pool com candidatas de três camadas teria dado
ao critério uma chance de discriminar — e essa é uma correção de desenho para
quem repetir este experimento, não uma ressalva para ler depois do resultado.

### 3. `seamsUsedOnlyByTheDrawnChange` não deu zero, e o motivo não é acomodação

O backstop anti-acomodação pergunta: entre os pontos de extensão do **baseline**
que a candidata sorteada usa, quantos **mais nada no baseline nomeava**? Uma
costura sem consumidor é uma costura que o repositório carregava sem precisar — o
indício de que ela foi deixada ali à espera.

| | Clean | DDD |
|---|---|---|
| Costuras do baseline usadas | `3` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.seamsUsedCount --> | `4` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedCount --> |
| **Usadas e por mais nada no baseline** | `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.seamsUsedOnlyByThisChange --> | `3` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedOnlyByThisChange --> |
| Costuras que a candidata teve de **criar** | `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.newSeamsRequiredCount --> | `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.newSeamsRequiredCount --> |

A expectativa era zero dos dois lados. O lado DDD deu **três**, e os arquivos
estão nomeados no artefato:
`02-ddd/domain/model/patient.ts, 02-ddd/domain/model/prescribing-context.ts, 02-ddd/application/prescription-commands.ts` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedOnlyByThisChangeFiles -->.

**E o número não quer dizer o que parece.** As três são `PatientAttributes`,
`PrescribingContextAttributes` e `PrescriptionItemCommand` — interfaces de
**saco de atributos**, cujo único arquivo que escreve o nome delas é a fábrica
declarada ao lado. Todo o resto passa um objeto literal, e a tipagem estrutural
do TypeScript aceita sem nomear o tipo. É por isso que o artefato publica
`otherFilesImportingTheModule` ao lado de `otherConsumersInBaseline`: os módulos
são importados por 4, 2 e 5 arquivos do baseline respectivamente. **Zero
consumidores por nome, vários por módulo.**

Duas evidências de que isso é idioma e não acomodação:

- **a candidata não sorteada `a` tem o mesmo padrão** no mesmo lado:
  `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.a.ddd.seamsUsedOnlyByThisChange -->
  costura sem consumidor nomeado, e
  `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.a.clean.seamsUsedOnlyByThisChange -->
  do lado Clean. O fenômeno segue a **arquitetura**, não a candidata;
- **a sorteada teve de abrir uma porta nova nos dois lados.** Se o autor tivesse
  acomodado as três de antemão, a mais provável consequência seria o contrário:
  uma porta pronta esperando.

A candidata `c`, também não sorteada, dá
`0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.c.clean.seamsUsedOnlyByThisChange -->
e `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.c.ddd.seamsUsedOnlyByThisChange -->,
usando o `PrescriptionRepository`, que no baseline já tinha 4 consumidores de
cada lado.

**Zero é ausência de evidência de costura, não evidência de ausência; e maior que
zero não é prova de intenção.** Nada neste bloco prova ou desmente que o autor
acomodou o pool de antemão. É um indício contado, e é tudo o que um repositório
de um autor só consegue oferecer.

### 4. A superfície pública cresceu mais do lado que tocou menos arquivos

`260` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.added --> linhas
de declaração acrescentadas no Clean contra
`167` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.added --> no DDD, e
ainda assim o DDD mexeu em mais arquivos de declaração
(`14` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.filesChanged -->
contra `13` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.filesChanged -->).
Nada no limiar fala de superfície pública, e inventar uma régua agora seria
escolher o critério depois do número. O que se pode dizer é o que está na tabela:
as duas crescem, e crescem de formas diferentes.

---

## O que este ADR **não** conclui, e por quê

### A troca de infraestrutura não entra no veredito

O limiar pré-registrado fala de `change.<id>.*` e de mais nada. Aplicá-lo ao
bloco `infraSwap` seria estender uma régua para um objeto que ela não mediu — o
mesmo erro, em espelho, de escolher o critério depois do número.

E o número de lá precisa ser repetido aqui **sem suavização**: o Clean trocou a
persistência sem tocar `0` <!-- medicao:infraSwap.clean.outsideInfraFilesChanged -->
arquivo fora da infraestrutura; o DDD tocou
`3` <!-- medicao:infraSwap.ddd.outsideInfraFilesChanged -->, e eles são
`02-ddd/domain/model/prescription-invariant.spec.ts, 02-ddd/domain/model/prescription.ts, 02-ddd/service/prescription-module.ts` <!-- medicao:infraSwap.ddd.outsideInfraFilePaths -->.

O que esses três **são**, dito porque o número sem isto vira acusação sem objeto:
um deles é a raiz de composição, que no DDD mora em
`service` <!-- medicao:infraSwap.ddd.compositionRootLayer --> e no Clean em
`infrastructure` <!-- medicao:infraSwap.clean.compositionRootLayer --> —
**taxonomia de camadas de Evans**, em que infraestrutura é camada de apoio e não
pode conhecer a borda. Outro é a reconstituição do agregado, que é consequência
direta da invariante na fronteira. O terceiro é o guarda que **disparou quando
devia**, acusando a fábrica estática nova.

**Isso é diferença de taxonomia e de modelagem, não capacidade de absorver a
troca.** Quem achar que a taxonomia deveria ser neutralizada na conta tem os três
nomes acima para fazer a própria.

### Nenhum "vencedor"

Não porque a §6.6 proíbe — ela proíbe —, mas porque **o número não autoriza**.
Com `n = 1` por arquitetura, um domínio, duas mudanças e um autor, a frase
"Clean absorve mudança melhor que DDD" não é sustentada por nada neste
repositório. A frase que é sustentada é: *nestas duas implementações, neste
domínio, nestas duas mudanças, os números foram estes*. A diferença entre as duas
frases é o repositório inteiro.

---

## Em que contexto cada uma compensa

A delimitação que a §6.6 pede, escrita a partir do que apareceu na medição e não
a partir da literatura.

**A Arquitetura Limpa compensa quando o eixo do problema é a direção das
dependências.** O que ela entregou aqui, de forma visível: a raiz de composição
no anel de fora, de modo que trocar a implementação de uma porta é editar uma
fábrica e nada mais — `0` <!-- medicao:infraSwap.clean.outsideInfraFilesChanged -->
arquivo fora da infraestrutura. Ela é barata de ensinar, tem uma regra só
("aponte para dentro") e essa regra é verificável por ferramenta.

**O DDD compensa quando o eixo do problema é a invariante.** O que ele entregou
aqui: não existe caminho público que construa uma prescrição inválida, e isso é
assertado varrendo a superfície da classe. O preço aparece na persistência — a
reconstituição precisa de um caminho próprio, porque reconstituir não é criar — e
em `156` <!-- medicao:infraSwap.ddd.mappingLines --> linhas de mapeamento contra
`138` <!-- medicao:infraSwap.clean.mappingLines --> do outro lado, diferença que
tem nome: a cópia por valor dos limites do medicamento dentro do item.

**Onde as duas juntas são exagero.** Num domínio sem invariante de conjunto — um
CRUD com validação de formulário — o agregado não tem o que proteger, e a
cerimônia de objetos de valor, fábricas estáticas e reconstituição paga um custo
sem comprar nada. Nesse caso a Regra da Dependência sozinha entrega quase todo o
benefício: ela isola o domínio de framework e de banco, que é o que a métrica de
isolamento deste repositório mede —
`0` <!-- medicao:isolation.clean.frameworkModulesInClosure --> e
`0` <!-- medicao:isolation.ddd.frameworkModulesInClosure --> módulos de framework
no fecho de imports dos dois specs de domínio, e
`0` <!-- medicao:isolation.clean.collaboratorDoublesRequired --> e
`0` <!-- medicao:isolation.ddd.collaboratorDoublesRequired --> dublês necessários.

**E onde separá-las é artificial.** As duas, na prática, resolveram o mesmo
problema com nomes diferentes: `usecases/ports/` e `domain/repositories/` são a
mesma inversão escrita em dois endereços. A diferença de endereço importa — ela
diz de quem é a porta —, mas tratá-las como escolas rivais é o erro que este
repositório começou querendo desfazer.

---

## Encaminhamento para o `hospital-integration`

O `hospital-integration` precisa de uma recomendação acionável, e a §6.6 proíbe
coroação. As duas coisas se resolvem com uma recomendação **condicionada ao
contexto daquele repositório, nomeado**:

> O `hospital-integration` implementa uma **SAGA de internação** sobre o mesmo
> domínio clínico, com compensação entre serviços e com `Dispensation` — o
> conceito que este repositório deixou no glossário e fora do código. Uma SAGA é
> uma máquina de estados com invariantes de transição: "não compensar duas
> vezes", "não dispensar o que não foi prescrito". **Invariante de transição é
> exatamente o eixo em que o lado DDD deste repositório entregou algo que o outro
> não entregou** — um objeto que não pode ser construído inválido.
>
> **Recomendação condicionada:** escrever os serviços do `hospital-integration`
> com agregado e invariante na fronteira, mantendo a Regra da Dependência
> executável do `dependency-cruiser` nos dois sentidos. Não porque o DDD "venceu"
> aqui — ele não venceu, o limiar diz que a diferença é indistinguível —, mas
> porque o contexto **daquele** repositório tem a propriedade que faz o custo do
> agregado valer a pena, e esta medição mostra que esse custo é baixo:
> `837` <!-- medicao:change.sealed.ddd.lines.added --> linhas contra
> `732` <!-- medicao:change.sealed.clean.lines.added --> para absorver a mesma
> mudança.
>
> Se aquele repositório tivesse eixo diferente — integração fina, muita borda e
> pouca regra —, a recomendação seria a outra, e pelo mesmo raciocínio.

---

## Validade

O que nenhum processo deste repositório removeu, dito com todas as letras:

- **`n = 1` por arquitetura.** Uma implementação de cada. Outra pessoa
  escrevendo as mesmas duas produziria outros números.
- **Um domínio.** Prescrição médica, escolhido para favorecer DDD. Um domínio de
  integração ou de relatório daria outro resultado, e nada aqui diz qual.
- **Duas mudanças.** Uma contaminada por desenho e uma sorteada. Duas não são
  uma amostra.
- **Um autor.** Fluência desigual entre as duas abordagens é real, não é medível
  aqui e move o resultado. A contramedida foi a **ordem alternada** — a mudança
  #1 começou pelo Clean, a #2 pelo DDD — e, na construção, dois **agentes
  separados**, com o do `02-ddd` proibido de ler o `01-clean`. Isso encolhe o
  viés e não o elimina: quem revisa, integra e commita os dois lados é a mesma
  pessoa, que leu ambos.
- **A tabela de conformidade é, ela própria, uma decisão de modelagem anterior às
  duas.** Ela define o que "o mesmo domínio" significa, e as duas a obedecem. A
  assinatura comum das duas fachadas é uma restrição imposta de fora.
- **O lacre não impede acomodação prévia.** O autor conhece as três candidatas
  desde o primeiro commit. O contrapeso é a seção 3 de "o que esperávamos e não
  aconteceu", que é indício contado e não prova de intenção.
- **O critério decisivo do limiar nunca operou**, pelas razões da seção 2.

### A única falsificação que importa é externa

A tag `baseline` está no remoto exatamente para isto:

```sh
git clone https://github.com/lu-fragoso/clean-vs-ddd.git
cd clean-vs-ddd && git checkout baseline
# implemente docs/mudancas-lacradas/b.md por conta própria, nos dois lados
yarn medir
```

Compare os seus números com os desta página. Se eles divergirem muito, o que está
sendo medido é fluência do autor e não arquitetura — e esse é um achado sobre
este repositório que **só alguém de fora consegue produzir**.

---

## Decisão

1. **Publicar o veredito como ele saiu:** contra um limiar escrito antes dos
   números, a diferença de custo entre as duas arquiteturas ao absorver a
   mudança sorteada é
   `indistinguível ao ruído de estilo de um autor só` <!-- medicao:change.sealed.threshold.verdict -->.
2. **Não coroar vencedor**, e registrar que isso é restrição de forma — nenhum
   número foi suavizado para caber nela.
3. **Recomendar, condicionado ao contexto nomeado do `hospital-integration`**,
   agregado com invariante na fronteira mais Regra da Dependência executável.
4. **Registrar como achado de desenho**, para quem repetir o experimento: um pool
   cujas candidatas atravessam todas as camadas torna vacuoso o critério que o
   limiar chamou de decisivo.
