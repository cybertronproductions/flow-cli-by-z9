#!/usr/bin/env bash
# Instalador da Flow CLI by Z9 para macOS e Linux (par do INSTALAR.cmd do Windows).
# Uso: bash instalar.sh   (dentro da pasta extraída do ZIP)
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'parseInt(process.versions.node)')" -lt 22 ]; then
  echo "Precisa do Node.js 22 ou mais novo: https://nodejs.org (macOS: brew install node)" >&2
  exit 1
fi

npm i -g --install-links . || {
  echo "[FALHOU] npm i -g. Se for EACCES, configure o npm sem sudo: https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally" >&2
  exit 1
}
flow-z9 setup
echo "Abrindo o Chrome do Flow: entre na sua conta Google na janela que abrir."
flow-z9 login
