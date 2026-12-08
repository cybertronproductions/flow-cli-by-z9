# Como funciona

## Visão geral

```mermaid
flowchart LR
  A[Você ou o seu agente] -->|flow-z9 ...| B[CLI Node.js]
  B -->|CDP 127.0.0.1:9232| C[Chrome dedicado<br/>perfil em ~/.flow-z9]
  C -->|sessão da sua conta| D[(Google Flow)]
  B -->|leitura por RPC<br/>conta, projetos, mídias| C
  B -->|geração pela tela<br/>com teto de créditos| C
  D -->|URL assinada| E[Originais + manifest.json]
```

1. **Um Chrome só seu.** `flow-z9 login` abre o Chrome (ou Edge, Chromium,
   Brave) com um perfil separado em `~/.flow-z9` e a porta de depuração local
   `9232`. Você entra na conta Google uma vez; o login fica nesse perfil.
2. **Leitura por RPC, dentro do navegador.** Conta, créditos, projetos e
   mídias são lidos pelas mesmas chamadas internas que a página do Flow usa,
   executadas dentro da própria aba. Não existe token nem cookie salvo em
   arquivo.
3. **Geração pela tela.** O Google exige uma verificação (reCAPTCHA) feita pela
   própria página a cada geração. Por isso a CLI digita e clica como uma
   pessoa faria, com Playwright conectado ao Chrome por CDP. Ela não chama o
   reCAPTCHA por conta própria e não tenta contorná-lo.
4. **Download byte a byte.** Cada mídia é amarrada ao prompt que a gerou e
   baixada pelo `media_id` na URL assinada original. Nada de print de tela.

## As travas de crédito

```mermaid
flowchart TD
  P[Prompt na caixa] --> Q{Texto idêntico<br/>ao pedido?}
  Q -- não --> X1[Para: prompt_mismatch]
  Q -- sim --> R[Lê o custo na tela]
  R --> S{custo × envios<br/>≤ --max-credits?}
  S -- não --> X2[Para: credit_cap]
  S -- sim --> T[Envia]
  T --> U{Aceite confirmado<br/>pela resposta do Flow?}
  U -- sim --> V[Espera e baixa]
  U -- ambíguo --> X3[Falha, nunca reenvia]
  U -- status 8, fila cheia --> W[Volta pra fila, ritmo cai]
```

- **Falha fechada.** Se a tela mudou e a CLI não acha um botão, ela para antes
  de enviar e lista o que viu (`opcao_nao_achada`, `modelo_nao_achado`,
  `aspect_nao_aplicado`).
- **Sem cobrança dupla.** Vídeo cujo aceite não dá para provar vai para falha.
  `fila retentar` só devolve à fila o que provadamente nem saiu.
- **Filtro de conteúdo.** Vídeo aceito e depois removido pelo filtro do Flow
  não é cobrado e fica marcado como recusado. Reenviar o mesmo prompt cai de
  novo: mude o prompt.

## A skill de roteamento

A pasta `skills/flow-cli-by-z9` segue o formato de Agent Skills (`SKILL.md` +
`references/`). Ela ensina o agente a:

1. **Diagnosticar antes de executar**: imagem, animação de imagem pronta,
   avatar recorrente, B-roll, lote ou criativo completo.
2. **Escolher o menor fluxo suficiente.** Animar uma imagem pronta não exige
   storyboard nem character sheet.
3. **Travar identidade** quando a mesma pessoa aparece de novo: character sheet
   criada fora do Flow, conferida contra a selfie, e `FACE_GATE` antes de animar.
4. **Separar QA técnico de QA visual** e nunca declarar aprovado antes do
   download.

## Onde ficam as coisas

| Caminho | Conteúdo |
|---|---|
| `~/.flow-z9/<navegador>-profile` | Perfil do Chrome dedicado (login). **Nunca compartilhe.** |
| `~/.flow-z9/downloads`, `reports` | Saída padrão quando você não passa `--out`. |
| `~/.flow-z9/backups` | Backups feitos pelo `setup` e pelo `setup --remove`. |
| `~/.flow-fila` | Estado da fila, `entrada/` e `saida/`. |
| `~/.flow-cli-by-z9.json` | Config (`cli_home`, `profile_dir`). |
| `~/.agents/skills/flow-cli-by-z9`, `~/.codex/skills/flow-cli-by-z9` | Skill instalada pelo `setup`. |

## Estrutura do código

```text
bin/flow-forge.js          entrada do comando flow-z9 (tabela de comandos)
src/flow-http-contract.js  RPC do Flow dentro do Chrome, abertura de aba, auto-cura
src/common.js              config, caminhos e descoberta do navegador
scripts/image-direct.js    geração direta com teto de créditos e coleta
scripts/fila.js            fila permanente e daemon
scripts/continuity-qa.js   QA de frames por SSIM
scripts/setup.js           setup, remove e update
skills/flow-cli-by-z9      skill para agentes
commands/, agents/         comandos e subagente do plugin do Claude Code
tests/                     testes offline (sem navegador e sem conta)
```
