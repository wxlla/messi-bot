# Messi Bot

Base para um bot de Discord em Node.js com `discord.js` v14, comandos de prefixo `h!` e Slash Commands com lógica compartilhada.

## Requisitos e configuração

- Node.js 20 ou superior.
- Configure o bot no [Discord Developer Portal](https://discord.com/developers/applications).
- Ative **Message Content Intent** para comandos com prefixo.
- Copie `.env.example` para `.env` e preencha `TOKEN` (e `CLIENT_ID` para `npm run deploy-commands`).

```bash
npm install
cp .env.example .env
npm start
```

Ao ficar online, o bot registra automaticamente os Slash Commands carregados em `commands/`: sincroniza o conjunto global e, para disponibilidade imediata, sincroniza também cada servidor em que está presente. A permissão de instalar comandos da aplicação é necessária. Também é possível executar manualmente `npm run deploy-commands`.

## Comandos disponíveis

- `/cargo [usuario]` e `h!cargo [@usuário ou ID]`: painel de cargos; apenas membros com cargo `manager` podem abrir e operar o próprio painel. O alvo é opcional e, quando omitido, é o próprio autor.
- `/nuke [motivo]` e `h!nuke [motivo]`: substitui o canal atual por uma cópia.
- `/lock [motivo]` e `h!lock [motivo]`: bloqueia mensagens de `@everyone`.
- `/unlock [motivo]` e `h!unlock [motivo]`: remove o bloqueio explícito de `@everyone`.

O bot precisa das permissões pertinentes às operações (incluindo **Manage Roles** para o painel `cargo`).

## Notificações de banimento

O handler `events/guildBanAdd.js` tenta obter executor e motivo nos Audit Logs e envia uma notificação Components V2 por DM ao usuário banido. O bot precisa da permissão **View Audit Log** para ler os detalhes; se a DM estiver bloqueada, o erro é tratado sem interromper o bot.
