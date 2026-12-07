# Messi Bot

Bot de Discord usando Node.js, `discord.js` 14.28.1 e SQLite.

## Configuração

Requisitos: Node.js 20+, bot configurado no Discord Developer Portal, **Message Content Intent** e **Server Members Intent** habilitados. Configure `TOKEN` e `CLIENT_ID` copiando `.env.example` para `.env`.

```bash
npm install
cp .env.example .env
npm start
```

Slash Commands são registrados automaticamente ao iniciar. O bot precisa das permissões adequadas, especialmente **View Audit Log**, **Manage Roles**, **Ban Members** e acesso ao canal de logs, conforme as funcionalidades usadas. O SQLite persistente é criado em `data/boosters.sqlite`.

`BOOST_LOG_CHANNEL_ID` é opcional. Se não estiver configurado, avisos de proteção são enviados ao canal de sistema se disponível e também é tentado o envio de DM ao executor.

## Proteção de boosters

Boosters ativos são sincronizados no `ClientReady` e persistidos junto com o cargo único `ban`, contadores e snapshots de hierarquia. Ao começar a boost, o membro recebe um cargo `ban` criado/reutilizado com apenas `BanMembers`; ao terminar, o cargo é removido. Cada booster pode realizar até dois banimentos válidos, após os quais perde o cargo e seu contador é zerado.

O dono é a única pessoa autorizada a banir boosters. Para comandos internos de banimento, chame `await client.verificarProtecaoBooster(guild, executorId, targetUserId)` antes da ação; a função retorna `{ permitido: true }` ou `{ permitido: false, motivo }`. Não havia comando de banimento próprio no projeto para integrar diretamente. Banimentos manuais são verificados em `guildBanAdd` e desfeitos quando violam a proteção.

Observação: se o bot conceder o cargo de banimento, o Discord ainda aplicará sua própria hierarquia e permissões; mantenha o cargo do bot acima do cargo `ban`. Habilite **Server Members Intent** para a sincronização completa de membros no início.
