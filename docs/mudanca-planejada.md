# A mudança planejada — mudança #1, de calibração

A mudança, literal como está na §6.2 do spec e no `README.md` deste
repositório:

> Medicamento controlado passa a exigir autorização de um segundo prescritor
> quando a duração ultrapassa 30 dias.

Escolhida por atravessar regra de domínio, novo dado persistido, nova
entidade, novo endpoint e autorização. Mudança que toca uma camada só não
diferencia arquitetura nenhuma.

## O envelope desta mudança já está aberto, e dizer isso é o ponto

A §6.2 manda escrever a mudança aqui e commitá-la antes de qualquer linha das
duas implementações, usando o `git log` como prova. O mecanismo está certo
contra **uma** ameaça e é cego contra **outra**, e as duas precisam de nome:

- **Ameaça A — a mudança ser reescrita depois dos fatos.** O autor implementa,
  vê qual lado sofreu e ajusta o texto da mudança para o resultado ficar mais
  limpo. O commit-antes resolve isso por inteiro, e qualquer leitor confere
  com `git log --reverse`.
- **Ameaça B — as implementações serem construídas para acomodar a mudança.**
  O commit-antes não faz nada contra esta. E no caso desta mudança
  especificamente, o envelope **já estava aberto antes de este arquivo
  existir**: ela está publicada no `README.md` do repositório desde o primeiro
  commit, está na §6.2 do spec e está no plano de implementação. Não há como
  fechá-lo. Fingir o contrário seria exatamente a classe de erro que este
  repositório existe para medir.

## O que esta mudança é, então

**É a mudança de calibração.** Ela existe para validar o instrumento, não para
carregar a conclusão. Implementada nos dois lados na Task 4, ela exercita:

- o medidor de diff entre tags (`filesTouched`, `lines`, `layersTouched`);
- o classificador de camadas, nas duas arquiteturas ao mesmo tempo;
- o replay da suíte do `baseline` sobre a árvore pós-mudança, incluindo a
  mutação deliberada que prova que o replay acusa falha quando deve;
- o guarda de prosa, que é onde o primeiro número vai parar no texto.

Os números dela entram em `medicao/results.json` sob `change.open`, marcados
com `contaminated: true` e com o motivo escrito no próprio arquivo. Eles são
publicáveis e são comparáveis entre as duas arquiteturas — o que eles **não**
são é evidência limpa sobre custo de mudança, porque as duas implementações
foram escritas por alguém que conhecia esta mudança.

## Onde a conclusão do repositório se apoia

Na **mudança #2**, não nesta. A #2 é um de três textos escritos fora do
repositório antes de qualquer linha de implementação, lacrados por `sha256` em
[`mudancas-lacradas.lock`](./mudancas-lacradas.lock) — que é o primeiro commit
deste repositório depois do `README.md` — e sorteados na Task 6 por uma rodada
da rede drand que não existia quando o lacre foi feito.

O ADR fala de custo de mudança a partir da #2. A #1 aparece lá como o que ela
é: a régua sendo aferida antes de medir.

## O que a mudança #1 significa no modelo

Registrado aqui para que a Task 4 não precise reinterpretar o requisito:

- **Regra de domínio nova**, com código de erro em inglês:
  `SECOND_PRESCRIBER_AUTHORIZATION_REQUIRED`. Dispara quando um item de
  medicamento **controlado** tem `durationDays` **maior que** 30 e a
  prescrição não traz a autorização correspondente.
- **Fronteira**: 30 dias exatos **não** exige autorização; 31 exige. "Ultrapassa
  30" é maior que 30, não maior ou igual.
- **Entidade/conceito novo**: a autorização de um segundo prescritor, com o
  `practitionerId` de quem autoriza e a data da autorização — data que entra
  como **parâmetro do comando**, nunca lida do relógio.
- **Quem autoriza não pode ser quem prescreve.** Um segundo prescritor que é o
  mesmo prescritor não é um segundo prescritor.
- **Dado persistido novo**: a autorização, associada à prescrição.
- **Endpoint novo** na borda REST, fino como os demais.
- **"Autorização" aqui é conceito de domínio**, não authn/authz de
  infraestrutura. Autenticação de verdade está fora de escopo (§6.7 e §7.5) e
  vai para o `hospital-integration`.
