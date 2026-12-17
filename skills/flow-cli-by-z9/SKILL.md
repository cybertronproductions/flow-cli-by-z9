---
name: flow-cli-by-z9
description: SOP personalizavel para imagens, avatares UGC, animacao falante com voz nativa persistente no Flow, B-rolls Omni multishot e criativos DTC no Google Flow Ultra. Primeiro diagnostica o que o usuario realmente precisa; quando houver avatar recorrente, cria a character sheet fora do Flow usando o modelo de imagem do Codex/ChatGPT e so depois inicia a producao no Flow.
---

# FLOW CLI BY Z9 — SOP ROTEÁVEL

Esta skill não começa executando o pipeline completo. Primeiro classifica o pedido
e monta somente o fluxo necessário.

Leia antes de agir:

- `references/SOP-ROTEADOR.md`
- `references/character-sheet-codex.md` quando houver pessoa recorrente;
- `references/z9-creative-blueprint.md` quando houver direção criativa, avatar
  performando ou criativo DTC;
- `references/creative-consistency-protocol.md` somente para criativos completos
  ou sequências que exigem continuidade.
- `references/omni-animation-batch.md` para B-roll Omni multishot, avatar
  falante com Flow Character e voz nativa ou encaixe editorial por palavra.
- `references/music-video-fast-lane.md` para videoclipe 16:9 com ação extrema,
  continuidade por movimento, stills Nano Banana 2 e Omni Flash em lotes de quatro.

## Regra absoluta: avatar consistente sempre exige character sheet

Se o usuário pedir que um avatar preserve a mesma identidade — entre imagens,
cenas, shots, variações ou futuras continuações — a character sheet é
obrigatória, sem exceção. Isso vale mesmo quando o primeiro pedido é apenas um
vídeo. Marque essa necessidade como `recurring_identity: true` e use a Rota B.

Uma animação realmente avulsa só dispensa sheet quando o usuário não pediu
continuidade de identidade e a imagem final já está pronta.

Essa character sheet nunca nasce no Flow:

1. use a selfie/retrato anexado como fonte única de identidade;
2. gere a sheet com o modelo de imagem nativo do Codex/ChatGPT do usuário
   (GPT Image/ImageGen 2.0, conforme disponível);
3. mostre selfie e sheet lado a lado e faça QA visual;
4. salve a sheet como arquivo local;
5. somente então abra o Flow e envie selfie + sheet.

Quando a ferramenta de geração de imagem estiver disponível no Codex, execute a
geração diretamente. Não devolva apenas o prompt e não delegue essa etapa ao Flow.

É proibido pedir ao Agente do Flow para criar, completar, corrigir, regenerar ou
inventar uma character sheet. O Flow recebe o pacote de identidade já pronto.

Se a ferramenta de imagem não estiver disponível no Codex do usuário, pare e peça
que ele gere a sheet no ChatGPT usando o prompt de
`references/character-sheet-codex.md`. Não use o Flow como fallback.

## Fase 0 — diagnóstico obrigatório

Antes de escolher comandos, descubra ou infira:

1. O usuário quer imagem, animação, avatar falante, B-roll ou criativo completo?
2. Já existe uma imagem final para animar?
3. O usuário exige que o avatar permaneça consistente agora ou em futuras cenas?
4. Precisa falar? A voz será nativa de um Flow Character salvo ou virá de outra lane?
5. Existe produto oficial?
6. Quantos assets, duração e proporção?
7. Qual é o teto de créditos e o piso de saldo?

Não faça perguntas já respondidas por arquivos ou pelo contexto.

## Rotas

### Rota A — animar uma imagem existente

Use quando há uma imagem final, o pedido é somente animá-la e não existe
exigência de identidade consistente.

- Não crie character sheet por padrão.
- Não crie storyboards.
- Preserve a imagem como first frame.
- Peça apenas movimento, duração, fala/áudio e formato.
- Se o operador aprovar uma imagem exata, use somente esse arquivo como fonte.
  Não troque personagem, não combine stills e não transforme o job em slideshow.
- Se o operador travar o texto do prompt, copie-o literalmente para
  `video_prompt` e `agent_prompt`; não acrescente estilo, atributos, negativos ou
  boilerplate. Reabra o `agent-job.json` e compare o texto antes do submit.
- Prepare com `animation-prepare`; execute o `agent-job.json` resultante com
  `agent-run`.

### Rota B — avatar com consistência

