# Como contribuir

Obrigado por querer melhorar a Flow CLI. Issues e pull requests são bem-vindos.

## Ambiente

```bash
git clone https://github.com/cybertronproductions/flow-cli-by-z9.git
cd flow-cli-by-z9
npm ci
npm test          # offline: sem navegador, sem conta, sem crédito
npm link          # opcional: usa a sua cópia como comando flow-z9
```

Requer Node.js 22+ (veja `.nvmrc`).

## Antes do pull request

- `npm test` verde. O CI roda em Windows, macOS e Linux, com Node 22 e 24.
- Mudança de comportamento tem teste em `tests/`. Os testes não podem abrir
  navegador nem depender de conta (use `FLOW_CDP_URL=http://127.0.0.1:9`).
- Mudança visível ao usuário entra no `CHANGELOG.md`, na seção da próxima
  versão.
- Nada de dado pessoal: e-mail, caminho da sua máquina, id real de projeto ou
  mídia, cookies. O `tests/guard-smoke.js` barra os casos mais comuns.

## Quando a tela do Flow muda

É a causa mais comum de quebra. Abra uma issue com a mensagem de erro inteira
(`opcao_nao_achada`, `modelo_nao_achado`… listam o que a tela mostrou). Na
correção, aceite o rótulo novo **e** o antigo, e confira o resultado antes de
gastar crédito, como em `scripts/image-direct.js`.

## Regras do projeto

- Toda geração paga respeita `--max-credits`. Nenhuma mudança pode enviar sem
  teto ou reenviar um pedido ambíguo.
- Nada de contornar reCAPTCHA, login ou limites do Google.
- Mensagens para o usuário em português simples.

## Versões

[Versionamento Semântico](https://semver.org/lang/pt-BR/). Para lançar: suba a
versão em `package.json` e `.claude-plugin/plugin.json`, atualize o
`CHANGELOG.md` e crie a tag `vX.Y.Z`. O workflow de release gera o ZIP e
publica a release.
