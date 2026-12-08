# Character sheet — gerar no Codex/ChatGPT, nunca no Flow

## Quando gerar

Sempre que o usuário exigir identidade consistente para um avatar e ainda não
existir uma sheet correta. A exigência vale mesmo que o primeiro pedido tenha
apenas uma imagem ou um vídeo, porque o contrato inclui continuidade futura.

## Ferramenta

Use a geração de imagem nativa disponível no Codex/ChatGPT do usuário
(GPT Image/ImageGen 2.0). A selfie anexada é a única fonte de identidade.

Não abra o Google Flow nesta etapa.

## Papéis de referência

- a selfie/retrato mestre é a única autoridade de identidade;
- imagens de skin, roupa, armadura, óculos ou shape são somente design;
- nunca copie rosto, olhos, idade, cabelo ou proporções faciais da referência
  de design;
- quando o operador pedir mais peito/shape por meio de uma carcaça, amplie a
  silhueta da armadura, não a anatomia biológica da pessoa.

Para uma skin que cobre os olhos, use uma sheet V2 com ao menos três painéis
sem óculos para verificação ocular e os demais painéis com a skin completa.
O personagem final pode usar óculos em 100% das cenas; os painéis descobertos
existem apenas para travar identidade.

Se o Codex tiver a ferramenta de imagem disponível, o agente deve gerar a sheet
diretamente e mostrá-la ao usuário. Não deve apenas entregar este prompt.

## Prompt

```text
Using the attached portrait as the sole identity reference, create one clean
vertical 9:16 photorealistic character-consistency sheet of this exact person.

Build a balanced 3x3 grid with nine coherent views:
1) front-facing neutral close-up,
2) front-facing subtle natural smile,
3) left three-quarter view,
4) right three-quarter view,
5) left profile,
6) right profile,
7) medium shot speaking with one restrained hand gesture,
8) waist-up neutral posture,
9) serious attentive expression.

Preserve the exact facial geometry, eye shape and spacing, eyebrows, nose, lips,
cheekbones, jawline, ears, skin tone and texture, hairline, hairstyle, age,
characteristic asymmetries and body proportions from the reference. Keep the
same simple neutral clothing in every panel. Soft even daylight, plain warm-gray
background, realistic skin and hair, consistent camera and color response.

No beautification, no face redesign, no generic-model look, no change of
ethnicity or age, no makeup enhancement, no extra people, no labels, no text,
no logos, no watermark, no interface and no decorative layout.
```

Para personagem de ação, troque os três últimos quadros por corpo inteiro
frontal, base atlética e largada de corrida. Mantenha os seis quadros faciais;
não transforme a sheet em storyboard.

## QA obrigatório

Compare selfie e sheet lado a lado:

- olhos, nariz, boca, mandíbula e linha do cabelo batem;
- idade, tom e textura da pele permanecem;
- não houve embelezamento ou rosto genérico;
- perfis parecem a mesma pessoa;
- perfil esquerdo e direito apontam para lados realmente opostos;
- todos os quadros mantêm cabelo e roupa.
- skin, óculos e carcaça não mudam entre quadros;
- ao menos três quadros deixam os olhos visíveis quando a skin final usa óculos;
- pose de ação tem anatomia, mãos, pernas e juntas da armadura corretas.

Se falhar, regenere no Codex/ChatGPT. Não tente “corrigir depois” no Flow.

## Handoff para o Flow

Quando aprovada:

1. salve a sheet como PNG/JPG local;
2. anexe selfie como referência 1;
3. anexe sheet como referência 2;
4. diga ao Flow para usar as referências, nunca para criá-las;
5. gere uma still limpa para cada cena antes de animar.