Use sempre que o usuário pedir que a mesma pessoa permaneça consistente, mesmo que
o primeiro lote tenha apenas um asset.

- Character sheet obrigatória, sem exceção.
- Se estiver faltando, gere no Codex/ChatGPT antes do Flow.
- No Flow, anexe selfie primeiro e sheet correta em segundo.
- Gere uma still limpa por cena e anime a still, não a sheet.
- Se o personagem recorrente falar nativamente no Flow, crie ou reutilize um
  Flow Character salvo no mesmo projeto e vincule a voz dentro de `Characters`.
- Use sempre esse mesmo Character e somente a voz nativa anexada a ele. Não use
  MiniMax, `audio_file`, áudio externo ou mera descrição textual de voz nesta lane.
- Sem nome do Character e evidência da voz vinculada, bloqueie a geração paga.

### Rota C — B-roll sem pessoa recorrente

- Não exija character sheet.
- Use `broll-agent-prepare`.
- Se houver produto, exija referência oficial.
- Ancore cada B-roll em trecho literal ou objetivo visual.
- Para Omni 10s dinâmico, use cinco microshots causais de 2s e registre
  `anchor_text`, `source_in` e `source_out` de cada beat.

### Rota D — imagens avulsas ou batch

- Padrão: `image-direct` (modo direto, Nano Banana 2.1 ou `--model nano3`, 0 crédito, prompt literal,
  original baixado com `manifest.json`). Use `agent-prepare` com `images_only: true`
  só quando o Agente do Flow precisar decidir/variar os prompts.
- Character sheet somente se uma pessoa recorrente precisar permanecer igual.
- Não gere vídeos ou storyboards desnecessários.

### Rota E — criativo DTC completo

Use `creative-prepare` somente quando o pedido realmente envolver copy completa,
duas storyboards, cenas de avatar, vídeos e B-rolls.

### Rota F — videoclipe cinético

Use `agent-prepare` com `production_mode: music_video_fast_lane_v2`. Exija
character sheet V2 para protagonista recorrente, ação no frame zero, velocidade
extrema, dois ou três shots contínuos e transições escondidas por movimento.
Proíba `Hard cut`, personagem parado e cenário genérico. O mesmo job gera stills,
pausa no FACE_GATE e envia Omni Flash em microbatches de quatro.

## Política operacional

- **Contrato do Flow novo (2026-10-09):** `flow.google.com` fala por RPC `batchexecute` com cookie + XSRF. A CLI roda essas chamadas DENTRO do Chrome dedicado (CDP 9232): não existe token nem arquivo de sessão. `auth-status`, `projects`, `media-list`, `agent-status-http` e `media-download` são leitura por RPC (2–3 s, sem crédito, sem tocar na tela).
- **Gerar é sempre pela UI.** Toda geração exige reCAPTCHA Enterprise mintado pela própria página, e a página detecta sequestro do `grecaptcha`. Nunca tentar gerar por HTTP, nunca chamar `grecaptcha` por conta própria, nunca burlar. O Chrome dedicado precisa estar aberto e logado; o operador não precisa tocar nele.
- **Tela unificada do Flow (17/12/2026, v2.3.0):** o Flow tirou o botão `Agente` e o modo direto do composer. Agora a caixa de texto é sempre o Agente ("Nova conversa"), e a geração direta entra por comando: digitar `/` e escolher `/image`, `/video` ou `/animate` (vídeo com quadro inicial/final). O comando vira um chip `flow-direct-command-chip` na caixa e o `Gatilho de configurações` volta a aparecer. A CLI faz isso sozinha: o aluno não precisa mudar nada no comando. A geração direta também passou a sair por WebChannel (`streamCreationAgentChat/channel`) em vez do `batchexecute`; a CLI reconhece os dois. Conversa nova do Agente = botão `+` de "Conversas" na barra lateral; o rótulo "Nova conversa" do composer é só o seletor de conversas.
- **Modo direto (sem Agente):** `image-direct` entra pelo comando `/image`, `/video` ou `/animate` (ou, na tela antiga, desliga o chip `Agente`), ajusta `Gatilho de configurações` (Imagem/Vídeo, proporção, x1–x4), digita no `.ProseMirror`, confere que o texto na caixa é idêntico ao prompt, lê o custo na tela ("A geração vai usar N créditos") e só clica `Iniciar geração` se o custo couber em `--max-credits` (padrão 0). Nano Banana 2.1 custa 0 crédito hoje. Baixa o original byte a byte pela URL assinada e grava `manifest.json` com `prompt_match`.
- Na UI atual de `flow.google.com/project/*`, o composer usa o ancestral `.base-prompt-box`, o botão `Adicionar elementos à caixa de comando` e a opção `Enviar mídia`; a biblioteca identifica uploads pelo texto do `role=option`, não pelo `alt` da imagem. Desde a v2.1.0 (dez/2026) a CLI aceita o botão novo `Fazer upload de mídia`, a proporção em menu (`Proporção: 9:16`) e o frame que mostra a miniatura; se a tela mudar de novo, o erro `opcao_nao_achada`/`modelo_nao_achado` lista o que apareceu: mande esse texto pro suporte em vez de tentar clicar na mão. O runtime já suporta os seletores atual e legado. Upload por HTTP (`reference-upload-http`) saiu do ar: referências sobem pela UI.
- Se o saldo cair e `agent-status-http` mostrar um turno aceito, nunca reenviar o job: reconciliar a biblioteca pelo `media_id`, baixar o MP4 existente e retomar do ledger.
- Google Flow Ultra apenas; nunca Gemini API.
- Primeiro uso: `flow-z9 login` (abre o Chrome dedicado com janela, uma vez, para
  o operador entrar na própria conta do Flow). Depois, `flow-z9 headless-start`
  (motor sem janela) ou `flow-z9 ready`.
