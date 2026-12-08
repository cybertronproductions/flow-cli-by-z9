# Z9 Creative Blueprint

Use este mapa somente quando o pedido exigir direção criativa. Ele transforma a
copy em instruções claras para o Flow sem depender de nomes, plugins ou serviços
de terceiros.

## 1. Casting Map

Defina em uma frase:

- quem representa o público;
- dor ou tensão visível;
- desejo que move a cena;
- motivo pelo qual essa pessoa parece crível.

Salve no manifesto como `casting_direction`.

## 2. Performance Map

Para cada cena, descreva:

- intenção emocional;
- gesto principal;
- microexpressão;
- mudança que fecha o beat.

Salve em `performance`.

Em filme musical de ação, pose não conta como performance. Declare um verbo
físico, o obstáculo e a consequência. A ação precisa começar no frame zero.

## 3. Shot Map

Para cada cena, declare apenas o necessário:

- `camera`: enquadramento, movimento e distância;
- `secondary_physics`: cabelo, tecido, vapor, líquido ou objetos reagindo;
- `negative_constraints`: erros específicos que não podem aparecer.

Para alta velocidade, declare também `entry_motion`, `exit_motion`,
`motion_speed: extreme` e dois `style_motifs`. O vetor de saída precisa casar
com a entrada da cena seguinte.

Não encha o prompt com linguagem cinematográfica que não muda a imagem.

## 4. Production Contract

Antes de gastar créditos, o pacote precisa conter:

1. rota escolhida;
2. copy aprovada;
3. referências oficiais;
4. identidade aprovada quando recorrente;
5. nomes determinísticos dos assets;
6. teto de créditos;
7. regra de retry apenas do asset que falhou.

O Flow recebe esse contrato pronto. Ele não decide identidade, não recria
character sheet e não substitui referência aprovada.

## Exemplo mínimo

```json
{
  "casting_direction": "Criadora parecida com a cliente real: direta, confiável e desconfortável com o problema.",
  "scenes": [
    {
      "id": "S001",
      "dialogue": "Exact approved copy.",
      "scene": "bedroom wardrobe",
      "performance": "Começa desconfiada, toca o tecido e termina com surpresa contida.",
      "camera": "Selfie UGC em plano médio, leve aproximação natural.",
      "secondary_physics": ["tecido reage aos dedos", "cabelo se move discretamente"],
      "negative_constraints": ["sem pose publicitária", "sem texto na tela"]
    }
  ]
}
```
