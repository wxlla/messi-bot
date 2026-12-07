# Messi Bot

Base para um bot de Discord em Node.js com `discord.js` v14, comandos slash e comandos de prefixo `h!` compartilhando a mesma implementação.

## Requisitos

- Node.js 20 ou superior
- Uma aplicação e um bot criados no [Discord Developer Portal](https://discord.com/developers/applications)
- No portal, habilite **Message Content Intent** em *Bot → Privileged Gateway Intents* para receber comandos com prefixo.
- Dê ao bot a permissão **View Audit Log** para identificar o executor e o motivo dos banimentos; sem ela, a notificação usa `Equipe de Moderação` e `Não informado`.

## Configuração

```bash
npm install
cp .env.example .env
```

Preencha `.env` com o token do bot e o ID da aplicação (`CLIENT_ID`). `GUILD_ID` é opcional: configurá-lo registra comandos slash apenas naquele servidor, normalmente útil durante testes; sem ele, o registro é global.

## Executar e registrar comandos

```bash
npm start
```

Depois de adicionar ou alterar comandos slash, registre-os novamente:

```bash
npm run deploy-commands
```

Durante o desenvolvimento, use `npm run dev` para reiniciar o processo quando arquivos JavaScript mudarem.

## Comandos disponíveis

- `nuke` / `h!nuke [motivo]`: clona este canal, remove o original e publica uma confirmação. Exige `ManageChannels` do usuário e do bot.
- `lock` / `h!lock [motivo]`: define `SendMessages` e `SendMessagesInThreads` como negados para `@everyone`.
- `unlock` / `h!unlock [motivo]`: remove as negações explícitas dessas permissões para `@everyone`.

`lock` e `unlock` exigem `ManageChannels` do usuário e do bot. O bot também precisa de `SendMessages` para publicar as confirmações. Se o motivo não for informado, os comandos usam uma mensagem padrão que menciona o autor. Slash commands devem ser registrados novamente após a adição de comandos.

## Notificação automática de banimento

O handler `events/guildBanAdd.js` tenta identificar executor e motivo nos Audit Logs e envia ao usuário banido uma mensagem privada com Components V2. O evento requer a intent `GuildModeration`, já habilitada no `index.js`. Para preencher os detalhes dos Audit Logs, o bot precisa da permissão **View Audit Log**; a entrega da DM depende das configurações de privacidade do usuário. Banimentos aplicados pelo próprio bot são ignorados para evitar notificações duplicadas.

## Adicionar comandos

Crie um módulo `.js` dentro de `commands/` (subpastas também são carregadas). Cada módulo exporta `data` (um `SlashCommandBuilder`), `execute(context)` e `prefix.name`; `prefix.aliases` é opcional. A função `execute` é compartilhada pelas duas formas de chamada. `context.options` contém as opções do slash, `context.args` contém os argumentos separados por espaços do comando de prefixo, `context.rawArgs` contém o texto original após o nome do comando, e `context.reply(payload)` envia a resposta em ambos os casos.

Estrutura atual:

```text
.
├── commands/
│   ├── prefix/
│   └── slash/
│       ├── lock.js
│       ├── nuke.js
│       └── unlock.js
├── events/
│   ├── guildBanAdd.js
│   └── ready.js
├── utils/
│   └── channel-lock.js
├── .env.example
├── deploy-commands.js
├── index.js
└── package.json
```

As pastas `commands/prefix/` e `commands/slash/` são apenas organizacionais: módulos de comando podem ficar em qualquer uma delas e são descobertos recursivamente. Para oferecer suporte duplo, defina `prefix.name` no próprio módulo. Ao adicionar opções slash, implemente a leitura equivalente de `context.args` para o comando de prefixo.
