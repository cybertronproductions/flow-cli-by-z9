# Referência de comandos

`flow-z9 help` lista tudo; `flow-z9 <comando> --help` mostra as opções de cada
um. Caminhos relativos valem a partir da pasta onde você rodou o comando.

## Conta e navegador

| Comando | O que faz | Crédito |
|---|---|---|
| `flow-z9 login` | Abre o Chrome dedicado com janela para entrar na conta Google. Uma vez. | 0 |
| `flow-z9 ready` | Abre ou reaproveita o Chrome e mostra conta e saldo. Use no dia a dia. | 0 |
| `flow-z9 headless-start` | O mesmo Chrome, sem janela (depois do login). | 0 |
| `flow-z9 auth-status` | Conta e créditos por RPC, sem tocar na tela. | 0 |
| `flow-z9 doctor` | Confere Node, navegador, Playwright, porta CDP e pastas. Use quando algo falhar. | 0 |

## Projetos e mídia

| Comando | O que faz | Crédito |
|---|---|---|
| `flow-z9 projects --limit 20` | Lista seus projetos do Flow. | 0 |
| `flow-z9 media-list --project-id UUID` | Lista imagens e vídeos do projeto com prompt e tamanho. | 0 |
| `flow-z9 upload --file foto.png --project-id UUID` | Sobe imagem ou vídeo local e devolve o `media_id`. | 0 |
| `flow-z9 media-download --project-id UUID --type image` | Baixa os originais do projeto (`--exclude-inventory` = só os novos). | 0 |
| `flow-z9 videos-download --project-id UUID` | O mesmo, para vídeos. | 0 |

## Geração direta (`image-direct`)

O caminho principal. Desliga o Agente do Flow, ajusta tipo, modelo, proporção e
quantidade, confere que o texto na caixa é idêntico ao prompt, lê o custo na
tela e só envia se couber no teto.

```bash
# Imagens: um prompt, ou uma lista
flow-z9 image-direct --new-project --prompt "..." --aspect 9:16 --count 4 --out imagens
flow-z9 image-direct --project-id UUID --prompts examples/prompts.example.json --aspect 9:16 --out imagens

# Vídeo com frame inicial e final por cena
flow-z9 image-direct --project-id UUID --prompts examples/video-frames.example.json \
  --kind video --model "Omni 1.1 Flash" --duration 4s --resolution 720p --aspect 9:16 \
  --count 1 --max-credits 40 --submit-all --out lote

# Lote interrompido: baixa o que já foi gerado, sem gerar de novo
flow-z9 image-direct --project-id UUID --prompts lista.json --kind video --collect-only --out lote
```

| Opção | Padrão | Notas |
|---|---|---|
| `--prompt` / `--prompt-file` / `--prompts` | — | Um prompt, um `.txt`, ou uma lista JSON `[{name, prompt, start_media_id?, end_media_id?}]`. |
| `--project-id` / `--new-project` | projeto aberto | Sem nenhum dos dois, usa o projeto aberto no Chrome dedicado. |
| `--kind` | `image` | `image` ou `video`. |
| `--model` | o do Flow | Nome como aparece no menu, ex.: `"Omni 1.1 Flash"`. |
| `--aspect` | `16:9` imagem, `9:16` vídeo | `16:9`, `9:16`, `1:1`, `4:3`, `3:4` (imagem); vídeo aceita os que o modelo oferecer. |
| `--count` | `2` | 1 a 4 variações por envio. |
| `--duration` / `--resolution` | o do Flow | Só vídeo. |
| `--max-credits` | `0` | Teto do **lote inteiro**. Custo da tela × número de envios. Passou, não envia. |
| `--submit-all` | desligado | Envia tudo e depois coleta (mais rápido para lotes). |
| `--collect-only` | desligado | Não gera; só baixa o que já existe para aqueles prompts. |
| `--out` | `~/.flow-z9/downloads/...` | Pasta de saída com originais + `manifest.json`. |
| `--dry-run` | desligado | Mostra o plano sem abrir o Flow. |

## QA de continuidade

```bash
flow-z9 continuity-qa --manifest lote/manifest.json                    # só confere
flow-z9 continuity-qa --manifest lote/manifest.json --redo --max-credits 28   # refaz só o que não pousou nos frames
```

Compara o primeiro e o último quadro de cada vídeo com os frames pedidos (SSIM)
e monta uma pasta `best/` com a melhor versão de cada cena.

## Fila (`fila`)

Para lotes grandes. Cada lote roda pelo `image-direct` e herda as travas dele.

```bash
flow-z9 fila add examples/lote.example.txt   # uma vez por arquivo (repetir duplica e gasta)
flow-z9 fila run                             # daemon: processa até esvaziar (--sempre = fica vigiando)
flow-z9 fila status --ate-acabar             # uma chamada que só volta quando acabar
flow-z9 fila retentar                        # devolve à fila só o que provadamente não saiu
flow-z9 fila resgatar                        # recupera pelo prompt o que ficou "gerando"
```

Formato `.txt`: um prompt por linha. Cabeçalho opcional `# chave: valor`
(`kind`, `model`, `duration`, `resolution`, `aspect`, `count`, `project`,
`max-credits`). Etiquetas por linha: `[i]`/`[v]` e proporção (`[9:16]`, `[1:1]`…).
Também dá para soltar o `.txt` em `~/.flow-fila/entrada/`.

Saída de `status --ate-acabar`: `0` limpo, `2` com falhas, `3` ainda trabalhando.

## Criativo completo

Só quando o pedido é um criativo DTC inteiro (copy, avatar, storyboards, cenas,
B-roll). A skill decide quando usar.

```bash
flow-z9 creative-prepare --manifest examples/criativo-dtc.example.json --out campanha   # zero crédito
flow-z9 creative-status --out campanha
flow-z9 creative-approve --out campanha --gate identity --evidence prova.png --confirm true
flow-z9 creative-run --out campanha --stage storyboards --execute true --approve-max-credits 40 --stop-at-balance 500
```

Cada estágio só libera o seguinte com aprovação gravada em arquivo (com SHA-256
da evidência). `--stop-at-balance` é o piso de saldo: abaixo dele, para.

## Agente do Flow

`agent-prepare`, `agent-send`, `agent-run`, `agent-reconcile`,
`agent-status-http`, `broll-agent-prepare`, `reference-audit` e
`reference-inspect` operam o Agente do Flow (modo conversa) com ledger, teto
de créditos e reenvio seletivo. Use quando a produção depende do Agente; para
o resto, `image-direct` é mais previsível.

## Pós-produção

| Comando | O que faz |
|---|---|
| `flow-z9 broll-align` | Alinha B-rolls baixados à copy falada por palavra (Whisper). |
| `flow-z9 broll-render` | Gera uma prévia não destrutiva com os B-rolls por cima. |

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `FLOW_CHROME_PATH` | Caminho do navegador, se não estiver no lugar padrão. |
| `FLOW_BROWSER` | Preferência: `chrome`, `edge`, `chromium`, `brave`. |
| `FLOW_CDP_PORT` / `FLOW_CDP_URL` | Porta do Chrome dedicado (padrão `9232`). |
| `FLOW_PROFILE_DIR` | Perfil do Chrome (padrão `~/.flow-z9/<navegador>-profile`). |
| `FLOW_Z9_HOME` | Pasta de dados (padrão `~/.flow-z9`). |
| `FLOW_FILA_HOME` | Pasta da fila (padrão `~/.flow-fila`). |
| `FLOW_DOWNLOAD_DIR` / `FLOW_REPORT_DIR` | Onde salvar downloads e relatórios. |
