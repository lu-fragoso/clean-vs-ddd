// A regra da dependência como CÓDIGO.
//
// A §6.4 do spec quer regra que quebra o build, não diagrama. `yarn lint:deps`
// roda esta configuração e sai com código 1 em qualquer violação — no CI, antes
// dos testes.
//
// ESTADO: as regras transversais estão aqui desde a Task 1, as quatro do Clean
// entraram na Task 2 e as quatro do DDD na Task 3 — onze no total. Em cada
// caso elas entraram ANTES do código das camadas, de propósito: a regra que
// nasce primeiro governa; a que nasce depois é descrição do que já aconteceu.
//
// O que esta verificação NÃO pega, escrito aqui e no README para que uma
// configuração verde não seja confundida com arquitetura correta:
//
//   1. Injeção por token. `@Inject('PRESCRIPTION_REPOSITORY')` deixa o grafo
//      impecável, e se o wiring em runtime estiver errado o depcruise não tem
//      como saber. É ponto cego por desenho da ferramenta, e é também o motivo
//      de a tabela de conformidade existir: ela exercita o sistema montado.
//   2. `import()` dinâmico com especificador calculado. Fora do alcance de
//      análise estática.
//   3. Duplicação. O domínio reimplementar uma regra que já existe na
//      infraestrutura passa verde, e é arguivelmente pior que o import que a
//      regra proíbe.
//   4. A própria regra estar fraca ou errada. Um conjunto que não proíbe nada
//      passa 100% e sempre vai passar. É a falha que este projeto já encontrou
//      quatro vezes, e a resposta é fixture negativa por regra com cobertura
//      assertada por contagem — Tasks 2 e 3.
//   5. Arquivo fora de qualquer camada. Ver `no-orphan-layers` abaixo.

