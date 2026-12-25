# A medição

> **Esta medição está contaminada por desenho, e existe para calibrar o
> instrumento.** A mudança #1 — a da §6.2 do spec — está publicada no
> `README.md` deste repositório desde o primeiro commit, está no spec e está no
> plano de implementação. As duas arquiteturas foram escritas por quem a
> conhecia. Nada desfaz isso, e fingir o contrário seria a versão metodológica
> do erro que este repositório existe para medir. Os números abaixo validam o
> medidor; a conclusão do repositório se apoia na **mudança #2**, sorteada na
> Task 6 por uma rodada da rede drand que não existia quando o lacre foi feito.

## A conclusão, em três linhas

Contra o limiar escrito em `docs/mudancas-lacradas.lock` **antes de qualquer
número existir**, a diferença entre as duas arquiteturas ao absorver a mudança
#1 é **indistinguível ao ruído de estilo de um autor só**.

As duas atravessaram `4` <!-- medicao:change.open.clean.layersTouchedCount -->
e `4` <!-- medicao:change.open.ddd.layersTouchedCount --> camadas; o Clean tocou
`19` <!-- medicao:change.open.clean.filesTouched.production --> arquivos de
produção contra `17` <!-- medicao:change.open.ddd.filesTouched.production --> do
DDD, razão de 1,12× — abaixo do 1,5× que o limiar chama de material.

Nenhum dos dois lados derrubou um teste numa camada da própria arquitetura que
ele não tivesse tocado:
`0` <!-- medicao:change.open.clean.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture -->
e `0` <!-- medicao:change.open.ddd.baselineSuiteReplay.failuresInUntouchedLayersOfTheSameArchitecture -->.
**E esse zero não quer dizer nada** — ver "O que a calibração descobriu",
abaixo, que é a seção mais útil deste arquivo.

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
depois de medir quebra o guarda do CI em vez de mudar um número em silêncio. A
mudança #1 foi medida de
`f82e489d24761e4040f25f3d8050529b859880fa` <!-- medicao:change.open.from.commit -->
até as duas pontas de cada lado.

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
`18` <!-- medicao:conformanceCases --> casos, e as falhas são classificadas por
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
  `18` <!-- medicao:conformanceCases --> casos e os pinos antigos falharam. Um
  número igual nos dois lados nunca distingue os dois lados.

**O que a Task 6 tem de fazer com isso.** A restrição de pool do lacre exige que
cada candidata atravesse *no mínimo três* das quatro camadas. Se a sorteada
atravessar as quatro, o critério decisivo volta a ser vacuoso e o ADR precisa
dizer isso em vez de publicar o zero como achado. Se atravessar três, há
exatamente uma camada onde o sinal pode aparecer, e aí o zero significa alguma
coisa.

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
  `11` <!-- medicao:isolation.clean.arrangeStatements --> statements de arranjo
  no Clean contra `10` <!-- medicao:isolation.ddd.arrangeStatements --> no DDD.
- **`importClosureModules` não distingue um módulo de 10 linhas de um de 300.**
  `14` <!-- medicao:isolation.clean.importClosureModules --> contra
  `19` <!-- medicao:isolation.ddd.importClosureModules -->.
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
# implemente a mudança de docs/mudanca-planejada.md por conta própria
yarn medir
```

Compare os seus números com os publicados aqui. Se eles divergirem muito, o que
está sendo medido é fluência do autor, não arquitetura — e isso é um achado
sobre este repositório que só alguém de fora consegue produzir.

## Correções

Nenhuma até agora. Quando um número publicado se revelar errado, a correção é um
**commit novo** que altera o `results.json` e acrescenta aqui uma entrada datada
dizendo o que estava errado, como foi descoberto e o que mudou. Nunca uma edição
silenciosa da prosa.
