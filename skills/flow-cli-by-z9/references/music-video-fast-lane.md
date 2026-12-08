# Music Video Fast Lane V2

Use este modo para filmes musicais de alta velocidade com 24 assets de 10s,
stills gratuitos no Nano Banana 2 e animação Omni Flash. Ele reutiliza
`agent-prepare` e `agent-run`; não existe uma segunda CLI.

## Verdade de tempo

- `10-20 min` é meta de preparação e enfileiramento com sessão aquecida,
  identidade aprovada, conceito fechado, teto e piso já autorizados.
- fila/render do Flow, download e QA são relógios separados;
- meta prática de entrega auditada para 4 minutos: `25-40 min`, sujeita ao Flow;
- nunca chame tempo de espera do operador de tempo de render.

## Contrato obrigatório

Use `production_mode: music_video_fast_lane_v2`, `16:9`, assets de `10s`,
`Nano Banana 2` com custo estimado zero, `Omni Flash` e
`video_batch_size: 4`.

### `CHARACTER_SHEET_V2_GATE`

- exatamente duas referências: selfie mestre primeiro, sheet aprovada depois;
- selfie manda exclusivamente em rosto, olhos, idade, cabelo e assimetrias;
- sheet manda em roupa, acessórios e silhueta corporal permitida;
- referências de skin nunca podem emprestar outro rosto;
- óculos, armadura tática e carcaça torácica são âncoras, não improvisação;
- cena marcada `character_required: true` sem o personagem é `FAIL`, não uma
  forma aceitável de evitar face drift.

### `ACTION_GATE`

Cada cena precisa de verbo físico dominante começando no frame zero,
`performance` quando o personagem aparece, câmera em trajetória agressiva,
`motion_speed: extreme` e consequência visível que encerra o beat.

Proibido: personagem parado, apenas olhando/examinando, pose heroica neutra,
`slowly`, `calm`, `locked-off` ou movimento natural genérico.

### `MOTION_CONTINUITY_GATE`

- use dois ou três shots contínuos por asset, nunca cinco cortes independentes;
- máximo de duas transições por 10s;
- nunca escreva `Hard cut`;
- esconda a transição em whip-pan, foreground occlusion, fumaça, detritos, luz
  de portal ou match-on-action;
- `exit_motion` de uma cena deve ser exatamente o `entry_motion` da seguinte;
- isso cria continuidade de movimento. Continuidade temporal verdadeira ainda
  exige `CONTINUITY_CHAIN` com o último frame real da cena anterior.

### `STYLE_SPECIFICITY_GATE`

O lote precisa de preset nomeado, três âncoras de identidade e três âncoras de
mundo. Cada cena adiciona ao menos dois `style_motifs` visíveis.

Para `DARK_Z9_TACTICAL_COSMIC`, prefira matéria escura alterando a física,
arquitetura militar-oculta corroída, criaturas biomecânicas assimétricas,
portais industriais, necrose vegetal e mecanismos com os quais o personagem
interage. Bloqueie templo genérico, corredor sci-fi limpo, portal fantasia vazio,
monstro-silhueta genérico e paisagem sem ação.

## Execução rápida

1. Aprove selfie + sheet V2 e teto/piso antes de abrir o Flow.
2. Prepare um único job de duas fases com as 24 cenas.
3. Gere todas as stills no Nano Banana 2.
4. Pause no `FACE_GATE`; valide personagem, skin, ação e especificidade.
5. Gere um canário Omni.
6. Aprovado o canário, o mesmo `agent-run` envia seis microbatches de quatro.
7. Faça um snapshot de inventário antes e um depois; baixe somente `media_id`
   novo.
8. Valide 1/3/5/7/9s, monte e reporte separadamente envio, Flow, download e QA.

Um único dispatcher controla o job. Não rode dois `agent-run` simultâneos no
mesmo ledger para tentar ganhar velocidade.
