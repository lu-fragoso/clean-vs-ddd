# A medição

> **ESTA PÁGINA TRAZ DUAS MEDIÇÕES DE MUDANÇA, e só uma delas carrega a
> conclusão.** A mudança **#1** — a da §6.2 do spec — está publicada no
> `README.md` deste repositório desde o primeiro commit, e as duas arquiteturas
> foram escritas por quem a conhecia: ela está **contaminada por desenho** e
> existe para calibrar o instrumento. A mudança **#2** foi sorteada entre três
> candidatas lacradas por uma rodada da rede drand que **não existia** quando o
> lacre foi commitado, e é dela que o
> [`docs/adr-001-clean-ou-ddd.md`](../docs/adr-001-clean-ou-ddd.md) fala.

## A conclusão, em três linhas

Contra o limiar escrito em `docs/mudancas-lacradas.lock` **antes de qualquer
número existir** e antes de o sorteio escolher qual candidata seria
implementada, a diferença entre as duas arquiteturas ao absorver a mudança
sorteada é
`indistinguível ao ruído de estilo de um autor só` <!-- medicao:change.sealed.threshold.verdict -->.

O Clean tocou `18` <!-- medicao:change.sealed.clean.filesTouched.production -->
arquivos de produção contra
`16` <!-- medicao:change.sealed.ddd.filesTouched.production --> do DDD — razão de
1,125×, abaixo do 1,5× que o limiar chama de material — e as duas atravessaram
`4` <!-- medicao:change.sealed.clean.layersTouchedCount --> e
`4` <!-- medicao:change.sealed.ddd.layersTouchedCount --> camadas, diferença
zero.

**A mudança #1 deu o mesmo veredito**, com números próprios:
`19` <!-- medicao:change.open.clean.filesTouched.production --> contra
`17` <!-- medicao:change.open.ddd.filesTouched.production --> arquivos,
`4` <!-- medicao:change.open.clean.layersTouchedCount --> contra
`4` <!-- medicao:change.open.ddd.layersTouchedCount --> camadas. Que a
contaminada e a lacrada tenham concordado é informação — mas o critério que o
limiar chamou de **decisivo** não pôde operar em nenhuma das duas, e isso está na
seção "O que esperávamos e não aconteceu" do ADR.

Da **troca de infraestrutura**, medida à parte e a partir da mesma tag
`baseline`: o Clean trocou a persistência sem tocar
`0` <!-- medicao:infraSwap.clean.outsideInfraFilesChanged --> arquivo fora da
infraestrutura, e o DDD tocou
`3` <!-- medicao:infraSwap.ddd.outsideInfraFilesChanged -->. O zero era o
resultado previsto nos dois lados e **não** é descoberta; o três é, e os três
arquivos estão nomeados na seção "A troca de infraestrutura".

## O método

O artefato é `medicao/results.json`, gerado por `yarn medir` e guardado no CI
por `git diff --exit-code`. Nenhum número desta página, do `README.md` ou do ADR
existe sem campo correspondente nele — `medicao/prose-guard.spec.ts` varre os
três arquivos e falha se qualquer âncora divergir.

Tudo é derivado do git, da árvore de dependências e da suíte de testes:

| Campo | Como é derivado |
|---|---|
| `filesTouched`, `lines` | `git diff --numstat -z --diff-algorithm=histogram -M` entre duas tags, com e sem `-w` |
| `layersTouched` | O mesmo classificador que o `.dependency-cruiser.js` usa, em `medicao/metrics/layers.ts` |
| `publicSurfaceDeltaLines` | Diff dos `.d.ts` emitidos por `tsc --emitDeclarationOnly` nas duas pontas |
| `baselineSuiteReplay` | Os `*.spec.ts` da tag `baseline` reaplicados sobre a árvore pós-mudança |
| `isolation`, `dependencyRule`, `baselineSeams` | Grafo do `dependency-cruiser` e varredura dos arquivos rastreados |

**O algoritmo de diff está pinado** em `histogram`, e não herdado do padrão da
máquina: `myers` e `histogram` repartem de formas diferentes o que é linha
adicionada e o que é removida, e o padrão do git serve até alguém mudar
`diff.algorithm` na configuração global. Há um teste que muda a configuração
para `myers` de propósito e exige que o medidor a ignore.

