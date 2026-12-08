# AGENTS.md

Guia para agentes de IA (Claude Code, Codex, Gemini CLI, Cursor e outros) que
usam ou mantêm a Flow CLI by Z9.

## Usar a CLI para gerar mídia

1. Leia `skills/flow-cli-by-z9/SKILL.md` antes do primeiro job e as referências
   que ela indicar. A skill é a fonte das regras; este arquivo só resume.
2. Rode tudo pelo comando `flow-z9` (`flow-z9 help` lista os comandos). Sem o
   comando, instale: `npm i -g github:cybertronproductions/flow-cli-by-z9` e
   `flow-z9 setup`.
3. Confira a conta com `flow-z9 ready` (zero crédito). Deu `AUTH_REQUIRED`:
   peça para a pessoa rodar `flow-z9 login` e entrar na conta na janela. Você
   não consegue fazer o login por ela.

### Regras

- Use o Google Flow da própria pessoa. Nunca Gemini API, nunca outra conta.
- Classifique o pedido antes: imagem, animação de imagem pronta, avatar
  recorrente, B-roll, lote ou criativo completo. Escolha o menor fluxo
  suficiente; `creative-prepare` só para criativo completo.
- **Nunca aprove gasto sozinho.** Mostre custo, teto (`--max-credits`) e piso
  de saldo e espere o OK antes de geração paga.
- Avatar recorrente sem character sheet: gere a sheet com o modelo de imagem do
  Codex/ChatGPT antes de abrir o Flow. Nunca peça ao Agente do Flow para criar
  ou corrigir a sheet. Selfie e sheet não mostram a mesma pessoa: pare.
- Não declare pronto antes do download e da revisão visual.
- Lote grande: `flow-z9 fila`, e espere com `flow-z9 fila status --ate-acabar`
  em vez de checar em loop.
- Nunca leia, copie ou envie `~/.flow-z9`, cookies ou perfil do Chrome.

## Manter o código

- Node.js 22+, CommonJS, sem build. Dependência única: `playwright-core`
  (fixa; não atualize sem testar contra o Flow).
- `npm test` roda offline. Teste novo nunca abre navegador nem depende de conta
  (`FLOW_CDP_URL=http://127.0.0.1:9`).
- A interface do Flow muda: aceite o rótulo novo e o antigo, confira o efeito
  antes de enviar e, se não achar, falhe listando o que a tela mostrou.
- Nada de contornar reCAPTCHA, login ou limites do Google.
- Mensagens ao usuário em português simples. Mudança visível vai no
  `CHANGELOG.md`.
- Arquitetura e mapa do código: `docs/como-funciona.md`.