- Fast start: rode `ready` uma vez por conta/janela (abre o Chrome dedicado se
  preciso e mostra conta + créditos). Não repita `login`, `auth-status` e `doctor`
  antes de cada lote; `doctor` fica reservado a falhas.
- Fast Lane: aqueça a sessão, capture o inventário-base imediatamente antes do
  envio, mande um único job por lote, use nomes determinísticos e peça uma única
  confirmação de créditos por estágio.
- Um clique em Aprovar não prova início. Só marque créditos aprovados depois de
  existir progresso ou job enfileirado.
- Monitore a biblioteca do projeto, não o texto do Agente. Baixe somente
  `media_id` novo que não existia no inventário-base.
- Retry é local: repita apenas o asset que falhou. Nunca regenere o lote inteiro.
- Em imagem exata recusada duas vezes sem débito, pare o retry no Flow, registre
  falha e saldo e ofereça Kling HTTP como fallback. Não transfira sessão/cookies;
  o fallback exige conta, pontos e gasto autorizados separadamente.
- Em avatar recorrente, use `FACE_GATE`: aprove as stills antes de animar.
- `TECHNICAL_QA` e `VISUAL_QA` são gates separados.
- Antes da edição, rode `broll-align` com timestamps por palavra e preserve os
  recortes internos do Omni; nunca cole todo B-roll pelo início da cena.
- Nenhuma geração paga sem teto de créditos e autorização do operador.
- Nunca distribuir sessão, cookies, perfil do Chrome, runtime ou mídia de cliente.
- O submit conecta ao Chrome dedicado por causa do reCAPTCHA efêmero; não chamar
  o runtime de 100% browserless.
- Copy de cliente permanece literal quando o usuário exigir fidelidade.

## Comandos principais

