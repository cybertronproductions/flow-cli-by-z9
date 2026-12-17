# Histórico de versões

Todas as mudanças relevantes ficam aqui. O formato segue o
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e as versões seguem o
[Versionamento Semântico](https://semver.org/lang/pt-BR/).

## 2.3.0 — 2026-12-17

Correção urgente para a tela nova do Flow, que entrou no ar em 17/12/2026.

- Corrigido: `image-direct` falhava com `Timeout 15000ms` esperando o
  `Gatilho de configurações`. O Flow juntou Agente e geração direta numa caixa
  só ("Nova conversa") e tirou o botão `Agente`. A geração direta agora entra
  pelos comandos `/image`, `/video` e `/animate`. A CLI digita o comando
  sozinha, confere o chip na caixa e segue igual. Os comandos dos alunos não
  mudam.
- Corrigido: a geração direta passou a sair por outro canal da página
  (WebChannel `streamCreationAgentChat`). A CLI amarra cada envio ao seu prompt
  nos dois canais, então a contagem de créditos, o `manifest.json` e o
  download do original continuam funcionando.
- Corrigido: `agent-send`, `agent-run` e `reference-audit` procuravam o botão
  `Agente` e o "Nova sessão". Agora usam o botão `+` de "Conversas" para abrir
  conversa nova e fecham menus abertos antes de digitar.
- Novo: rótulos em inglês aceitos nos pontos novos (Settings trigger, Image,
  Video, Animate, Aspect ratio, Duration). Mantenha o Flow em pt-BR: o resto
  da CLI ainda lê os rótulos em português.
- Testado na conta real em 17/12/2026: imagem Nano Banana 3 com referência
  (0 crédito), vídeo por texto e por quadro (`--dry-run`), projeto novo e
  conversa nova do Agente.

## 2.2.0 — 2026-12-08

Primeira versão pública.

- Licença MIT. Instalação direto do GitHub, sem convite e sem `gh auth`:
  `npm i -g github:cybertronproductions/flow-cli-by-z9#v2.2.0`.
- Novo: macOS e Linux. A CLI acha sozinha Google Chrome, Microsoft Edge,
  Chromium e Brave nos caminhos padrão de cada sistema (`FLOW_CHROME_PATH`
  continua tendo prioridade).
- Novo: `instalar.sh` para macOS e Linux, par do `INSTALAR.cmd` do Windows.
- Novo: `AGENTS.md`, `CLAUDE.md` e `GEMINI.md` na raiz, para qualquer agente
  (Claude Code, Codex, Gemini CLI, Cursor e outros) entender o projeto sozinho.
- Documentação: README em português e inglês, referência de comandos, como
  funciona, solução de problemas, guia de contribuição e política de segurança.
- CI em Windows, macOS e Linux com Node 22 e 24; release com ZIP gerado
  automaticamente a cada tag.
- O pacote passou a se chamar `flow-cli-by-z9`. Quem tinha o antigo:
  `npm rm -g flow-cli-by-z9-editor` antes de instalar.

## 2.1.0 — 2026-12-08

Atualização com as mudanças de tela do Flow de novembro e dezembro, testadas
nos jobs de produção.

- Corrigido: upload de referência dava timeout. O botão mudou de "Enviar mídia"
  para "Fazer upload de mídia"; a CLI aceita os dois textos (e o inglês).
- Corrigido: a proporção (9:16, 16:9, 1:1…) virou um menu "Proporção: …" no
  lugar dos botões. A CLI usa o menu novo, ainda aceita o antigo e confere se a
  proporção pegou antes de gastar crédito (`aspect_nao_aplicado` se não pegou).
- Corrigido: escolha de modelo de vídeo (Omni, Veo) casa pelo começo do nome,
  então texto extra no item do menu não quebra mais a seleção.
- Corrigido: frame inicial/final em vídeo. O slot passou a mostrar a miniatura
  no lugar do id da mídia; a CLI reconhece os dois e espera até 8 s.
- Novo: quando uma opção ou modelo não aparece na tela, o erro lista o que a
  tela mostrou (`opcao_nao_achada`, `modelo_nao_achado`), em vez de só timeout.
- Corrigido: `auth-status` sem login não deixa mais abas abertas acumulando no
  Chrome dedicado, e não abre aba nova enquanto o login do Google está na tela.
- `auth-status` devolve também `email` (mesmo valor de `account`).

## 2.0.1 — 2026-10-20

- Se cura sozinha quando a aba do Flow trava; erro `BROWSER_HUNG` no lugar do
  falso "Chrome fechado".

## 2.0.0 — 2026-10-20

Quebra de contrato: o Flow saiu do labs.google para o flow.google.com. Tudo
agora fala com o Flow por RPC (batchexecute) dentro do Chrome dedicado.

- Novo: `image-direct` gera no modo direto (Agente desligado): imagens Nano
  Banana 2.1 e vídeos com `--max-credits` obrigatório; baixa os originais pelo
  `media_id`; `--collect-only` recupera um lote interrompido sem gerar de novo.
- Novo: `fila` (add, run, status, resgatar, retentar) para lotes grandes, com o
  agente `flow-fila-supervisor`. Vídeo que falhou sem pedido de geração vai para
  falha, não volta para a fila (evita cobrar duas vezes).
- Novo: `upload` (imagem local para o projeto, devolve o `media_id`),
  `continuity-qa` (confere se cada vídeo pousou nos frames e refaz só o que
  errou), `projects`, `media-list`, `ready` e `auth-status`.
- Novo: plugin do Claude Code no próprio repositório (marketplace `arsenal-z9`,
  plugin `flow-z9`): skill `flow-cli-by-z9`, `/flow-z9:ready` e `/flow-z9:fila`.
- Novo: instalação por `npm i -g` + `flow-z9 setup` (skill no Codex com backup,
  plugin do Claude Code e doctor), `flow-z9 update`, `flow-z9 setup --remove`,
  `flow-z9 --version` e `INSTALAR.cmd` para quem baixou o ZIP.
- Perfil do Chrome, downloads e relatórios ficam em `~/.flow-z9`, fora da pasta
  do código. O `profile_dir` do `~/.flow-cli-by-z9.json` continua valendo.
- Node.js 22+ e `playwright-core` 1.61.1 fixo (sem navegador embutido). Usa o
  Chrome ou o Edge instalado.
- Removido: contrato HTTP antigo do labs.google (`refresh-session`,
  `http-status`, `direct-compose`, cliente HTTP com token em arquivo), skill
  `flow-cli-direct-v2`, `LOGIN-FLOW.cmd` e `INSTALAR-TUDO.cmd`. O add-on 3D/Clay
  continua disponível na tag `v1.5.0`.
- ZIP: gerar sempre da tag, nunca zipando a pasta (levaria `.git`
  e `node_modules`): `git archive --format=zip -o flow-z9-v2.0.0.zip v2.0.0`.

## 1.5.0 — 2026-09-16

- Tres skills instaladas juntas: Flow, Direct V2 sem Agente e 3D/Clay.
- Uma escolha de rota por projeto, com beneficios/limites e sem troca automatica.
- Compositor direto portavel: runtime relativo, CDP da conta e saldo ao vivo.
- Recibo antes do clique e recuperacao por media ID para evitar reenvio incerto.
- Seletores de anexos atualizados, ajuda offline e validacao de argumentos.
- Deteccao da URL atual/legada em sessao, agente e download; Node.js 22+
  exigido para garantir WebSocket nativo no refresh.
- Doctor retorna falha corretamente; instalador verifica dependencias antes de substituir skills.
- Sem certificacao Printing Press: este runtime e Node.js, nao Go.
- Evidencia: testes offline e instalacao limpa com upgrade, backup e
  desinstalacao. Sem geracao paga nem login na conta do comprador.

## 1.4.0 — 2026-08-28

- CLI Avatar UGC e módulo 3D/Clay reunidos no mesmo repositório privado.
- Instalador único opcional para base + add-on.
- Presets commercial stylized 3D, tactile clay e grounded 3D.
- Template de fábrica e QA de integração física do produto.

## 1.3.0 — 2026-08-28

- Agent jobs mais robustos, com microbatches de até quatro e retry seletivo.
- Flow Character com voz nativa persistente e gates antes de geração paga.
- Download por inventário novo, reconciliação e alinhamento de B-roll por palavra.
- Fast lane cinética com continuidade de movimento e prompts copy-first.
- Instalação no Codex com launcher, backup recuperável e teste limpo.

## 1.2.0 — 2026-07-30

- Rotas para animação, avatar, imagens, B-roll e criativo completo.
- Character sheet criada fora do Flow e gates de identidade, créditos e QA.
- Z9 Creative Blueprint para casting, performance, câmera e física.
- Fast Lane com inventário-base, nomes determinísticos e um job por lote.
- Confirmação real de início depois do clique de créditos; retry só do asset
  que falhou; download só das mídias novas.
- `FACE_GATE`, `TECHNICAL_QA` e `VISUAL_QA` separados.
- Limite: o envio usa o Chrome dedicado por causa do reCAPTCHA. A CLI não tenta
  burlar login, captcha, plano ou créditos.
