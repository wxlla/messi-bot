# Messi Bot

Base para um bot de Discord em Node.js com `discord.js` v14, comandos slash e comandos de prefixo `h!` compartilhando a mesma implementação.

## Requisitos

- Node.js 20 ou superior
- Uma aplicação e um bot criados no [Discord Developer Portal](https://discord.com/developers/applications)
- No portal, habilite **Message Content Intent** em *Bot → Privileged Gateway Intents* para receber comandos com prefixo.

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

## Comando nuke

O comando `nuke` funciona como `/nuke [motivo]` e `h!nuke [motivo]`. Ele exige `ManageChannels` do usuário e do bot, clona as configurações do canal atual, apaga o canal antigo e publica a confirmação no canal substituto. O bot também precisa de `SendMessages` no canal para publicar a confirmação. O motivo é opcional; se omitido, a confirmação menciona o autor.

## Adicionar comandos

Crie um módulo `.js` dentro de `commands/` (subpastas também são carregadas). Cada módulo exporta `data` (um `SlashCommandBuilder`), `execute(context)` e `prefix.name`; `prefix.aliases` é opcional. A função `execute` é compartilhada pelas duas formas de chamada. `context.options` contém as opções do slash, `context.args` contém os argumentos separados por espaços do comando de prefixo, `context.rawArgs` contém o texto original após o nome do comando, e `context.reply(payload)` envia a resposta em ambos os casos.

Estrutura atual:

```text
.
├── commands/
│   ├── prefix/
│   └── slash/
│       └── nuke.js
├── events/
│   └── ready.js
├── .env.example
├── deploy-commands.js
├── index.js
└── package.json
```

As pastas `commands/prefix/` e `commands/slash/` são apenas organizacionais: módulos de comando podem ficar em qualquer uma delas e são descobertos recursivamente. Para oferecer suporte duplo, defina `prefix.name` no próprio módulo. Ao adicionar opções slash, implemente a leitura equivalente de `context.args` para o comando de prefixo.