```powershell
# Diagnóstico
flow-z9 doctor

# Criativo completo, somente depois de selfie + sheet prontas
flow-z9 creative-prepare --manifest "C:\projeto\criativo.json" --out "C:\projeto\runtime\criativo"

# Animar uma única imagem pronta, sem sheet/storyboard
flow-z9 animation-prepare --manifest "C:\projeto\animacao.json" --out "C:\projeto\runtime\animacao"

# Batch simples de imagens ou avatar
flow-z9 agent-prepare --manifest "C:\projeto\job.json" --out "C:\projeto\runtime\job"

# B-roll isolado
flow-z9 broll-agent-prepare --manifest "C:\projeto\job.json" --out "C:\projeto\runtime\broll"

# Conta e créditos (RPC, 2 s)
flow-z9 auth-status

# Projetos / mídias de um projeto (RPC, sem crédito)
flow-z9 projects --limit 20
flow-z9 media-list --project-id UUID

# Imagens no modo direto (Nano Banana 2.1 ou --model nano3 --raciocinio Alto, 0 crédito). Prompt literal: prefira --prompt-file ou --prompts lista.json ([{name, prompt}])
flow-z9 image-direct --prompts "C:\projeto\prompts.json" --project-id UUID --aspect 9:16 --count 4 --out "C:\projeto\imagens"
# --new-project cria projeto novo; --dry-run configura e digita sem enviar; vídeo: --kind video --max-credits N

# EM MASSA (--submit-all): despachante numa janela só. 1 envio a cada --pace-ms (1000) com teto ADAPTATIVO de
# pedidos em voo (--inflight 40 = máximo). A resposta da geração (rpcid ogiZ0b hoje) só volta com a mídia PRONTA
# e traz media_id + URL assinada; o prompt vai em texto no corpo, então cada envio é amarrado à SUA requisição.
# Limite do Flow (2026-10-09): fila de ~24 por conta; acima disso responde status 8 (RESOURCE_EXHAUSTED) em ~1 s.
#   status 8 -> nada gerado: volta pra fila e o teto cai pro nível em voo; sucesso sobe o teto devagar.
#   sem requisição / resposta sem id / outro erro -> AMBÍGUO (pode ter gerado e cobrado): NUNCA reenvia;
#   a coleta reconcilia pelo prompt exato. Envio sem freio (sem despachante) perdeu 39 de 101 calado.
# IDENTIDADE TRAVADA (imagem): na lista.json, "ref_media_ids": ["<master>", "<sheet>"] anexa imagens do projeto
# como referência antes do prompt; conferido na caixa e no corpo da requisição (refs_match). Item sem refs limpa a
# caixa (anexo não vaza). Subir imagem local: `flow-z9 upload --file X --project-id P` -> devolve media_id (validado 2026-10-10).
# FILA PERMANENTE: `flow-z9 fila add <txt|json>`, `fila run` (daemon), `fila status --ate-acabar` (1 chamada bloqueia até o fim;
# exit 0 limpo / 2 falhas / 3 trabalhando, inclui "finalizando (QA)"), `fila retentar` (refaz imagem não achada e vídeo que
# nem saiu; vídeo ambíguo fica em falha p/ decisão humana), `fila resgatar`. Ou soltar o .txt em ~/.flow-fila/entrada/ (inválido vai pra entrada/erro com o motivo). Cabeçalho "# kind: video" etc.; etiquetas [i]/[v]/[9:16].
# Estresse 2026-10-10: 130/130 (100 imagens + 30 vídeos) com supervisor Haiku. Custo do Haiku ~80 mil tokens por rodada,
# quase tudo contexto fixo: --ate-acabar cortou 10 chamadas pra 2. Para supervisionar a fila, use o agente
# flow-fila-supervisor do plugin (Haiku, só Bash): ~18 mil tokens por checagem, 4x menos que o general-purpose.
# ABA PRÓPRIA: cada rodada do image-direct abre a sua aba no Chrome dedicado e fecha no fim. Lotes em paralelo
# (vários projetos/sessões) não se atropelam. Chrome dedicado roda HEADLESS (`headless-start`, 1920x1080).
# ESTEIRA DESLIGADA (padrão desde 2026-10-10; `--pipeline true` liga): no teste de 6 passou, no estresse de 100 imagens
# perdeu 5 envios e deixou aceite ambíguo. O Flow monta os pedidos em série (~5 s cada): esteira não acelera, só enche a fila.
# Campo 2026-10-10 (303 imagens + 300 vídeos), corrigido e validado:
#   envio amarrado pelo prompt INTEIRO (antes: 60 primeiros caracteres; personagem fixa repetia 416 -> 95 ambíguos).
#   RECUSADO: vídeo aceito e removido depois (as29s status 5 + fora do projeto) = filtro de conteúdo (ex.: contato
#   físico). Não cobra, não reenvia, sai na hora; a fila mostra "recusados (filtro, mudar prompt)" e o retentar pula.
#   Seletor de frame/ref é lista virtual: imagem sem título no Flow é achada rolando até o fim (~13 s; com título ~0,1 s).
#   Fila repassa ref_media_ids (identidade travada) pro image-direct.
# Vídeo (frames) usa o rpcid nprQif: responde na hora com o media_id (fica pronto depois); a CLI lê os dois formatos,
# confere os frames de Início/Fim no corpo da requisição (frames_match) e a coleta vigia até o prazo.
# --collect-only: recupera e baixa pelo prompt exato o que já existe no projeto, SEM gerar (lote interrompido).
# Prova vídeo: 30 vídeos em 4 min 44 s, 30/30, 210 créditos exatos. ~1 cena em 25 não pousa no keyframe: refazer x2.
# Prova: 101 imagens em 4 min 50 s, 101/101, 0 ambíguo, 2 reenvios por limite. Preparo de vídeo com 2 frames:
# ~0,4 s (projeto pequeno) a ~1,4 s (101 imagens parecidas: a busca devolve vários e precisa do "Incluir").
# Vídeo com continuidade: lista.json com start_media_id/end_media_id (modo Frames, Início/Fim) por cena.
# --max-credits é o teto do LOTE (custo da tela x nº de envios). 4s: Omni 1.1 Flash 7, Veo 3.1 Lite 5, Fast 10, Quality 100.
flow-z9 image-direct --prompts "C:\projeto\shots.json" --project-id UUID --kind video --model "Omni 1.1 Flash" --resolution 720p --duration 4s --aspect 16:9 --count 1 --max-credits 140 --submit-all --out "C:\projeto\shots"
```

