# Messi Bot

Bot de Discord em Node.js com `discord.js` 14.28.1, mantendo exclusivamente os comandos `lock`, `nuke` e `unlock`.

## Configuração

Requisitos: Node.js 20 ou superior e **Message Content Intent** habilitado para prefix commands.

```bash
npm install
cp .env.example .env
npm start
```

Configure `TOKEN` e `CLIENT_ID` no `.env`. O bot aceita os comandos `h!lock`, `h!nuke` e `h!unlock`, além de `/lock`, `/nuke` e `/unlock`.

## Registro de Slash Commands

Ao iniciar, os comandos ativos são coletados e deduplicados pelo nome. Escolha um escopo único:

- Com `GUILD_ID` definido: registra somente nesse servidor e limpa os comandos globais e os comandos de servidor em outros servidores onde o bot está presente.
- Sem `GUILD_ID`: registra globalmente e limpa os comandos específicos de todos os servidores em que o bot está presente.

Após a sincronização, a atualização global do Discord pode levar algum tempo para aparecer no menu. Também é possível executar `npm run deploy-commands`.

## Comandos

- `lock` / `h!lock [motivo]`: bloqueia o envio de mensagens por `@everyone`.
- `nuke` / `h!nuke [motivo]`: clona o canal atual e remove o original.
- `unlock` / `h!unlock [motivo]`: remove o bloqueio explícito de `@everyone`.
