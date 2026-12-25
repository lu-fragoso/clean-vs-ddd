import { defineConfig } from 'vitest/config'
import swc from 'unplugin-swc'
// fonte única das opções de parser/transform do swc, compartilhada com
// tools/swc-register.cjs — ver aquele arquivo para o porquê.
import jsc from './tools/swc-options.cjs'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/*.spec.ts'],
    // As fixtures negativas do depcruise contêm imports que violam a regra de
    // dependência de propósito. Não são testes e não devem ser coletadas.
    exclude: ['**/node_modules/**', 'medicao/fixtures/depcruise/**'],
    // O medidor monta repositórios git sintéticos em diretório temporário e
    // roda `git` de verdade contra eles. É mais lento que um teste de unidade
    // puro e o padrão de 5 s não dá folga num Windows frio.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc,
    }),
  ],
})
