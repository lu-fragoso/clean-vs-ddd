// A regra da dependência como CÓDIGO.
//
// A §6.4 do spec quer regra que quebra o build, não diagrama. `yarn lint:deps`
// roda esta configuração e sai com código 1 em qualquer violação — no CI, antes
// dos testes.
//
// ESTADO: as regras transversais estão aqui desde a Task 1. As regras das duas
// arquiteturas entram junto com elas — as do Clean na Task 2, as do DDD na
// Task 3 —, e entram ANTES do código das camadas, de propósito: a regra que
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

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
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

    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: [
        'node_modules',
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
