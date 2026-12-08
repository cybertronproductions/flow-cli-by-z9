# Solução de problemas

Primeiro passo, sempre: `flow-z9 doctor`. Ele confere Node, navegador,
Playwright, porta CDP e pastas, e diz o que falta.

## Instalação

| Sintoma | Causa | Solução |
|---|---|---|
| `a execução de scripts foi desabilitada neste sistema` (Windows) | Política do PowerShell | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force` e abra o terminal de novo. |
| `flow-z9: command not found` / `não é reconhecido` | A pasta global do npm não está no PATH | Feche e abra o terminal. Persistiu: `npm prefix -g` e adicione essa pasta (ou `.../bin`) ao PATH. |
| `npm ERR! code ENOENT ... git` | Git não instalado | `winget install Git.Git` · `brew install git` · `sudo apt install git`. |
| `EACCES` no `npm i -g` (macOS/Linux) | npm global em pasta do sistema | Use um gerenciador de versões (nvm, fnm, Volta) ou `npm config set prefix ~/.npm-global`. Não use `sudo npm`. |
| Node abaixo de 22 | Versão antiga | Instale o Node 22 LTS ou mais novo. `node -v` precisa mostrar `v22` ou mais. |
| Plugin do Claude Code não instalou | `claude` fora do PATH no momento do setup | `claude plugin marketplace add "$(npm root -g)/flow-cli-by-z9"` e `claude plugin install flow-z9@arsenal-z9`. |

## Navegador e login

| Erro | O que significa | Solução |
|---|---|---|
| `No supported browser found` | Não achou Chrome, Edge, Chromium nem Brave | Instale o Chrome ou defina `FLOW_CHROME_PATH` com o caminho do executável. |
| `BROWSER_REQUIRED` | O Chrome dedicado está fechado | `flow-z9 ready` (ou `headless-start`). |
| `AUTH_REQUIRED` | O perfil dedicado não está logado no Flow | `flow-z9 login`, entre na conta na janela e rode de novo. |
| `BROWSER_HUNG` | Uma aba do Flow travou e a auto-cura não resolveu | Feche só aquela aba (ou o processo dela). Não precisa reiniciar o Chrome. |
| Porta 9232 ocupada | Outro programa usa a porta | `FLOW_CDP_PORT=9333 flow-z9 ready` (use a mesma variável nos próximos comandos). |
| Linux sem tela | Sem interface gráfica para o primeiro login | Faça o `login` numa sessão com tela (ou VNC). Depois `headless-start` funciona sem janela. |

## Geração

| Erro | O que significa | Solução |
|---|---|---|
| `credit_cap` | O lote custa mais que o `--max-credits` | Suba o teto conscientemente ou divida o lote. Nada foi enviado. |
| `ui_language` | O Flow está em outro idioma | Deixe a conta/Flow em português (pt-BR). |
| `opcao_nao_achada` / `modelo_nao_achado` | A tela do Flow mudou ou o nome do modelo está diferente | Confira o nome exato no menu do Flow. Se a tela mudou, abra uma issue colando a mensagem inteira (ela lista as opções vistas). |
| `aspect_nao_aplicado` | A proporção pedida não pegou | O modelo pode não oferecer essa proporção. Nada foi enviado. |
| `frame_not_applied` / `ref_not_in_picker` | O frame ou a referência não entrou na caixa | Confira o `media_id` com `flow-z9 media-list`; a mídia precisa estar no mesmo projeto. |
| `prompt_mismatch` | O texto na caixa ficou diferente do prompt | A CLI não envia texto alterado. Rode de novo; persistindo, abra uma issue. |
| `recusado pelo Flow` | Filtro de conteúdo removeu a mídia depois do aceite | Não é cobrado. Mude o prompt; o mesmo texto cai de novo. |
| Lote parado em "gerando" depois de uma queda | A CLI caiu no meio | `flow-z9 image-direct ... --collect-only` ou `flow-z9 fila resgatar`. Nunca gere de novo antes de coletar. |

## Ainda travado?

Abra uma [issue](https://github.com/cybertronproductions/flow-cli-by-z9/issues/new/choose)
com: sistema, `node -v`, `flow-z9 --version`, a saída do `flow-z9 doctor` e a
mensagem de erro inteira. **Não cole** cookies, conteúdo de `~/.flow-z9` nem
prints com o seu e-mail.
