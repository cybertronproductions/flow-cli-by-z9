@echo off
node -e "process.exit(parseInt(process.versions.node)<22?1:0)" 2>nul || winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
set "PATH=%PATH%;%ProgramFiles%\nodejs;%APPDATA%\npm"
call npm i -g --install-links "%~dp0." && call flow-z9 setup || (echo [FALHOU] Veja a mensagem acima. Precisa de internet e Node.js 22 ou mais novo.& pause & exit /b 1)
echo Abrindo o Chrome do Flow: entre na sua conta Google na janela que abrir.
call flow-z9 login
pause