### Lane de continuidade (provada 2026-10-09)

1. N+1 keyframes Nano Banana 2.1 com a MESMA câmera (lente, altura, olhar pra frente) e o mesmo bloco de estilo, `--submit-all`, 0 crédito.
2. N vídeos em modo Frames: cena i = Início keyframe i−1, Fim keyframe i. Um canário antes; depois o resto com `--submit-all` (render em paralelo, ~50 s).
3. QA de pouso automático (validado 2026-10-10): `flow-z9 continuity-qa --manifest <lote>/manifest.json --redo --max-credits N`.
   Mede SSIM do último frame x keyframe do Fim (e do primeiro x Início); abaixo de 0,6 a cena não pousou (~1 em 25).
   Refaz só essas x2 pelo image-direct (mesmos frames/modelo do manifesto), escolhe a melhor e monta `continuity-qa/best/`.
   Sem `--redo` só mede (0 crédito). `--extra` soma refações antigas como candidatas. Saída: `continuity-qa.json`.
4. Montagem a partir de `best/` com dissolução de 4 frames nos cortes (alisa cor do re-render).

```powershell
# Baixar originais de um projeto (só o que é novo: --exclude-inventory inventario-anterior.json)
flow-z9 media-download --type image --discover-cdp true --project-id UUID --out "C:\projeto\download"
flow-z9 videos-download --discover-cdp true --project-id UUID --out "C:\projeto\videos"
```

## Login

```powershell
flow-z9 login            # uma vez, com janela: o operador entra na própria conta do Flow
flow-z9 headless-start   # depois: motor sem janela, já autenticado
flow-z9 ready            # conta + créditos
```

`AUTH_REQUIRED` não é falha da skill: significa que a conta do próprio operador
ainda precisa entrar no Google Flow nesse Chrome (`flow-z9 login`). Nunca copie
cookies, sessões ou perfis de outra máquina para contornar esse login.

## Gates

- `ROUTE_SELECTED`: necessidade real identificada.
- `IDENTITY_PACKAGE_READY`: somente quando a rota exige avatar consistente.
- `FACE_GATE`: stills da pessoa aprovadas antes da animação.
- `COPY_LOCKED`: somente quando existe copy literal.
- `FLOW_CHARACTER_READY`: Character salvo no Flow com voz nativa vinculada e evidência.
- `NATIVE_VOICE_QA`: canário aprovado para identidade, timbre e lipsync nativos.
- `SEMANTIC_ALIGNMENT_QA`: cada microbeat visual está no trecho exato da fala.
- `CHARACTER_SHEET_V2_GATE`: selfie governa rosto; sheet governa skin e corpo permitido.
- `ACTION_GATE`: toda cena cinética tem verbo físico, câmera e consequência.
- `MOTION_CONTINUITY_GATE`: saída de movimento casa com a entrada seguinte.
- `STYLE_SPECIFICITY_GATE`: preset e motivos concretos impedem filler genérico.
- `STORYBOARD_APPROVED`: somente para rota completa ou quando solicitado.
- `GENERATED`, `DOWNLOADED`, `TECHNICAL_QA`, `VISUAL_QA`, `DELIVERED`.
- Em animação de imagem exata, `VISUAL_QA` exige contact sheet temporal: mesma
  identidade, movimento contínuo real e ausência de slideshow/transições falsas.

Nunca crie gates irrelevantes para a rota escolhida.

## Anti-triggers

Não use esta skill para:

- editar o vídeo final em CapCut/Premiere;
- publicar anúncios;
- clonar pessoa, voz ou produto sem autorização;
- usar Gemini API;
- gerar character sheet dentro do Google Flow;
- forçar duas storyboards para uma animação simples ou B-roll avulso.
