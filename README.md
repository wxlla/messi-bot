# Messi Bot

Bot de Discord em Node.js com `discord.js` 14.28.1. Comandos ativos: `lock`, `nuke`, `unlock` e `unban_all`, disponíveis por Slash Command e prefixo `h!`.

## Configuração

Requisitos: Node.js 20 ou superior e **Message Content Intent** habilitado para comandos por prefixo.

```bash
npm install
cp .env.example .env
npm start
```

Configure `TOKEN` e `CLIENT_ID` em `.env`.

## Comandos

- `/lock` e `h!lock [motivo]`
- `/nuke` e `h!nuke [motivo]`
- `/unlock` e `h!unlock [motivo]`
- `/unban_all` e `h!unban_all`: exclusivo do dono do servidor; mostra confirmação Components V2 para desbanir todos os usuários ou cancelar.

## Registro Slash

Na inicialização, o bot deduplica os comandos pelo nome e sincroniza somente um escopo. Com `GUILD_ID` definido, publica nesse servidor e limpa o global e os outros escopos de servidor em cache. Sem `GUILD_ID`, publica globalmente e limpa os escopos de servidor em cache. O deploy manual (`npm run deploy-commands`) aplica a mesma seleção de escopo.

O handler dos botões do `unban_all` confirma novamente que quem interage é o dono do servidor. Para exibir o check personalizado na resposta final, preencha `EMOJI_CHECK` em `commands/slash/unban_all.js`.
