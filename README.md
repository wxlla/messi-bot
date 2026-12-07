# Messi Bot

Discord bot Node.js com `discord.js` 14.28.1. O sistema de gerenciamento de call oferece o painel `/call` e `h!call`, persistência SQLite e doze ações interativas em Components V2.

## Instalação

Requisitos: Node.js 20+. Habilite **Message Content Intent** para comandos com prefixo e **Server Members Intent** não é necessário para esse sistema.

```bash
npm install
cp .env.example .env
npm start
```

Configure `TOKEN`, `CLIENT_ID` e, opcionalmente, `GUILD_ID`. O bot precisa das permissões **Manage Channels**, **Move Members** e **View Channels** conforme as ações efetuadas.

## Gerenciamento de Call

Somente quem tem cargo `manager` (ou o dono do servidor) pode publicar o painel. Para controlar uma call, entre nela e use Privar/Desprivar para reivindicar a posse. A configuração original de limite e overwrites é registrada em `data/calls.sqlite` e restaurada quando o dono sai. Blacklist é aplicada em tempo real pelo evento `voiceStateUpdate`.

Ações: Limite, Privar, Desprivar, Ver Dono, Adicionar, Remover, Desconectar, Mover, Transferir, Blacklist, Salvar Config e Usar Config. As respostas e o painel usam Components V2 com barra lateral `#9b00ff`.

## Slash Commands

O carregador registra comandos deduplicados pelo nome em um único escopo. Com `GUILD_ID`, registra no servidor indicado e limpa os registros globais; sem ele, registra globalmente e limpa os registros de servidor em cache.
