FROM node:24-alpine

WORKDIR /app

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn/releases ./.yarn/releases
# Instala dependencies + devDependencies de propósito. Os scripts `start:*`
# rodam o TypeScript direto, sem build: `@swc/core` (via
# `tools/swc-register.cjs`) é carregado no boot. Um `--production` aqui
# derrubaria o contêiner com "Cannot find module '@swc/core'".
RUN yarn install --immutable

COPY tsconfig.json ./
# tools/ carrega o require hook do swc usado por `start:clean` e `start:ddd`.
COPY tools ./tools
# fixtures/ é DADO DE RUNTIME, não de teste: os dois serviços leem
# `fixtures/seed.json` no boot (`seedFilePath()` no Clean, `SeedSource.load()`
# no DDD). Sem esta camada o contêiner morre no boot com ENOENT — e o build
# passa inteiro, verde, antes disso. "O build passou" não é prova de que o
# serviço responde.
COPY fixtures ./fixtures
# As duas arquiteturas inteiras. Os `.sql` versionados dentro de
# `*/infrastructure/postgres/` entram junto, e precisam entrar: o esquema é
# lido do disco na subida, pelo mesmo motivo e com o mesmo modo de falha que o
# seed.
COPY 01-clean ./01-clean
COPY 02-ddd ./02-ddd

CMD ["yarn", "start:clean"]
