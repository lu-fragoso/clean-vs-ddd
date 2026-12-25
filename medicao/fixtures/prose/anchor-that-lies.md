# Fixture negativa do guarda de prosa — a âncora que mente

Este arquivo **não** é documentação do repositório. Ele existe para que
`medicao/prose-guard.spec.ts` tenha uma falha **construída**, e não imaginada.

Um guarda sem falha construída é decoração, e este projeto já publicou um
guarda que continuou verde depois que o comportamento guardado foi apagado.

O número abaixo está deliberadamente errado: o artefato diz outro valor.

O Clean tocou `9999` <!-- medicao:change.open.clean.filesTouched.production -->
arquivos de produção.

E a linha abaixo aponta para um campo que **não existe** no `results.json`, que
é o segundo modo de falha: campo renomeado sem atualizar a prosa.

O DDD tocou `3` <!-- medicao:change.open.ddd.filesTouchedThatNeverExisted -->
camadas.
