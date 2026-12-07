# Messi Bot

Bot de Discord em Node.js com `discord.js` 14.28.1. Os comandos ativos são `lock`, `nuke`, `unlock` e `unban_all`, disponíveis por Slash Command e prefixo `h!`.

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
- `/unban_all` e `h!unban_all`: exclusivo do dono; mostra confirmação Components V2 antes de desbanir e permite cancelar.

## Registro de Slash Commands

No `ClientReady`, os comandos permitidos são deduplicados pelo nome e publicados em um único escopo. Com `GUILD_ID` definido, registram-se no servidor indicado e os comandos globais são limpos; sem `GUILD_ID`, registram-se globalmente e os escopos de servidor em cache são limpos. O deploy manual usa o mesmo escopo.
