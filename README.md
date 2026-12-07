# Messi Bot

Bot de Discord em Node.js com `discord.js` 14.28.1, com `lock`, `nuke`, `unlock` e o comando `/kick` / `h!kick`.

## Configuração

Requisitos: Node.js 20 ou superior e **Message Content Intent** habilitado para comandos de prefixo.

```bash
npm install
cp .env.example .env
npm start
```

Configure `TOKEN` e `CLIENT_ID` no `.env`. O bot precisa das permissões necessárias no servidor; para `/kick` e `h!kick`, conceda **Ban Members** ao executor e ao bot. Slash Commands são carregados e sincronizados automaticamente quando o bot fica online. Para registrar manualmente, use `npm run deploy-commands`.

## Comandos

- `/lock` e `h!lock [motivo]`: bloqueia o envio de mensagens por `@everyone`.
- `/nuke` e `h!nuke [motivo]`: clona o canal atual e remove o original.
- `/unlock` e `h!unlock [motivo]`: remove o bloqueio explícito de `@everyone`.
- `/kick usuario [motivo]` e `h!kick <@usuário ou ID> [motivo]`: bane um usuário e publica uma confirmação Components V2.

O `/kick` exige `BanMembers` ou ser dono do servidor. Impede banir o próprio autor, o bot, o dono do servidor e membros com cargo igual ou superior ao executor; também valida `bannable` quando o alvo está no servidor.

## Escopo dos Slash Commands

O bot deduplica comandos pelo nome antes de sincronizar e mantém somente um escopo. Com `GUILD_ID` definido, publica os comandos nesse servidor e limpa o global; sem `GUILD_ID`, registra globalmente e limpa os registros por servidor ao iniciar. A propagação do escopo global pode levar algum tempo.
