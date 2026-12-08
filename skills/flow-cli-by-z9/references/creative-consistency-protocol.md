# Protocolo de consistência criativa

## Pacote de identidade

Este protocolo se aplica somente quando a rota exige pessoa recorrente. B-roll
sem personagem, imagem avulsa e animação única não recebem sheet automaticamente.

Use exatamente dois arquivos, nesta ordem:

1. retrato/selfie mestre;
2. character sheet da mesma pessoa.

A character sheet deve ter sido gerada e aprovada no Codex/ChatGPT antes de
abrir o Flow. Nunca peça ao Flow para criar, completar ou corrigir a sheet.

Compare os dois lado a lado e depois confira as miniaturas anexadas no compositor
do Flow. Hash diferente prova que são arquivos diferentes; não prova que é a
mesma pessoa. A aprovação visual continua obrigatória.

## Storyboards

Crie duas imagens 9:16:

- `STORYBOARD-A`: primeira metade da copy;
- `STORYBOARD-B`: segunda metade.

Cada quadro tem ID de cena, trecho literal, ambiente, enquadramento, ação, emoção
e presença do produto. As duas sheets cobrem a copy inteira, em ordem.

Storyboards são mapas. Nunca anime a colagem. Para cada cena, gere uma still
limpa que reproduza seu quadro e use essa still como first frame.

## Lock de prompt

Todo lote deve declarar:

- referência 1 é identidade primária;
- referência 2 é apenas mapa de identidade;
- storyboard é apenas composição, ambiente e ação;
- produto é apenas referência física;
- preservar rosto, idade, pele, cabelo, assimetrias, corpo, roupa e acessórios;
- impedir UI, watermark, face drift, troca de roupa e mídia antiga.

## Copy

A copy é imutável. A soma de todos os diálogos precisa reproduzi-la integralmente.
Não use contagem de palavras como prova de duração. Valide a voz real.

## B-roll

Cada B-roll cobre um trecho literal e demonstra algo visível. Ele não fala, não
tem legenda nem lip-sync. Para produto, exija foto oficial e não invente cor,
costura, embalagem, etiqueta ou logo.

## Gates

1. `COPY_LOCKED`
2. `IDENTITY_VERIFIED`
3. `STORYBOARD_APPROVED`
4. `STILLS_READY`
5. `GENERATED`
6. `DOWNLOADED`
7. `TECHNICAL_QA`
8. `VISUAL_QA`
9. `DELIVERED`

Retente somente o asset que falhou. Nunca regenere automaticamente o que já foi
concluído.