// POR QUE `.spec.ts` ESTÁ FORA DO `from` DAS QUATRO REGRAS DO CLEAN, dito aqui
// em vez de escondido numa expressão regular.
//
// A Regra da Dependência governa o CÓDIGO DE PRODUÇÃO: é sobre o que o sistema
// montado conhece. Um teste de `entities/` que importa `vitest` não faz a
// camada de entidades conhecer o vitest em produção — o arquivo de teste não
// está no fecho de imports de `main.ts`. Pôr os specs sob a regra obrigaria a
// abrir uma exceção para o framework de teste, e uma exceção aberta na regra é
// pior que uma exceção declarada fora dela.
//
// O que um teste importa NÃO fica sem guarda: ele é MEDIDO, não proibido. Os
// campos `isolation.<arch>.importClosureModules`,
// `isolation.<arch>.frameworkModulesInClosure` e
// `isolation.<arch>.collaboratorDoublesRequired` contam exatamente isso, e o
// §6.3 do spec usa esse número como um dos três testes da comparação. Um spec
// de domínio que arrastasse o Nest apareceria como número maior, que é
// justamente o que se quer comparar entre as duas arquiteturas — e não como
// erro de lint num dos lados.

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    // ---------------------------------------------------------------------
    // 01-clean — a Regra da Dependência aponta para DENTRO.
    //
    // As quatro regras abaixo nasceram ANTES de `01-clean/` ter um arquivo
    // sequer, e isso é parte do método: a regra que nasce primeiro governa; a
    // que nasce depois é descrição do que já aconteceu. Cada uma tem uma
    // fixture negativa em `medicao/fixtures/depcruise/clean/<nome-da-regra>/`
    // que a dispara e NÃO dispara nenhuma outra, e `medicao/depcruise.spec.ts`
    // assere que o número de regras declaradas é igual ao número de regras com
    // fixture — uma regra nova sem fixture quebra a suíte.
    // ---------------------------------------------------------------------
    {
      // O centro dos círculos concêntricos. `entities/` não conhece NADA: nem
      // outra camada, nem pacote de `node_modules`. A única coisa que ela pode
      // importar além de si mesma é um builtin do Node (`node:`), e é por isso
      // que a condição é `dependencyTypesNot: ['core']` e não uma lista de
      // nomes de pacote — uma lista de nomes proíbe o que o autor lembrou de
      // escrever; `dependencyTypesNot` proíbe o que ainda não foi inventado.
      name: 'clean-entities-are-pure',
      comment:
        'entities/ is the centre of the circles: it may import other entities and node: builtins, ' +
        'and nothing else — no other layer, no package from node_modules. ' +
        'Enterprise business rules that know a package know its release calendar too.',
      severity: 'error',
      from: { path: '^01-clean/entities/', pathNot: '\\.spec\\.ts$' },
      to: {
        pathNot: '^01-clean/entities/',
        dependencyTypesNot: ['core'],
      },
    },
    {
      // Os casos de uso orquestram o domínio e declaram as *ports*. Eles podem
      // olhar para dentro (`entities/`) e nunca para fora. `main.ts` entra na
      // lista porque o classificador de camadas o trata como infraestrutura —
      // ver `medicao/metrics/layers.ts`, que é a fonte única dessa pergunta.
      name: 'clean-usecases-inward',
      comment:
        'usecases/ may look inward at entities/ and must not reach outward to adapters/ or infrastructure/. ' +
        'A use case that knows its adapter has stopped being a use case.',
      severity: 'error',
      from: { path: '^01-clean/usecases/', pathNot: '\\.spec\\.ts$' },
      to: { path: ['^01-clean/(adapters|infrastructure)/', '^01-clean/main\\.ts$'] },
    },
    {
      // O anel dos adaptadores converte entre o formato do mundo e o formato
      // dos casos de uso. Ele pode conhecer casos de uso e entidades; não pode
      // conhecer o anel que o instancia.
      name: 'clean-adapters-inward',
      comment:
        'adapters/ may look inward at usecases/ and entities/ and must not reach outward to infrastructure/. ' +
        'The ring that converts formats must not know the ring that wires it up.',
      severity: 'error',
      from: { path: '^01-clean/adapters/', pathNot: '\\.spec\\.ts$' },
      to: { path: ['^01-clean/infrastructure/', '^01-clean/main\\.ts$'] },
    },
    {
      // Redundante com `clean-entities-are-pure` para `entities/` e NÃO
      // redundante para `usecases/`, que pode importar pacotes em geral (uma
      // biblioteca de datas, por exemplo) e não pode importar o framework.
      //
      // As duas formas do alvo existem porque o especificador pode ou não
      // resolver: quando resolve, o caminho é `.../node_modules/@nestjs/...`;
      // quando não resolve — e é o caso nas fixtures negativas, cruzadas a
      // partir de um diretório sem `node_modules` próprio —, o que sobra é o
      // nome cru do pacote. Uma regra que só cobrisse a primeira forma passaria
      // verde exatamente na fixture que existe para derrubá-la.
      name: 'clean-no-framework-inside',
      comment:
        'entities/ and usecases/ must not import @nestjs/*, express or pg. ' +
        'The framework lives at the edge, in infrastructure/, and the inner rings are testable without it.',
      severity: 'error',
      from: { path: '^01-clean/(entities|usecases)/', pathNot: '\\.spec\\.ts$' },
      to: {
        path: [
          '(^|/)node_modules/(@nestjs|express|pg)(/|$)',
          '^(@nestjs|express|pg)(/|$)',
        ],
      },
    },

    // ---------------------------------------------------------------------
    // 02-ddd — o domínio é IGNORANTE de persistência e de infraestrutura.
    //
    // As quatro regras abaixo nasceram antes de `02-ddd/` ter um arquivo, pelo
    // mesmo motivo que as do Clean: a regra que nasce primeiro governa.
    //
    // A DIREÇÃO AQUI NÃO É A MESMA DO CLEAN, e isso é a arquitetura falando e
    // não um descuido. No Clean os anéis são concêntricos e `infrastructure/`
    // é o anel de fora. Na arquitetura em camadas de Evans — que é a que o
    // material do Módulo 2 · Unidade 2 ensina e a que o `linguagem-ubiqua.md`
    // mapeia —, a infraestrutura é a camada de APOIO: as de cima podem usá-la,
    // e ela não pode conhecer nenhuma delas. Por isso a regra se chama
    // `ddd-service-is-the-edge` e proíbe `infrastructure/` → `service/`, e não
    // o contrário. A ordem efetiva é:
    //
    //     domain/  ←  application/  ←  infrastructure/  ←  service/  ←  main.ts
    //
    // e é ela que põe o módulo do Nest em `service/`: o módulo precisa
    // conhecer o controller, os serviços de aplicação e os repositórios
    // concretos ao mesmo tempo, e `service/` é a única camada autorizada a
    // conhecer os três.
    // ---------------------------------------------------------------------
    {
      // O modelo não conhece NADA: nem outra camada, nem pacote de
      // `node_modules`. É a "ignorância de persistência" que o DDD nomeia,
      // escrita como condição verificável em vez de intenção.
      //
      // `dependencyTypesNot: ['core']` e não uma lista de nomes de pacote,
      // pelo mesmo motivo do lado Clean: uma lista proíbe o que o autor
      // lembrou de escrever.
      name: 'ddd-domain-is-ignorant',
      comment:
        'domain/ may import other domain files and node: builtins, and nothing else — ' +
        'not application/, not service/, not infrastructure/, no package from node_modules. ' +
        'A model that knows how it is stored has stopped being persistence-ignorant.',
      severity: 'error',
      from: { path: '^02-ddd/domain/', pathNot: '\\.spec\\.ts$' },
      to: {
        pathNot: '^02-ddd/domain/',
        dependencyTypesNot: ['core'],
      },
    },
    {
      // Os serviços de aplicação orquestram o modelo e dependem das interfaces
      // de repositório que moram no DOMÍNIO. Eles podem olhar para dentro e
      // nunca para fora: um serviço de aplicação que conhece o repositório
      // concreto perdeu a razão de a interface existir.
      name: 'ddd-application-boundaries',
      comment:
        'application/ may look inward at domain/ and must not reach outward to service/ or infrastructure/. ' +
        'The repository interfaces it depends on live in the domain; the implementations are injected by token.',
      severity: 'error',
      from: { path: '^02-ddd/application/', pathNot: '\\.spec\\.ts$' },
      to: { path: ['^02-ddd/(service|infrastructure)/', '^02-ddd/main\\.ts$'] },
    },
    {
      // `service/` é a BORDA — o nome que o material da disciplina dá à camada
      // de entrada. A infraestrutura é camada de apoio e não pode alcançá-la:
      // um repositório que conhece o controller amarra a persistência ao
      // protocolo pelo qual ela foi pedida.
      //
      // `main.ts` entra no alvo pelo mesmo motivo do lado Clean, e NÃO entra
      // na origem: ele é a raiz de composição, e é dele que o Nest sobe o
      // módulo que mora em `service/`.
      name: 'ddd-service-is-the-edge',
      comment:
        'infrastructure/ is a supporting layer and must not reach up to service/. ' +
        'A repository that knows the controller ties persistence to the protocol that asked for it.',
      severity: 'error',
      from: { path: '^02-ddd/infrastructure/', pathNot: '\\.spec\\.ts$' },
      to: { path: ['^02-ddd/service/', '^02-ddd/main\\.ts$'] },
    },
    {
      // O nome vem da tabela do plano e o ALCANCE é `domain/` + `application/`,
      // dito aqui por extenso porque nome e alcance têm de ser conferíveis um
      // contra o outro.
      //
      // Para `domain/` esta regra é redundante com `ddd-domain-is-ignorant` —
      // e para `application/` não é: a camada de aplicação pode importar um
      // pacote qualquer (uma biblioteca de datas, por exemplo) e é justamente
      // onde um `@Injectable()` entraria sem ninguém notar. Fechar só o
      // `domain/` deixaria o buraco aberto exatamente onde ele costuma abrir.
      //
      // As duas formas do alvo existem porque o especificador pode ou não
      // resolver — ver a nota gêmea em `clean-no-framework-inside`.
      name: 'ddd-no-orm-in-domain',
      comment:
        'domain/ and application/ must not import pg or @nestjs/*. ' +
        'An ORM decorator on an entity is persistence annotation inside the model, which is the ' +
        'violation DDD names; a Nest decorator on an application service is the same mistake one layer out.',
      severity: 'error',
      from: { path: '^02-ddd/(domain|application)/', pathNot: '\\.spec\\.ts$' },
      to: {
        path: [
          '(^|/)node_modules/(@nestjs|pg)(/|$)',
          '^(@nestjs|pg)(/|$)',
        ],
      },
    },

    // ---------------------------------------------------------------------
    // Regras transversais — valem para as duas arquiteturas.
    // ---------------------------------------------------------------------
    {
      // As duas arquiteturas não compartilham UMA LINHA de código. O que elas
      // compartilham é dado: `fixtures/seed.json` e `fixtures/conformance.json`.
      // Esta regra é a forma executável dessa decisão — e ela prova ausência de
      // DEPENDÊNCIA, não ausência de influência. A disciplina de escrever o
      // `02-ddd` sem reler o `01-clean` continua sendo disciplina.
      name: 'no-cross-architecture',
      comment:
        '01-clean and 02-ddd must not know about each other, in either direction. ' +
        'A shared domain folder would delete exactly the contribution each approach has to make.',
      severity: 'error',
      from: { path: '^(01-clean|02-ddd)/' },
      to: {
        path: '^(01-clean|02-ddd)/',
        // "O outro lado": o alvo está sob uma raiz de arquitetura diferente da
        // do arquivo de origem.
        pathNot: ['^$1/'],
      },
    },
    {
      // `conformance/` é o controle metodológico: ele pode importar as duas
      // fachadas, e nada pode importar ele. Se uma arquitetura passasse a
      // depender do runner da conformidade, a tabela deixaria de ser um
      // controle externo e viraria parte do que ela deveria estar medindo.
      name: 'nothing-imports-conformance',
      comment:
        'conformance/ may import both facades; nothing may import conformance/. ' +
        'It is the methodological control, and a control that the measured thing depends on is not a control.',
      severity: 'error',
      from: { pathNot: '^conformance/' },
      to: { path: '^conformance/' },
    },
    {
      // Uma pasta nova que ninguém classificou não viola nada porque não é
      // nada. Esta regra pega o caso em que o arquivo órfão TEM dependência ou
      // é dependência de alguém.
      //
      // Ela é, por construção, incompleta: um arquivo órfão sem nenhuma aresta
      // no grafo não aparece em regra nenhuma do depcruise, que é uma
      // ferramenta sobre dependências. O guarda completo é o campo
      // `dependencyRule.<arch>.filesUnclassified` do medidor, assertado em 0 e
      // com falha construída em `medicao/medicao.spec.ts`. As duas coisas
      // juntas fecham o buraco; nenhuma delas sozinha fecha.
      name: 'no-orphan-layers',
      comment:
        'Every file under 01-clean/ or 02-ddd/ must live in exactly one declared layer. ' +
        'A folder that is no layer violates no dependency rule, which is the point of this guard.',
      severity: 'error',
      from: {
        path: '^(01-clean|02-ddd)/',
        pathNot: [
          '^01-clean/(entities|usecases|adapters|infrastructure)/',
          '^01-clean/main\.ts$',
          '^02-ddd/(domain|application|service|infrastructure)/',
          '^02-ddd/main\.ts$',
        ],
      },
      to: {},
    },
  ],

  options: {
    // IMPORTS APENAS DE TIPO CONTAM COMO VIOLAÇÃO, e isto é deliberado.
    //
    // A regra de dependência é sobre CONHECIMENTO, não sobre código emitido. Um
    // arquivo de domínio que importa um `type` da infraestrutura conhece a
    // infraestrutura — conhece o nome dela, a forma dos dados dela e quando ela
    // muda —, mesmo que o JavaScript final não mostre nada. É um ponto em que
    // gente razoável discorda, e por isso está escrito aqui em vez de embutido.
    //
    // `tsPreCompilationDeps` é o que faz o depcruise ler as declarações de tipo
    // antes de o TypeScript as apagar. Ele usa o compilador `typescript`
    // instalado neste projeto; a Task 1 verificou que isso funciona sob a
    // versão 7.1.2 e que o `type-only` aparece no grafo.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },

    // `doNotFollow` e NÃO `exclude` para `node_modules`, e a diferença entre
    // os dois é a diferença entre uma regra que funciona e uma que é
    // decoração.
    //
    // `doNotFollow` deixa o pacote NO GRAFO como folha e não entra nele;
    // `exclude` apaga o pacote do grafo inteiro. A Task 2 descobriu isto do
    // jeito certo — construindo a fixture que deveria ficar vermelha e vendo-a
    // ficar verde: com `node_modules` em `exclude`, o import de
    // `@nestjs/common` simplesmente não existia no resultado, e
    // `clean-no-framework-inside` passava 100% e ia passar para sempre. É
    // literalmente o ponto cego nº 4 da lista acima, encontrado dentro da
    // própria configuração que o descreve.
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: [
        '^\.yarn/',
        '^\.git/',
        // As fixtures negativas violam as regras de propósito: é essa a função
        // delas. Elas são cruzadas por um spec dedicado, com a configuração
        // apontada para uma de cada vez, e não pelo `yarn lint:deps` geral —
        // senão o lint ficaria permanentemente vermelho e seria desligado.
        '^medicao/fixtures/depcruise/',
      ],
    },

    reporterOptions: {
      // `minify: false` porque este relatório vira ARTEFATO VERSIONADO em
      // `medicao/grafo/<arch>.mmd`, guardado por `git diff --exit-code`. O
      // mermaid minificado é uma linha comprida: qualquer aresta nova vira um
      // diff ilegível, e um diff que ninguém lê é um guarda que ninguém
      // confere.
      //
      // O COLAPSO em nível de pasta não mora aqui: ele é opção de execução
      // (`--collapse`), passada pelo script `yarn graph`. Pôr colapso na
      // configuração afetaria também o `yarn lint:deps`, e uma regra de
      // dependência avaliada sobre pastas colapsadas deixaria de ver
      // exatamente os imports que ela existe para proibir.
      mermaid: { minify: false },
    },
  },
}
