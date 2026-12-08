# Animation Batch Omni Z9

Use este contrato para B-rolls Omni de 10 segundos, personagens animados
falantes e encaixe editorial copy-first.

Para videoclipe com protagonista recorrente, não reutilize automaticamente o
contrato de cinco microshots abaixo. Leia `music-video-fast-lane.md`: personagem
em alta velocidade usa dois ou três shots contínuos, transições escondidas por
movimento e zero `Hard cut`.

## B-roll Omni 10s

Crie um asset por unidade narrativa. Cada asset tem exatamente cinco microshots:

Esta regra é exclusiva de B-roll/explicação causal. Ela não governa a rota de
avatar `HIGH_VELOCITY_ACTION`.

- `0-2s`: prova visual imediata; movimento no frame zero.
- `2-4s`: aproxima a causa.
- `4-6s`: revela o mecanismo.
- `6-8s`: mostra consequência ou contraste.
- `8-10s`: fecha o raciocínio com frame limpo.

Cada microshot precisa de:

- `anchor_text`: palavras literais que justificam o shot;
- `source_in` e `source_out`: janela do shot dentro do MP4;
- uma ação dominante, câmera e relação causal com o shot anterior;
- identidade, geografia, eyeline e física preservadas.

Prompt global:

```text
Vertical 9:16, Google Flow Omni multishot, exactly five causal shots changing
every two seconds. Motion starts at frame zero. Fast direct-response pacing,
premium documentary realism, physically plausible camera, materials and
secondary motion.
```

Negativos padrão:

```text
No dialogue, narration, lip-sync, captions, readable text, numbers, UI, logos,
branded products, local parallax, slow motion, generic filler, unsafe action or
anthropomorphic objects unless the approved character itself is anthropomorphic.
```

Gere em microbatches de três ou quatro. Valide cinco frames por asset, perto de
1s, 3s, 5s, 7s e 9s. Retry somente do asset reprovado.

## Preset `GROUNDED_3D`

Use este preset quando o pedido for animação 3D comercial, realista ou
educacional. Ele impede que o Flow transforme energia, eletricidade ou poder em
fantasia de super-herói.

```json
{
  "style_preset": "GROUNDED_3D",
  "style_lock": "grounded cinematic 3D realism, natural proportions, realistic materials, documentary lighting, physically plausible electricity and restrained performance",
  "negative_style": "no superhero, comic-book look, cel shading, costume, armor, emblem, cape, magical aura, lightning hair, bodybuilder anatomy, heroic power pose or exaggerated VFX"
}
```

Regras do preset:

- preserve a identidade, a roupa, a voz e os objetos aprovados;
- represente eletricidade como fenômeno físico, não como magia;
- use lentes, iluminação, proporções e materiais plausíveis;
- mantenha um único `style_preset` em todas as cenas do lote;
- gere e aprove um canário antes dos microbatches pagos;
- se o canário violar o preset, corrija o prompt mestre antes de gerar o lote.

`STYLIZED_3D` e `FANTASY_3D` só devem ser usados quando o operador pedir esses
estilos explicitamente. Não inferir fantasia a partir de palavras como energia,
raio, eletricidade ou poder.

## Voz nativa persistente via Flow Character

Texto descrevendo "a mesma voz" não trava voz. Para fala nativa recorrente, a
fonte da verdade é o Character salvo com a voz vinculada dentro do próprio Flow.

1. No mesmo projeto, abra `Characters > New Character`.
2. Envie uma ou duas imagens aprovadas do master/character sheet e gere o Character.
3. Dê um nome estável ao Character.
4. Em `Select a voice`, escolha uma voz preset ou crie a voz customizada no Flow.
5. Use `Add to Character` e conclua com `Done`.
6. Em toda cena, selecione explicitamente o mesmo Character salvo e use somente
   a voz nativa anexada a ele.
7. Faça um canário de uma cena antes do lote e aprove identidade, timbre e lipsync.

Exemplo mínimo:

```json
{
  "speech": true,
  "recurring_identity": true,
  "avatar": {
    "name": "approved animated character",
    "reference_images": ["master.png", "character-sheet.png"]
  },
  "flow_character": {
    "name": "Produto Exemplo",
    "native_voice": true,
    "evidence_file": "qa/FLOW_CHARACTER_WITH_VOICE.png"
  }
}
```

Não use MiniMax, `audio_file` nem áudio externo nesta lane. Se o CLI não puder
provar o Character salvo e a voz vinculada, marque `BLOCKED_FLOW_CHARACTER` e
não gaste créditos. Retries e continuações permanecem no mesmo projeto, com o
mesmo Flow Character.

### Fast lane comprovada

- Use `videos_only: true` quando o Flow Character e sua voz já estiverem salvos;
  isso elimina a etapa de stills intermediários.
- Anexe o Flow Character como asset ao comando do Agente. Citar apenas o nome não
  entrega o entity ID nem a voz vinculada.
- Envie no máximo quatro vídeos por microbatch quando o Agente recusar o lote
  maior; preserve o mesmo Character e nunca reenvie cenas já aceitas.
- Não trate a estimativa textual do Agente como custo confirmado. Registre saldo
  antes/depois e mantenha teto de créditos e piso de saldo.

Referências oficiais:

- https://support.google.com/flow/answer/16935308?hl=en
- https://support.google.com/flow/answer/16352836?hl=en

## Encaixe editorial

O MP4 Omni contém cinco ideias. Não use sempre `source_in: 0`.

1. Transcreva o áudio final com timestamps por palavra.
2. Divida cada asset em microbeats com `anchor_text`, `source_in` e `source_out`.
3. Rode `broll-align` contra a fala final.
4. Preserve o áudio base; o B-roll entra apenas como overlay visual.
5. Faça QA humano de sentido, claim e timing antes de entregar.

Exemplo de mapa:

```json
{
  "assets": [
    {
      "scene_id": "S008",
      "file": "S008_OMNI_10S.mp4",
      "anchor_text": "You tried LED bulbs",
      "source_in": 0,
      "source_out": 2
    },
    {
      "scene_id": "S008",
      "file": "S008_OMNI_10S.mp4",
      "anchor_text": "You got a smart thermostat",
      "source_in": 2,
      "source_out": 4
    }
  ]
}
```

O alinhamento automático é pré-edição, não aprovação editorial. Claim,
continuidade e clareza permanecem gates humanos.

## O que nunca compartilhar

Compartilhe a skill, este SOP e os templates de manifesto. Nunca compartilhe
cookies, perfil do Chrome, sessão autenticada ou mídia de cliente. Cada pessoa
autentica a própria conta dos provedores que usar.
