const {
  AuditLogEvent,
  ContainerBuilder,
  Events,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder
} = require('discord.js');
const {
  getBooster,
  handleBoosterBan,
  isActiveBooster,
  isBoosting,
  saveMemberSnapshot,
  setBoosterActive
} = require('../utils/boost-system');

// Replace this with your custom emoji markup, e.g. <:erro:123456789012345678>
const EMOJI_ERRO = '<:erro:ID_DO_EMOJI>';
const BOOST_LOG_CHANNEL_ID = process.env.BOOST_LOG_CHANNEL_ID;
const AUTOMATIC_UNBAN_REASON = 'Proteção automática: boosters só podem ser banidos pelo dono do servidor.';

function formatRequestedAt(date = new Date()) {
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
  return `Hoje às ${time}`;
}

function buildBlockMessage(executor) {
  const footer = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`Requested by ${executor.username} | ${formatRequestedAt()}`)
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(executor.displayAvatarURL({ extension: 'png', size: 128 })));
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${EMOJI_ERRO} **| Você não pode banir um booster do servidor.**`)
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addSectionComponents(footer);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

async function findBanAuditEntry(guild, userId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 6 });
    const now = Date.now();
    return logs.entries.find((entry) =>
      entry.target?.id === userId && now - entry.createdTimestamp < 30_000
    ) ?? null;
  } catch (error) {
    console.error(`Could not read ban audit logs for guild ${guild.id}:`, error);
    return null;
  }
}

async function notifyBlockedBan(guild, executor, client, reason) {
  const payload = buildBlockMessage(executor);
  const configuredChannel = BOOST_LOG_CHANNEL_ID ? guild.channels.cache.get(BOOST_LOG_CHANNEL_ID) : null;
  const channel = configuredChannel ?? guild.systemChannel;
  if (channel?.isTextBased() && channel.permissionsFor(guild.members.me)?.has('SendMessages')) {
    await channel.send(payload).catch((error) => console.error('Could not send booster protection notice to a channel:', error));
  }
  if (!configuredChannel && executor) {
    await executor.send(payload).catch((error) => console.warn(`Could not DM staff member ${executor.id}:`, error));
  }
  if (reason) console.warn(`Blocked booster ban in ${guild.id}: ${reason}`);
}

module.exports = {
  name: Events.GuildBanAdd,
  async execute(ban, client) {
    const { guild } = ban;
    const entry = await findBanAuditEntry(guild, ban.user.id);
    const executor = entry?.executor ?? null;

    // Bot-command bans must call client.verificarProtecaoBooster before the REST ban.
    // Do not undo the bot's own approved action here.
    if (executor?.id && executor.id === client.user?.id) return;

    let wasBooster = isActiveBooster(guild.id, ban.user.id);
    if (!wasBooster) {
      const cachedMember = guild.members.cache.get(ban.user.id);
      if (isBoosting(cachedMember)) {
        setBoosterActive(guild.id, ban.user.id, true);
        saveMemberSnapshot(cachedMember);
        wasBooster = true;
      }
    }

    if (wasBooster && executor?.id !== guild.ownerId) {
      await guild.members.unban(ban.user.id, AUTOMATIC_UNBAN_REASON).catch((error) => {
        console.error(`Could not undo unauthorized ban of booster ${ban.user.id}:`, error);
      });
      await notifyBlockedBan(guild, executor, client, AUTOMATIC_UNBAN_REASON);
      return;
    }

    if (executor) {
      let result;
      try {
        result = await handleBoosterBan(guild, executor, ban.user.id, client.user?.id);
      } catch (error) {
        console.error(`Could not apply booster ban allowance in guild ${guild.id}:`, error);
        result = { blocked: false };
      }
      if (result.blocked) {
        await guild.members.unban(ban.user.id, AUTOMATIC_UNBAN_REASON).catch((error) => {
          console.error(`Could not undo invalid booster ban ${ban.user.id}:`, error);
        });
        await notifyBlockedBan(guild, executor, client, result.reason);
        return;
      }
      if (result.limitReached) {
        console.log(`Booster ${executor.id} reached the two-ban limit in guild ${guild.id}; role removed.`);
      }
    }

    // Keep the existing automatic ban DM for bans that remain in force.
    const reason = entry?.reason?.trim() || 'Não informado';
    const dateTime = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(new Date());
    const notification = new ContainerBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`<:alerta:1579284833337745429> **Blacklist | ${guild.name}**`))
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent('<:alerta:1579284833337745429> Você foi adicionado à blacklist do servidor. Enquanto essa restrição estiver ativa, você não poderá ser desbanido.'))
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `<:adicionado_por:1579240036803547257> **Adicionado por:** ${executor ? `<@${executor.id}>` : 'Equipe de Moderação'}\n` +
        `<:motivo:1579287357096468621> **Motivo:** ${reason}\n` +
        '<:duracao:1579240042373840966> **Duração:** Permanente\n' +
        '<:expira_em:1579240013860704347> **Expira em:** Permanente'
      ))
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`<:data_hora:1579240040716967936> ${dateTime}`));
    await ban.user.send({ components: [notification], flags: MessageFlags.IsComponentsV2 }).catch((error) => {
      console.warn(`Could not send ban notification DM to user ${ban.user.id}:`, error);
    });
  }
};
