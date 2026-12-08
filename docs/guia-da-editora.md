# Guia da editora

## Primeiro uso

1. `flow-z9 login`: abre o Chrome dedicado com janela. Entre na sua conta do
   Google Flow uma vez.
2. `flow-z9 ready`: confere conta e créditos. Depois disso, `flow-z9 headless-start`
   mantém o motor rodando sem janela.

## Comece pelo pedido real

Não assuma “criativo completo”. Escolha:

- animar uma imagem pronta;
- avatar recorrente;
- batch de imagens;
- B-roll;
- criativo completo.

Só o avatar recorrente exige character sheet. Ela é criada no Codex/ChatGPT
antes do Flow. Nunca peça ao Agente do Flow para gerar a sheet.

## O que você entrega para a CLI

- copy final;
- selfie/retrato vertical da criadora;
- character sheet da mesma criadora, somente quando a rota exigir;
- fotos oficiais do produto;
- URL do projeto Google Flow;
- cenas, ou autorização para a CLI sugerir a divisão.

## Regra que evita perder créditos

Antes do primeiro lote pago, abra a prova visual criada por `flow-z9 reference-audit`.
A primeira miniatura precisa ser a selfie correta. A segunda precisa ser a sheet
da mesma pessoa. Se houver dúvida, pare. Prompt forte não corrige referência
errada.

## Fluxo de produção

1. Classifique a rota pelo SOP.
2. Se houver avatar recorrente e faltar sheet, gere-a no Codex/ChatGPT.
3. Para criativo completo, copie `examples/criativo-dtc.example.json` para a
   pasta do trabalho. Ele fica na pasta instalada: rode `npm root -g` e abra
   `flow-cli-by-z9/examples` dentro dela (no ZIP, é a pasta `examples`).
4. Preencha os caminhos, a copy e as cenas.
5. Execute somente o comando da rota escolhida.
6. Aprove storyboards apenas quando existirem.
7. Em avatar recorrente, aprove as stills no `FACE_GATE` antes de animar.
8. Baixe somente mídias novas e faça QA técnico e visual separadamente.

O arquivo `RUNBOOK.md` criado dentro da pasta do trabalho contém os comandos
exatos daquele projeto.

Use `flow-z9 creative-status --out PASTA` a qualquer momento. A CLI não libera o estágio
seguinte apenas porque alguém escreveu “aprovado”: cada aprovação recebe um
arquivo de evidência e grava seu SHA-256.

## Estados

- `PREPARED`: plano criado; zero créditos.
- `IDENTITY_VERIFIED`: referências conferidas lado a lado e no compositor.
- `STORYBOARD_APPROVED`: duas sheets cobrem toda a copy.
- `FACE_GATE`: as stills preservam a pessoa correta e podem ser animadas.
- `GENERATED`: mídia existe no projeto.
- `DOWNLOADED`: arquivo está no computador.
- `TECHNICAL_QA`: arquivo, duração, proporção e codec passaram.
- `VISUAL_QA`: rosto, voz, produto e continuidade foram aprovados.

Nunca pule de `PREPARED` para `APROVADO`.
