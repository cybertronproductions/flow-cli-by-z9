# SOP — roteador de produção

## Objetivo

Entregar apenas o pipeline necessário para o pedido atual. “Usar Flow” não
significa executar automaticamente um criativo DTC completo.

## Passo 1 — classifique a saída

| Pedido real | Rota | Character sheet | Storyboard |
|---|---|---:|---:|
| Animar uma imagem pronta sem continuidade de identidade | A | Não | Não |
| Avatar que precisa manter consistência, mesmo em um primeiro asset | B | Sim, obrigatória e criada fora do Flow | Opcional |
| B-roll genérico/produto | C | Não | Não |
| Batch de imagens | D | Só com pessoa recorrente | Não |
| Criativo completo | E | Sim quando há avatar | Duas |
| Videoclipe cinético de alta velocidade | F | Sim quando há protagonista recorrente | Manifesto de cenas |

## Passo 2 — confira os insumos

- imagem final ou selfie;
- character sheet, somente quando exigida;
- copy/diálogo, se houver;
- áudio/voz, se houver;
- produto oficial, se aparecer;
- quantidade, duração, proporção;
- projeto Flow e limites de créditos.

## Passo 3 — prepare fora do Flow

Tudo que define identidade deve estar pronto antes do Flow:

- selfie mestre;
- character sheet criada no Codex/ChatGPT;
- copy final;
- produto oficial;
- divisão de cenas quando necessária.

Não use o Agente do Flow como planejador de identidade.

Se o pedido mencionar consistência, continuidade, mesma pessoa, avatar fixo ou
novas cenas futuras, classifique como Rota B e bloqueie a execução até selfie +
character sheet aprovada estarem prontas.

## Passo 4 — escolha o menor comando suficiente

- Rota A: `animation-prepare`, depois `agent-run`.
- Rota B: `agent-prepare` ou `pipeline-prepare`.
- Rota C: `broll-agent-prepare`.
- Rota D: `agent-prepare` com `images_only`.
- Rota E: `creative-prepare`.
- Rota F: `agent-prepare` com `production_mode: music_video_fast_lane_v2`;
  depois o mesmo `agent-run` faz stills, FACE_GATE e microbatches Omni de quatro.

## Passo 5 — execute com gates

Antes de `--execute true`, mostre:

- rota escolhida;
- arquivos que serão enviados;
- quantidade de assets;
- custo estimado;
- teto aprovado;
- piso de saldo.

Para lotes com direção criativa, preencha o
`z9-creative-blueprint.md`. Em avatar recorrente, aprove as stills no
`FACE_GATE` antes de animar.

Retente somente o asset que falhou.
