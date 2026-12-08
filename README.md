<div align="center">

<img src="assets/cover.jpg" alt="Flow CLI by Z9" width="100%">

# Flow CLI by Z9

**O Google Flow comandado pelo terminal e pelo seu agente de IA.**
Imagens, avatares UGC, animações, B-rolls e criativos completos na sua própria conta, com teto de créditos, QA e lote em fila.

[![CI](https://github.com/cybertronproductions/flow-cli-by-z9/actions/workflows/ci.yml/badge.svg)](https://github.com/cybertronproductions/flow-cli-by-z9/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/cybertronproductions/flow-cli-by-z9?label=release&color=8F1D3F)](https://github.com/cybertronproductions/flow-cli-by-z9/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c0c0c0)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Windows · macOS · Linux](https://img.shields.io/badge/os-Windows%20%7C%20macOS%20%7C%20Linux-555)](#instalação)

[Instalação](#instalação) · [Primeiro uso](#primeiro-uso) · [Com o seu agente](#com-o-seu-agente) · [Comandos](docs/comandos.md) · [Como funciona](docs/como-funciona.md) · [Problemas](docs/solucao-de-problemas.md) · [English](README.en.md)

</div>

---

## Por que existe

Produzir criativo no Google Flow na mão é clicar, esperar, baixar e renomear,
cena por cena. Com um agente de IA no meio, o risco muda: ele gasta crédito sem
você ver, perde a identidade do avatar entre cenas e diz "pronto" antes de o
vídeo existir.

A Flow CLI resolve as duas coisas:

- **Faz o trabalho mecânico.** Envia lotes, espera, baixa os originais byte a
  byte e grava um `manifest.json` com prompt, id e arquivo de cada mídia.
- **Põe trava onde dói.** Toda geração paga exige teto de créditos. Avatar
  recorrente exige character sheet aprovada. Nada é "aprovado" sem arquivo
  baixado e QA.

E vem com uma **skill de roteamento** que ensina qualquer agente a escolher o
menor fluxo que resolve o pedido, em vez de rodar o pipeline completo sempre.

## O que ela faz

| Você quer | Comando | Custo |
|---|---|---|
| Imagens em lote (Nano Banana) | `flow-z9 image-direct --prompts lista.json` | o que a tela do Flow mostrar (a CLI lê antes de enviar) |
| Vídeo com frame inicial e final por cena | `flow-z9 image-direct --kind video --max-credits N` | trava no teto que você passar |
| Conferir se cada vídeo pousou nos frames | `flow-z9 continuity-qa --redo` | só refaz o que errou |
| Lote grande sem babá | `flow-z9 fila add lote.txt` e `flow-z9 fila run` | o teto de cada item |
| Retomar um lote que caiu | `flow-z9 image-direct --collect-only` | zero (só baixa) |
| Subir referência, listar projetos e mídias | `flow-z9 upload`, `projects`, `media-list` | zero |
| Criativo DTC completo (copy, identidade, storyboard, cenas, B-roll) | `flow-z9 creative-prepare` e `creative-run` | trava por estágio, com piso de saldo |

Lista completa em [docs/comandos.md](docs/comandos.md).

## Requisitos

- Conta Google com acesso ao [Google Flow](https://flow.google.com) (os
  créditos são os da sua conta).
- **Node.js 22 ou mais novo** e **Git**.
- **Google Chrome**, Microsoft Edge, Chromium ou Brave.
- Windows 10/11, macOS ou Linux com interface gráfica (o primeiro login é numa
  janela).
- Flow em **português (pt-BR)**: a CLI abre o Chrome dedicado em pt-BR e lê os
  rótulos da tela nesse idioma.

## Instalação

### Um comando (Windows, macOS, Linux)

```bash
npm i -g github:cybertronproductions/flow-cli-by-z9#v2.2.0
flow-z9 setup
```

<details>
<summary>Windows: "a execução de scripts foi desabilitada"?</summary>

Rode uma vez no PowerShell (não precisa de administrador) e tente de novo:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned -Force
```

Falta Node ou Git? `winget install OpenJS.NodeJS.LTS Git.Git`, depois feche e
abra o terminal.
</details>

### Pelo ZIP (sem digitar comando)

1. Baixe o `flow-cli-by-z9-v2.2.0.zip` em [Releases](https://github.com/cybertronproductions/flow-cli-by-z9/releases/latest) e extraia.
2. **Windows:** dois cliques em `INSTALAR.cmd`. **macOS/Linux:** `bash instalar.sh`.

O instalador confere o Node, instala o comando `flow-z9`, roda o `setup` e abre
a janela de login. Depois disso a pasta do ZIP pode ser apagada.

### O que o `flow-z9 setup` faz

- copia a skill `flow-cli-by-z9` para `~/.agents/skills` e `~/.codex/skills`
  (com backup do que já existia em `~/.flow-z9/backups`);
- se o Claude Code estiver instalado, instala o plugin `flow-z9`
  (skill + `/flow-z9:ready` + `/flow-z9:fila` + agente supervisor da fila);
- grava a pasta instalada em `~/.flow-cli-by-z9.json` sem apagar o que já
  existe nele;
- roda o `flow-z9 doctor`.

## Primeiro uso

```bash
flow-z9 login            # uma vez: abre o Chrome dedicado; entre na sua conta Google
flow-z9 ready            # dia a dia: conta e créditos, sem gastar nada
flow-z9 headless-start   # opcional: o mesmo Chrome, sem janela
```

Primeira imagem:

```bash
flow-z9 image-direct --new-project --count 1 --aspect 9:16 \
  --prompt "retrato vertical de uma mulher de 30 anos tomando café numa cozinha clara, luz da manhã, foto de celular" \
  --out minha-primeira
```

A pasta `minha-primeira/` recebe o original e o `manifest.json`.

<table><tr>
<td width="220"><img src="assets/exemplo-9x16.jpg" alt="Imagem 9:16 gerada pela CLI" width="200"></td>
<td>

**Saída real**, gerada por este comando na v2.2.0:

```text
[CONFIG] 🍌 Nano Banana 2.1 crop_9_16 x1 | 0 créditos por envio, 0 no lote | teto 0
[p01] pronto em 18.3s (1 mídia)
[DONE] ok=1 falhas=0 recusados=0 créditos_gastos=0 total=38s
```

</td>
</tr></table>

## Com o seu agente

Depois do `setup`, o agente já tem a skill. Peça em linguagem normal.

| Agente | Como usar |
|---|---|
| **Claude Code** | O `setup` já instala o plugin. Sem ele, dentro do Claude Code: `/plugin marketplace add cybertronproductions/flow-cli-by-z9` e `/plugin install flow-z9@arsenal-z9`. Depois `/flow-z9:ready` para conferir a conta e peça: *"Use a skill flow-cli-by-z9 e gere 4 imagens 9:16 deste produto."* Lote grande: `/flow-z9:fila lote.txt`. |
| **Codex** | *"Use a skill flow-cli-by-z9. Primeiro identifique o que eu preciso gerar e escolha o menor fluxo suficiente."* |
| **Gemini CLI, Cursor e outros** | Abra o agente na pasta do projeto e diga: *"Leia o AGENTS.md da Flow CLI (rode `npm root -g` para achar a pasta `flow-cli-by-z9`) e siga a skill."* Qualquer agente que lê skills de `~/.agents/skills` já encontra a skill sozinho. |

Quer que o agente instale tudo? Cole isto nele:

```text
Instale a Flow CLI by Z9 para mim. Rode no terminal, um comando por vez:
npm i -g github:cybertronproductions/flow-cli-by-z9#v2.2.0
flow-z9 setup
Se faltar Node.js 22+ ou Git, instale antes (winget no Windows, brew no macOS, o gerenciador do sistema no Linux).
No fim, rode flow-z9 login e me avise para eu entrar na minha conta Google na janela que abrir.
```

## Regras que a CLI garante

- **Teto de créditos.** Geração paga sem `--max-credits` não sai. A CLI lê o
  custo na tela do Flow antes de clicar e para se o lote passar do teto.
- **Vídeo ambíguo não é reenviado.** Se não dá para provar que um vídeo não
  foi cobrado, ele vai para falha, não volta para a fila.
- **Character sheet antes do Flow.** Pessoa que aparece de novo exige sheet,
  criada fora do Flow (Codex/ChatGPT) e conferida contra a selfie.
- **Dois QAs, nunca um só.** `TECHNICAL_QA` (arquivo, duração, codec) e
  `VISUAL_QA` (rosto, produto, continuidade). Resposta do agente do Flow não
  prova que a mídia existe: a CLI baixa e confere.

## Limites honestos

- **A geração passa pela tela do Flow.** O Google exige uma verificação
  (reCAPTCHA) feita pela própria página. A CLI dirige o seu Chrome por CDP e
  **não** tenta burlar login, captcha, plano ou créditos. Apareceu
  verificação? Resolva na janela (`flow-z9 login`).
- **Depende da interface do Flow.** Quando o Google muda um botão, a CLI pode
  parar. Ela falha fechada, sem gastar crédito, e o erro lista o que a tela
  mostrou (`opcao_nao_achada`, `modelo_nao_achado`). Abra uma
  [issue](https://github.com/cybertronproductions/flow-cli-by-z9/issues/new/choose)
  com esse texto.
- **Uma geração por vez por Chrome.** Comandos que dirigem a tela usam aba
  própria. Para volume, use a `fila`.

## Atualizar e desinstalar

```bash
flow-z9 update           # instala a release mais nova e roda o setup de novo
flow-z9 setup --remove   # tira a skill, o plugin e o cli_home do config
npm rm -g flow-cli-by-z9
```

Login e mídias ficam em `~/.flow-z9` e não são apagados.

## Privacidade e segurança

- Nada sai do seu computador além do que o próprio Chrome manda para o Google.
  Não há servidor, telemetria nem token em arquivo: a sessão vive só no perfil
  do Chrome dedicado.
- **Nunca compartilhe a pasta `~/.flow-z9`.** Ela guarda o login do Chrome e
  as suas mídias.
- Achou uma falha de segurança? Veja [SECURITY.md](SECURITY.md).

## Contribuir

Issues e pull requests são bem-vindos. Leia o [CONTRIBUTING.md](CONTRIBUTING.md).
Os testes rodam offline, sem Chrome e sem conta: `npm ci && npm test`.

## Licença

[MIT](LICENSE) © Cyborg Z9.

Projeto independente, sem afiliação com o Google. "Google Flow" é marca do
Google LLC. Cada pessoa responde pelos créditos que consome e pelos direitos
sobre copy, rostos, vozes e produtos que envia.