**As tags são resolvidas para SHA e gravados no artefato** — mover uma tag
depois de medir quebra o guarda do CI em vez de mudar um número em silêncio. As
duas mudanças foram medidas a partir do MESMO commit,
`f82e489d24761e4040f25f3d8050529b859880fa` <!-- medicao:change.open.from.commit -->,
que é a tag `baseline`
(`f82e489d24761e4040f25f3d8050529b859880fa` <!-- medicao:change.sealed.from.commit -->
para a mudança #2), até as duas pontas de cada lado. As três branches de medição
saíram daí de propósito: assim nenhuma herda o que a outra deixou.

**Nenhum relógio, nenhuma aleatoriedade.** Duas execuções de `yarn medir`
produzem o arquivo byte a byte idêntico; é isso que o par `yarn medir` +
`git diff --exit-code` do CI verifica a cada push.

### Por que o diff é restrito por caminho

As duas tags de ponta são sequenciais: `measure/change-1/ddd` é descendente de
`measure/change-1/clean` e contém também o trabalho do lado Clean. Um diff sem
restrição atribuiria ao DDD o custo dos dois lados somado, e o número falaria da
ordem de implementação em vez da arquitetura.

O custo disso está declarado e publicado: **arquivo compartilhado não entra em
lado nenhum.** O seed, a tabela de conformidade, o contrato comum das duas
fachadas e o glossário foram mexidos pela mudança e são de ninguém. Eles vão no
bloco `change.open.shared`:
`4` <!-- medicao:change.open.shared.filesTouched.production --> arquivos de
produção e `2` <!-- medicao:change.open.shared.filesTouched.test --> de teste,
`269` <!-- medicao:change.open.shared.lines.added --> linhas acrescentadas. Quem
quiser o total soma; o que não pode é encontrá-los escondidos dentro de um dos
dois lados.

### Por que o replay roda uma vez só, contra a ponta final

Na tag do lado Clean a tabela de conformidade ainda está com os 13 casos do
baseline e o lado DDD ainda não absorveu a mudança. Reaplicar a suíte antiga ali
mediria uma árvore pela metade. Contra a ponta final — `measure/change-1/ddd` —
as duas arquiteturas estão verdes nos
`26` <!-- medicao:conformanceCases --> casos, e as falhas são classificadas por
arquitetura, com as da outra arquitetura fora da conta de cada lado.

O replay executou `162` <!-- medicao:change.open.baselineSuiteReplay.testsExecuted -->
testes, de `19` <!-- medicao:change.open.baselineSuiteReplay.specFilesReplayed -->
arquivos de spec da baseline, e a suíte antiga ainda **coleta**:
`true` <!-- medicao:change.open.baselineSuiteReplay.compiles -->. Esse número de
testes é comparado contra um literal dentro de `medicao/run.ts`: um replay que
não encontrasse arquivo nenhum reportaria zero falhas com cara de sucesso.

## Os números

| | Clean | DDD |
|---|---|---|
| Arquivos de produção tocados | `19` <!-- medicao:change.open.clean.filesTouched.production --> | `17` <!-- medicao:change.open.ddd.filesTouched.production --> |
| Arquivos de teste tocados | `8` <!-- medicao:change.open.clean.filesTouched.test --> | `6` <!-- medicao:change.open.ddd.filesTouched.test --> |
| Linhas acrescentadas | `774` <!-- medicao:change.open.clean.lines.added --> | `831` <!-- medicao:change.open.ddd.lines.added --> |
| Linhas removidas | `14` <!-- medicao:change.open.clean.lines.removed --> | `30` <!-- medicao:change.open.ddd.lines.removed --> |
| Linhas acrescentadas ignorando espaço | `774` <!-- medicao:change.open.clean.lines.addedIgnoringWhitespace --> | `831` <!-- medicao:change.open.ddd.lines.addedIgnoringWhitespace --> |
| Camadas atravessadas | `4` <!-- medicao:change.open.clean.layersTouchedCount --> | `4` <!-- medicao:change.open.ddd.layersTouchedCount --> |
| Superfície pública, linhas acrescentadas | `215` <!-- medicao:change.open.clean.publicSurfaceDeltaLines.added --> | `193` <!-- medicao:change.open.ddd.publicSurfaceDeltaLines.added --> |
| Superfície pública, arquivos de declaração mexidos | `16` <!-- medicao:change.open.clean.publicSurfaceDeltaLines.filesChanged --> | `13` <!-- medicao:change.open.ddd.publicSurfaceDeltaLines.filesChanged --> |
| Testes da baseline quebrados em camada tocada | `10` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInTouchedLayers --> | `14` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresInTouchedLayers --> |
| Testes quebrados em camada **não** tocada da mesma arquitetura | `0` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> | `0` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> |
| Testes quebrados no controle compartilhado | `8` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInSharedSpecs --> | `8` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresInSharedSpecs --> |

As camadas atravessadas, por nome:
`clean/adapters, clean/entities, clean/infrastructure, clean/usecases` <!-- medicao:change.open.clean.layersTouched -->
e
`ddd/application, ddd/domain, ddd/infrastructure, ddd/service` <!-- medicao:change.open.ddd.layersTouched -->.
Quatro de um lado e quatro do outro é comparável **como contagem** e não como
semântica: `clean/entities` e `ddd/domain` estão à mesma distância da borda e não
são o mesmo objeto.

### O veredito contra o limiar pré-registrado

O limiar está em `docs/mudancas-lacradas.lock`, commitado como o primeiro
arquivo deste repositório depois do `README.md`, antes de existir uma linha de
implementação. Ele diz, literalmente:

- diferença absoluta em `layersTouched` **≥ 1** → material. Aqui é **0**.
- razão em `filesTouched.production` **≥ 1,5×** → material. Aqui é **1,12×**.
- qualquer `failuresOutsideTouchedLayers > 0` de um lado e `== 0` do outro →
  material e decisivo. Aqui é
  `8` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresOutsideTouchedLayers -->
  contra `8` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresOutsideTouchedLayers -->,
  e portanto não dispara.

> Diferenças menores que isso → **"indistinguível ao ruído de estilo de um autor
> só"**, e esse é o resultado a publicar.

É esse o resultado. Não é fracasso do experimento: é a resposta mais provável, e
dizê-la é mais útil ao leitor do que arredondar 19 arquivos contra 17 para "o
Clean venceu".

## A mudança #2 — a lacrada, sorteada, e a que carrega a conclusão

### O sorteio

Três candidatas completas foram escritas **fora do repositório** antes de
existir uma linha de implementação; o primeiro commit depois do `README.md`
levou apenas o `sha256` de cada uma, a restrição de pool, o limiar e uma
**rodada futura** da rede drand.

| | |
|---|---|
| Rodada corrente quando o lacre foi commitado | `35119358` <!-- medicao:draw.observedRoundAtSealing --> |
| Rodada pinada | `35125358` <!-- medicao:draw.round --> |
| Distância | `6000` <!-- medicao:draw.roundsAhead --> rodadas, cinco horas |
| `randomness` | `10749855a5597ff74c5c6bcc37f04aae29c1850104af0a8ecac2526ee3274a90` <!-- medicao:draw.randomness --> |
| `sha256` da assinatura | `10749855a5597ff74c5c6bcc37f04aae29c1850104af0a8ecac2526ee3274a90` <!-- medicao:draw.sha256OfSignature --> |
| `index` | `1` <!-- medicao:draw.index --> |
| Sorteada | `b` <!-- medicao:draw.drawnId --> — cobertura de formulário do plano de saúde |

Os dois primeiros valores sendo iguais não é coincidência: no drand a
`randomness` de uma rodada **é** o sha256 da assinatura dela. Eles saem lado a
lado em vez de um booleano "confere", porque um booleano que o medidor garante
ser `true` nunca poderia ser `false` — seria um campo publicado que não deriva
de nada.

**Os três textos estão no repositório**, inclusive os dois não sorteados, em
`docs/mudancas-lacradas/`. `medicao/draw.spec.ts` reconfere **offline**, no CI,
que o índice decorre da aleatoriedade gravada e que os três `sha256`,
recalculados dos bytes, batem com o lacre — com as quebras construídas: um byte
a mais num texto, uma rodada trocada, uma cadeia trocada e uma assinatura
adulterada.

A verificação da **assinatura** contra a chave pública da rede é
`medicao/verificar-assinatura.mjs`, script separado e **fora do CI** porque
depende de rede. Ele confirma que a assinatura da rodada verifica contra a chave
pública da `quicknet` e que a mesma assinatura **não** verifica para a rodada
seguinte.

### Os números

Ordem de implementação: **DDD primeiro, Clean depois** — o inverso da mudança
#1. A alternância é a contramedida declarada contra fluência desigual do autor.

| | Clean | DDD |
|---|---|---|
| Arquivos de produção tocados | `18` <!-- medicao:change.sealed.clean.filesTouched.production --> | `16` <!-- medicao:change.sealed.ddd.filesTouched.production --> |
| Arquivos de teste tocados | `8` <!-- medicao:change.sealed.clean.filesTouched.test --> | `5` <!-- medicao:change.sealed.ddd.filesTouched.test --> |
| Linhas acrescentadas | `732` <!-- medicao:change.sealed.clean.lines.added --> | `837` <!-- medicao:change.sealed.ddd.lines.added --> |
| Linhas removidas | `45` <!-- medicao:change.sealed.clean.lines.removed --> | `10` <!-- medicao:change.sealed.ddd.lines.removed --> |
| Linhas acrescentadas ignorando espaço | `732` <!-- medicao:change.sealed.clean.lines.addedIgnoringWhitespace --> | `837` <!-- medicao:change.sealed.ddd.lines.addedIgnoringWhitespace --> |
| Camadas atravessadas | `4` <!-- medicao:change.sealed.clean.layersTouchedCount --> | `4` <!-- medicao:change.sealed.ddd.layersTouchedCount --> |
| Superfície pública, linhas acrescentadas | `260` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.added --> | `167` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.added --> |
| Superfície pública, arquivos de declaração | `13` <!-- medicao:change.sealed.clean.publicSurfaceDeltaLines.filesChanged --> | `14` <!-- medicao:change.sealed.ddd.publicSurfaceDeltaLines.filesChanged --> |
| Testes da baseline quebrados em camada tocada | `18` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInTouchedLayers --> | `17` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInTouchedLayers --> |
| Quebrados em camada **não** tocada da mesma arquitetura | `0` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> | `0` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture --> |
| Quebrados no controle compartilhado | `8` <!-- medicao:change.sealed.clean.baselineSuiteReplay.failuresInSharedSpecs --> | `8` <!-- medicao:change.sealed.ddd.baselineSuiteReplay.failuresInSharedSpecs --> |

Compartilhado, medido à parte:
`8` <!-- medicao:change.sealed.shared.filesTouched.production --> arquivos de
produção, `2` <!-- medicao:change.sealed.shared.filesTouched.test --> de teste e
`768` <!-- medicao:change.sealed.shared.lines.added --> linhas acrescentadas. O
replay executou `162` <!-- medicao:change.sealed.baselineSuiteReplay.testsExecuted -->
testes de `19` <!-- medicao:change.sealed.baselineSuiteReplay.specFilesReplayed -->
arquivos, e a suíte antiga ainda coleta:
`true` <!-- medicao:change.sealed.baselineSuiteReplay.compiles -->.

### O backstop anti-acomodação

O lacre prova que o texto das três é anterior à implementação e que o autor não
podia saber qual seria sorteada. Ele **não** prova que o autor não acomodou as
três de antemão. O indício contado é a costura do baseline que a candidata usa e
que **mais nada no baseline nomeia**.

| | Clean | DDD |
|---|---|---|
| Costuras do baseline usadas pela sorteada | `3` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.seamsUsedCount --> | `4` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedCount --> |
| **Usadas e por mais nada no baseline** | `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.seamsUsedOnlyByThisChange --> | `3` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedOnlyByThisChange --> |
| Costuras que ela teve de **criar** | `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.clean.newSeamsRequiredCount --> | `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.newSeamsRequiredCount --> |
| Linha de base — candidata `a`, não sorteada | `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.a.clean.seamsUsedOnlyByThisChange --> | `1` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.a.ddd.seamsUsedOnlyByThisChange --> |
| Linha de base — candidata `c`, não sorteada | `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.c.clean.seamsUsedOnlyByThisChange --> | `0` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.c.ddd.seamsUsedOnlyByThisChange --> |

**ZERO É AUSÊNCIA DE EVIDÊNCIA DE COSTURA, NÃO EVIDÊNCIA DE AUSÊNCIA. E maior
que zero não é prova de intenção.** O três do lado DDD são
`02-ddd/domain/model/patient.ts, 02-ddd/domain/model/prescribing-context.ts, 02-ddd/application/prescription-commands.ts` <!-- medicao:seamsUsedOnlyByTheDrawnChange.candidates.b.ddd.seamsUsedOnlyByThisChangeFiles -->,
interfaces de **saco de atributos** cujo único arquivo que escreve o nome delas é
a fábrica ao lado — todo o resto passa objeto literal, e a tipagem estrutural
aceita sem nomear o tipo. É por isso que o artefato publica
`otherFilesImportingTheModule` ao lado de `otherConsumersInBaseline`. A candidata
**não sorteada** `a` tem o mesmo padrão no mesmo lado, o que mostra que o
fenômeno segue a arquitetura e não a candidata.

**A lista da sorteada é derivada do DIFF** — comparando o corpo de cada interface
do baseline com o corpo dela na ponta da mudança. **A das duas não sorteadas é
declarada pelo autor** em `medicao/pontos.json`, porque elas não têm diff. São
medidas de qualidades diferentes e o artefato diz qual é qual, em `derivedFrom`.

### O que o merge exigiu e nenhum dos dois diffs contém

**Persistir a justificativa de não-substituição.** A mudança #2 foi implementada
a partir da tag `baseline`, onde a persistência ainda era em memória; a troca de
infraestrutura foi medida a partir da mesma tag, onde a justificativa ainda não
existia. Uma coluna por esquema, a escrita e a leitura nos dois repositórios, e
`SubstitutionRefusalReason.reconstitute` do lado DDD — ler uma justificativa
gravada **não** pode reavaliar R10, ou uma receita aceita em março deixaria de
poder ser lida em abril se o mínimo subisse. Está na história da `main`, fora das
duas tags, e é declarado aqui em vez de escondido entre elas.

**Cobrir clonazepam no `plan-pleno`.** Todos os casos da mudança #1 prescrevem
clonazepam para o `pat-bruno`; sem a cobertura, os cinco passariam a violar
TAMBÉM R8 — duas regras num caso só, que é a propriedade que a tabela existe
para manter. Uma linha de seed que nenhum dos dois diffs medidos contém.

## A troca de infraestrutura

Medida na branch `measure/infra-swap`, que saiu da tag `baseline` e **não** da
ponta da mudança #1. As três medições deste repositório partem do mesmo ponto
de propósito: medir a troca de persistência contra uma árvore que já carrega a
mudança #1 tornaria os dois efeitos inseparáveis num diff só.

### A ressalva, escrita antes de o número existir

O plano registra, antes de qualquer execução, o que **não** seria descoberta:

> Espera-se `outsideInfraFilesChanged = 0` nos dois lados, e isso **não é
> descoberta** — é confirmação de que as duas foram construídas com porta de
> repositório, porque as duas mandam isso. O número que carrega informação é
> `infraFilesAdded` e `mappingLines`, onde se espera que o DDD pague mais. Se o
> número disser o contrário, publica-se o contrário.

Duas das três expectativas não sobreviveram. Elas estão abaixo como saíram.

### O driver é cru, e isso é uma escolha que muda o resultado

A persistência usa o driver `pg` **sem ORM**, nos dois lados. A razão é de
método e não de gosto: um ORM com decorator na entidade poria anotação de
persistência **dentro do domínio**, que é exatamente a violação de ignorância
de persistência que o DDD nomeia — e que a regra `ddd-no-orm-in-domain` já
proibia antes de existir uma linha de `02-ddd/domain/`. Com decorator, o lado
DDD teria de escolher entre violar a própria regra e inventar uma camada de
*entidades de persistência* separada do modelo; o lado Clean não teria esse
problema, e a comparação passaria a medir a escolha de biblioteca.

O driver cru evita isso nos dois lados **igualmente**. E ele muda o resultado
em relação a quem escolhesse TypeORM: com um ORM, `mappingLines` cairia dos
dois lados, e provavelmente cairia mais do lado da entidade anêmica, que é a
que um ORM mapeia sem esforço. O leitor tem direito de saber que este número
tem uma escolha dentro dele.

### Os números

| | Clean | DDD |
|---|---|---|
| Arquivos tocados, produção | `9` <!-- medicao:infraSwap.clean.filesTouched.production --> | `9` <!-- medicao:infraSwap.ddd.filesTouched.production --> |
| Arquivos tocados, teste | `2` <!-- medicao:infraSwap.clean.filesTouched.test --> | `3` <!-- medicao:infraSwap.ddd.filesTouched.test --> |
| Linhas acrescentadas | `741` <!-- medicao:infraSwap.clean.lines.added --> | `873` <!-- medicao:infraSwap.ddd.lines.added --> |
| Linhas removidas | `7` <!-- medicao:infraSwap.clean.lines.removed --> | `15` <!-- medicao:infraSwap.ddd.lines.removed --> |
| **Arquivos fora da infraestrutura** | `0` <!-- medicao:infraSwap.clean.outsideInfraFilesChanged --> | `3` <!-- medicao:infraSwap.ddd.outsideInfraFilesChanged --> |
| Arquivos de infraestrutura criados, produção | `6` <!-- medicao:infraSwap.clean.infraFilesAdded.production --> | `6` <!-- medicao:infraSwap.ddd.infraFilesAdded.production --> |
| Arquivos de infraestrutura criados, teste | `2` <!-- medicao:infraSwap.clean.infraFilesAdded.test --> | `2` <!-- medicao:infraSwap.ddd.infraFilesAdded.test --> |
| **Linhas de mapeamento** | `138` <!-- medicao:infraSwap.clean.mappingLines --> | `156` <!-- medicao:infraSwap.ddd.mappingLines --> |
| Linhas de mapeamento com comentário | `183` <!-- medicao:infraSwap.clean.mappingLinesIncludingComments --> | `214` <!-- medicao:infraSwap.ddd.mappingLinesIncludingComments --> |
| Linhas de esquema SQL | `18` <!-- medicao:infraSwap.clean.schemaLines --> | `24` <!-- medicao:infraSwap.ddd.schemaLines --> |
| Camada da raiz de composição | `infrastructure` <!-- medicao:infraSwap.clean.compositionRootLayer --> | `service` <!-- medicao:infraSwap.ddd.compositionRootLayer --> |

### 1. O zero esperado deu zero de um lado e três do outro

O lado Clean confirmou a previsão: `0` <!-- medicao:infraSwap.clean.outsideInfraFilesChanged -->
arquivos fora de `infrastructure/`. Como a ressalva diz, isso **não é
descoberta**.

O lado DDD deu `3` <!-- medicao:infraSwap.ddd.outsideInfraFilesChanged -->, e os
arquivos são
`02-ddd/domain/model/prescription-invariant.spec.ts, 02-ddd/domain/model/prescription.ts, 02-ddd/service/prescription-module.ts` <!-- medicao:infraSwap.ddd.outsideInfraFilePaths -->.
Os três têm causas distintas, e nenhuma delas é "o DDD absorve pior a troca":

1. **`prescription.ts`** ganhou `Prescription.reconstitute`. O construtor do
   agregado é privado e `issue` não serve de caminho de volta, porque
   **reconstituição não é criação**: `issue` exige um `PrescribingContext` e
   reavaliaria R1, R2, R4 e R7 contra o catálogo de **hoje**, de modo que uma
   receita aceita em março passaria a ser recusada ao ser **lida** em abril.
   Ela também não tem como devolver um agregado com `renewedFrom` preenchido.
   Esse custo é consequência direta da invariante na fronteira do agregado — a
   coisa que este lado do repositório tem a dizer que o outro não tem.
2. **`prescription-invariant.spec.ts`** teve a lista literal de fábricas
   estáticas ampliada de `['issue']` para `['issue', 'reconstitute']`. O guarda
   **disparou**, que é exatamente o que ele existia para fazer: o comentário
   dele, escrito na Task 3, previa o caso com estas palavras — "é o guarda
   contra o atalho que normalmente aparece na Task 5, quando alguém precisa
   reconstituir um agregado vindo do banco". A lista foi ampliada por uma
   entrada, de propósito, e não afrouxada para uma desigualdade.
3. **`prescription-module.ts`** mudou por **uma linha de fábrica**. A decisão de
   qual implementação usar mora na camada de apoio, para que a borda não passe a
   conhecer `pg`; mas alguém tem de chamar a fábrica, e nesta arquitetura a raiz
   de composição é a borda — `service` <!-- medicao:infraSwap.ddd.compositionRootLayer -->
   contra `infrastructure` <!-- medicao:infraSwap.clean.compositionRootLayer -->
   do outro lado. Isso é a taxonomia de camadas de Evans, em que infraestrutura
   é camada de **apoio**, e é a regra `ddd-service-is-the-edge` que a torna
   executável. Um leitor que ache que essa diferença de taxonomia deveria ser
   neutralizada na conta tem os nomes dos arquivos acima para fazer a própria.

### 2. `infraFilesAdded` empatou, e a expectativa dizia que não empataria

`6` <!-- medicao:infraSwap.clean.infraFilesAdded.production --> arquivos de
produção e `2` <!-- medicao:infraSwap.clean.infraFilesAdded.test --> de teste no
Clean, contra `6` <!-- medicao:infraSwap.ddd.infraFilesAdded.production --> e
`2` <!-- medicao:infraSwap.ddd.infraFilesAdded.test --> no DDD. O empate não é
acaso de arredondamento: os dois lados precisaram das mesmas seis peças — pool,
aplicador de esquema, esquema SQL, repositório, configuração e seleção —, porque
essas peças são sobre o **driver** e não sobre o modelo. O Clean acrescentou um
gerador de identidade separado, e o DDD acrescentou um arquivo de configuração
que o Clean já tinha; a diferença de modelagem move **onde** o trabalho fica,
não **quantos arquivos** ele ocupa.

### 3. `mappingLines` saiu como a expectativa dizia

`156` <!-- medicao:infraSwap.ddd.mappingLines --> contra
`138` <!-- medicao:infraSwap.clean.mappingLines -->, uma diferença de 13%. Ela
tem nome: o lado DDD grava, em cada item, a **cópia por valor** dos limites do
medicamento — princípio ativo, se é controlado, dose diária máxima, duração
máxima, unidade. São cinco colunas a mais no esquema
(`24` <!-- medicao:infraSwap.ddd.schemaLines --> linhas de SQL contra
`18` <!-- medicao:infraSwap.clean.schemaLines -->) e o ida-e-volta delas no
mapeamento. Isso é `PrescribedMedication`, a referência por valor entre
agregados: é o que mantém R3, R5 e a metade controlada de R6 respondíveis de
dentro do agregado sem recarregar o catálogo, e o que faz uma receita de ontem
continuar sendo o que foi prescrito ontem quando a dose máxima mudar amanhã.

**13% não é diferença material por nenhum critério pré-registrado.** O limiar do
lock fala de `layersTouched` e de `filesTouched.production`, e não de linhas de
mapeamento; aplicá-lo aqui seria inventar régua depois do número. O que se pode
dizer é o que está na tabela.

### O que esta medição não cobre, e é importante

- **Só a porta que escreve foi trocada.** `PrescriptionRepository` nos dois
  lados. Paciente, medicamento, prescritor e interação continuam lendo
  `fixtures/seed.json` em memória, porque são dado de **referência** — o
  controle metodológico compartilhado — e trocá-los por tabelas faria as duas
  implementações divergirem do seed sem acrescentar nada à comparação.
- **O custo de as duas mudanças se encontrarem não está nestes números, e
  existe.** `infraSwap` mede `baseline → measure/infra-swap/*`; a mudança #1
  mede `baseline → measure/change-1/*`. Nenhum dos dois diffs contém o trabalho
  de **persistir a autorização de segundo prescritor**, que só passou a ser
  necessário quando as duas branches foram mergeadas na `main`: duas colunas em
  cada esquema, o par de leitura e escrita nos dois repositórios, e dois casos
  de integração por lado. Está na história da `main`, fora das duas tags, e é
  declarado aqui em vez de escondido entre elas.
- **`mappingLines` não separa mapeamento essencial de verbosidade do autor.**
  Ele exclui linha em branco e linha de comentário — este repositório comenta
  muito, e contar comentário faria a métrica falar da prosa —, e publica
  `mappingLinesIncludingComments` ao lado para que o filtro possa ser medido em
  vez de acreditado. Quais arquivos contam como mapeamento é dado versionado em
  `medicao/pontos.json`, e não uma string enterrada num script.
- **Um spec de integração pulado é um lugar fácil de mentir.** Os dois specs de
  Postgres são pulados quando `REPOSITORY` não é `postgres`, e o skip é
  **declarado**: ele registra um caso pulado cujo nome diz o motivo e o comando
  para rodá-lo, e aparece na contagem do vitest. Quando a variável está setada,
  cada arquivo conta os casos que executou contra um pino literal e falha se
  executou menos — um arquivo que não registrasse caso nenhum reportaria zero
  falhas com cara de sucesso. E a metade que não precisa de banco — a escolha da
  implementação, incluindo a recusa de um `REPOSITORY` desconhecido — roda em
  **toda** execução da suíte.

## O que a calibração descobriu

Esta é a seção pela qual a mudança #1 existe. Calibrar é descobrir o que o
instrumento erra enquanto uma resposta errada ainda é barata.

### 1. O critério decisivo do limiar não podia disparar — por dois motivos independentes

O limiar trata `failuresOutsideTouchedLayers > 0` de um lado e `== 0` do outro
como **material e decisivo**. Nesta mudança ele era incapaz de discriminar, e
não por acaso:

- **A metade arquitetural é vacuamente zero.** A mudança atravessou as **quatro**
  camadas de cada lado, então o conjunto de camadas não tocadas é vazio —
  `medicao/results.json` publica isso como
  `change.open.<arch>.baselineSuiteReplay.untouchedLayers: []`. Não sobrou
  camada onde a falha pudesse aparecer. Um zero vacuoso tem exatamente a mesma
  cara de um zero informativo, e é por isso que a lista de camadas não tocadas
  passou a ser publicada ao lado do contador: sem ela, "nenhum dos dois quebrou
  teste fora das camadas tocadas" seria uma frase verdadeira e vazia.
- **A metade compartilhada é idêntica por construção.** Os
  `8` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInSharedSpecs -->
  testes quebrados em `conformance/` e `fixtures/` são os mesmos para os dois
  lados: a tabela de conformidade cresceu de 13 para
  `26` <!-- medicao:conformanceCases --> casos e os pinos antigos falharam. Um
  número igual nos dois lados nunca distingue os dois lados.

**O que a Task 6 tem de fazer com isso.** A restrição de pool do lacre exige que
cada candidata atravesse *no mínimo três* das quatro camadas. Se a sorteada
atravessar as quatro, o critério decisivo volta a ser vacuoso e o ADR precisa
dizer isso em vez de publicar o zero como achado. Se atravessar três, há
exatamente uma camada onde o sinal pode aparecer, e aí o zero significa alguma
coisa.

> **O QUE ACONTECEU, escrito depois:** a sorteada atravessou as **quatro**, e o
> critério decisivo foi vacuoso pela segunda vez. O ADR publica isso como achado
> de desenho — um pool cujas candidatas atravessam todas as camadas torna
> inoperante o critério que o próprio limiar chamou de decisivo — em vez de
> publicar o zero como se fosse resultado. A previsão feita aqui, antes do
> sorteio, é o que torna esse achado uma previsão confirmada e não uma desculpa.

### 2. O par `-w` deu o mesmo número dos dois lados, e isso é informação

`774` <!-- medicao:change.open.clean.lines.added --> contra
`774` <!-- medicao:change.open.clean.lines.addedIgnoringWhitespace --> no Clean, e
`831` <!-- medicao:change.open.ddd.lines.added --> contra
`831` <!-- medicao:change.open.ddd.lines.addedIgnoringWhitespace --> no DDD:
nenhuma linha desta mudança é reformatação. O par não é decoração — há uma
fixture em `medicao/fixtures/` em que os dois números divergem de propósito, e um
teste que a exercita —, mas nesta mudança ele não teve o que separar.

### 3. A tabela compartilhada só pode entrar com o segundo lado

Um caso de conformidade novo exige que as **duas** arquiteturas o satisfaçam. Ele
não pode entrar com a primeira, porque aí a segunda ficaria vermelha. A
consequência é uma assimetria real: **o primeiro lado é escrito contra o
requisito, e o segundo contra o requisito mais a tabela.** A contramedida do
plano é alternar a ordem entre as duas mudanças — a #1 começou pelo Clean, a #2
começa pelo DDD —, e nomear a assimetria é a outra metade da contramedida.

### 4. `isolation` e `baselineSeams` flutuam com a árvore de trabalho

Eles não são medidos contra uma tag: descrevem o repositório no momento em que
`yarn medir` rodou. Depois da mudança #1 eles descrevem a árvore pós-mudança, e
não o baseline. Isso é consistente — o artefato descreve o estado versionado
junto com ele — e significa que **esses números não são comparáveis entre
execuções feitas em pontos diferentes da história**. Os do baseline estão no
`results.json` do commit da tag `baseline`, que é onde um terceiro vai buscá-los.

### 5. O que o `baselineSuiteReplay` mediu de fato

As `10` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInTouchedLayers -->
e `14` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresInTouchedLayers -->
quebras em camada tocada vêm quase todas da mesma decisão de projeto, tomada
igual nos dois lados: o colaborador novo que carrega a regra R7 é **obrigatório**,
e não opcional com padrão. Um parâmetro opcional deixaria qualquer chamador
perder a regra em silêncio; o preço é que todo ponto de construção passa a
entregá-lo, inclusive os dos testes.

Isso quer dizer que esses dois números falam tanto de **estilo de teste** quanto
de arquitetura: quantos specs constroem o objeto de regras diretamente é escolha
de quem escreveu os testes. A diferença 10 contra 14 **não** deve ser lida como
"o DDD quebrou mais".

### 6. A mutação deliberada, e o que ela provou

A Task 4 inverteu R3 de propósito — `>` virou `>=` em
`Medication.exceedsMaxDuration` — num commit descartável, e rodou o replay contra
ele. Resultado: `failuresInTouchedLayers` do Clean subiu de 10 para 11, e a
quebra extra apareceu exatamente em
`01-clean/adapters/in-memory/in-memory-repositories.spec.ts` — a camada que
assere a fronteira de R3. Com o conjunto de camadas tocadas restrito a
`clean/entities`, o mesmo replay reportou **4** quebras em camadas não tocadas,
nomeando os arquivos de `adapters/` e de `usecases/`. O contador sabe ficar
vermelho; a mutação foi desfeita.

## O que não está medido

- **Tamanho não é dificuldade.** Dez linhas pensadas podem custar mais que
  duzentas mecânicas, e nenhum campo deste artefato sabe a diferença.
- **`arrangeStatements` é gamificável.** Um *builder* esconde setup num helper e
  derruba o número sem reduzir o trabalho. É por isso que ele nunca aparece
  sozinho, e por isso os dois specs de isolamento não têm builder nenhum:
  `12` <!-- medicao:isolation.clean.arrangeStatements --> statements de arranjo
  no Clean contra `12` <!-- medicao:isolation.ddd.arrangeStatements --> no DDD.
- **`importClosureModules` não distingue um módulo de 10 linhas de um de 300.**
  `16` <!-- medicao:isolation.clean.importClosureModules --> contra
  `21` <!-- medicao:isolation.ddd.importClosureModules -->.
- **`frameworkModulesInClosure` é binário na prática.** Zero nos dois lados
  (`0` <!-- medicao:isolation.clean.frameworkModulesInClosure --> e
  `0` <!-- medicao:isolation.ddd.frameworkModulesInClosure -->); ele não mede
  *quão perto* o framework chegou.
- **Superfície pública não é superfície usada.** Um tipo exportado que ninguém
  importa conta igual a um que todo mundo importa.
- **Contagem de regras de dependência entre arquiteturas não é comparável.** Os
  dois conjuntos codificam arquiteturas diferentes;
  `4` <!-- medicao:dependencyRule.clean.rulesDeclared --> regras de um lado e
  `4` <!-- medicao:dependencyRule.ddd.rulesDeclared --> do outro não dizem que
  são igualmente rígidos. O que se compara é "cada lado violou a sua própria
  regra declarada?" —
  `0` <!-- medicao:dependencyRule.clean.violations --> e
  `0` <!-- medicao:dependencyRule.ddd.violations --> — e "cada regra declarada
  tem fixture que a dispara?" —
  `4` <!-- medicao:dependencyRule.clean.rulesWithNegativeFixture --> e
  `4` <!-- medicao:dependencyRule.ddd.rulesWithNegativeFixture -->.
- **O guarda de prosa não pega afirmação qualitativa sem número.** "O Clean
  absorveu a mudança com mais naturalidade" não tem âncora possível e passa
  intacta. A mitigação é de redação: este texto evita adjetivo de desempenho e,
  onde ele for inevitável, a frase seguinte traz o número ancorado que o
  sustenta.
- **O `dependency-cruiser` não enxerga injeção por token, `import()` dinâmico
  calculado, nem duplicação de regra.** O contrapeso é a tabela de conformidade,
  que exercita o sistema **montado** pelo Nest.
- **`filesUnclassified` tem de ser 0 e é:**
  `0` <!-- medicao:dependencyRule.clean.filesUnclassified --> e
  `0` <!-- medicao:dependencyRule.ddd.filesUnclassified -->. Uma pasta nova que
  ninguém classificou não viola regra de dependência nenhuma, porque não é nada.

## As restrições que este repositório se impôs, e o que elas custam

- **A assinatura comum das duas fachadas é uma restrição imposta de fora.** Os
  dois lados expõem uma função comando-entra/resultado-sai para que a tabela de
  conformidade possa rodar contra as duas. É a restrição menos distorcida que
  existe — um interactor de Clean e um serviço de aplicação de DDD produzem
  naturalmente essa forma — e continua sendo uma restrição.
- **A tabela de conformidade é, ela própria, uma decisão de modelagem anterior às
  duas.** Ela define o que "o mesmo domínio" significa, e as duas arquiteturas a
  obedecem.
- **O `02-ddd` foi escrito por um agente proibido de ler o `01-clean`**, a partir
  do glossário e da tabela. Isso encolhe o viés de "um autor escreve os dois
  lados" e não o elimina: quem revisa, integra e commita os dois lados é a mesma
  pessoa, que leu ambos, e a escolha de qual agente recebe qual arquitetura
  também é dela.
- **n = 1 por arquitetura, um domínio, duas mudanças.** O ADR não pode dizer
  "Clean absorve mudança melhor que DDD". Pode dizer "nestas duas
  implementações, neste domínio, nestas duas mudanças, os números foram estes".
- **O lacre da mudança #2 não impede acomodação prévia.** O autor conhece as três
  candidatas. O contrapeso é a métrica `seamsUsedOnlyByTheDrawnChange` da
  Task 6, que é indício contado e não prova de intenção.

## A única falsificação que importa é externa

A tag `baseline` está no remoto justamente para isso:

```sh
git checkout baseline
# implemente docs/mudancas-lacradas/b.md — a sorteada — por conta própria
yarn medir
```

Compare os seus números com os publicados aqui. Se eles divergirem muito, o que
está sendo medido é fluência do autor, não arquitetura — e isso é um achado
sobre este repositório que só alguém de fora consegue produzir.

O sorteio também é reconferível por fora, e não só por quem clona:

```sh
curl https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/35125358
node medicao/verificar-assinatura.mjs   # e a assinatura, com BLS_FROM apontado
```

## Correções

Nenhuma até agora. Quando um número publicado se revelar errado, a correção é um
**commit novo** que altera o `results.json` e acrescenta aqui uma entrada datada
dizendo o que estava errado, como foi descoberto e o que mudou. Nunca uma edição
silenciosa da prosa.
