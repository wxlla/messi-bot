# Messi Bot

Bot de Discord em Node.js com `discord.js` 14.28.1. Apenas os comandos `lock`, `nuke` e `unlock` permanecem ativos, tanto via Slash Command quanto pelo prefixo `h!`.

## Configuração

Requisitos: Node.js 20 ou superior e **Message Content Intent** habilitado para comandos por prefixo.

```bash
npm install
cp .env.example .env
npm start
```

Configure `TOKEN` e `CLIENT_ID` no arquivo `.env`.

## Comandos ativos

- `/lock` e `h!lock [motivo]`
- `/nuke` e `h!nuke [motivo]`
- `/unlock` e `h!unlock [motivo]`

## Registro e duplicatas de Slash Commands

No `ClientReady`, a aplicação seleciona um único escopo e deduplica os comandos pelo nome antes de sincronizar.

- Se `GUILD_ID` estiver definido, registra somente nesse servidor, limpa o escopo global e remove os comandos de servidor em outros servidores onde o bot está presente.
- Se `GUILD_ID` estiver vazio, registra globalmente e limpa os registros de servidor em todos os servidores em cache.

O Discord pode levar algum tempo para propagar alterações globais. Para sincronizar manualmente, execute `npm run deploy-commands`.

Os comandos antigos e listeners de cargo, kick, blacklist e boosters foram desativados e não são carregados pelo bot.
