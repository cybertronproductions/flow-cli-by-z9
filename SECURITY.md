# Política de segurança

## Versões com suporte

Só a release mais recente recebe correções de segurança.

## Como reportar

**Não abra issue pública para falha de segurança.** Use o
[reporte privado do GitHub](https://github.com/cybertronproductions/flow-cli-by-z9/security/advisories/new)
(aba *Security* → *Report a vulnerability*).

Inclua: versão (`flow-z9 --version`), sistema, passos para reproduzir e o
impacto. A resposta inicial sai em até 7 dias.

## Escopo e modelo de ameaça

- A CLI abre o Chrome com a porta de depuração em `127.0.0.1`. Qualquer
  programa local com acesso a essa porta controla a sessão: não exponha a porta
  na rede e não rode a CLI em máquina compartilhada com quem você não confia.
- A sessão do Google vive só no perfil `~/.flow-z9/<navegador>-profile`. A CLI
  não grava token, cookie nem senha em arquivo.
- Fora do escopo: contornar reCAPTCHA, login, plano ou limites do Google Flow.
  Esses pedidos são recusados.
