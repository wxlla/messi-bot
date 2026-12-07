const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');
const {
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  AuditLogEvent
} = require('discord.js');

// Preencha com o emoji personalizado de X. Fallback é usado enquanto estiver vazio.
const EMOJI_X = '';
const EMOJI_ERRO = '<:erro:1579240032969957446>';
const ACCENT_COLOR = 0x9b00ff;
const AUDIT_LOG_MAX_AGE_MS = 15_000;

const dataDirectory = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDirectory, { recursive: true });
const db = new Database(path.join(dataDirectory, 'booster-protection.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS booster_members (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (guild_id, user_id)
  )
`);

const upsertBooster = db.prepare(`
  INSERT INTO booster_members (guild_id, user_id, last_seen_at)
  VALUES (?, ?, CURRENT_TIMESTAMP)
  ON CONFLICT(guild_id, user_id) DO UPDATE SET last_seen_at = CURRENT_TIMESTAMP
`);
const removeBooster = db.prepare('DELETE FROM booster_members WHERE guild_id = ? AND user_id = ?');
const isTrackedBooster = db.prepare('SELECT 1 FROM booster_members WHERE guild_id = ? AND user_id = ?');
const replaceGuildBoosters = db.transaction((guildId, userIds) => {
  db.prepare('DELETE FROM booster_members WHERE guild_id = ?').run(guildId);
  for (const userId of userIds) upsertBooster.run(guildId, userId);
});

function logError(step, err) {
  console.error(`[booster-protection] ${step}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError
  });
}

function getPremiumRole(guild) {
  return guild.roles.cache.find((role) => Boolean(role.tags?.premiumSubscriberRole)) ?? null;
}

function isBooster(member) {
  if (!member) return false;
  if (member.premiumSinceTimestamp != null) return true;
  const premiumRole = getPremiumRole(member.guild);
  return Boolean(premiumRole && member.roles.cache.has(premiumRole.id));
}

function hasManagerRole(member) {
  return Boolean(member?.roles?.cache?.some((role) => role.name.trim().toLowerCase() === 'manager'));
}

function isExempt(member) {
  return Boolean(member && (member.id === member.guild.ownerId || hasManagerRole(member)));
}

function rememberMember(member) {
  if (!member?.guild || !member.user) return;
  if (isBooster(member)) upsertBooster.run(member.guild.id, member.id);
  else removeBooster.run(member.guild.id, member.id);
}

async function hydrateGuild(guild) {
  try {
    const members = await guild.members.fetch();
    const boosters = members.filter(isBooster).map((member) => member.id);
    replaceGuildBoosters(guild.id, boosters);
  } catch (err) {
    logError(`initial booster cache for guild ${guild.id}`, err);
  }
}

function trackedAsBooster(guildId, userId) {
  return Boolean(isTrackedBooster.get(guildId, userId));
}

function makeAlertPayload(requesterUser, now = new Date()) {
  const time = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo'
  }).format(now);
  const avatar = requesterUser?.displayAvatarURL?.({ extension: 'png', size: 128 });
  const icon = avatar || requesterUser?.client?.user?.displayAvatarURL?.({ extension: 'png', size: 128 });
  const message = `**${EMOJI_X || EMOJI_ERRO} | Você não pode banir um booster do servidor.**`;
  const section = new SectionBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `Requested by **${requesterUser?.username ?? 'Desconhecido'}** | Hoje às ${time}`
    )
  );
  if (icon) section.setThumbnailAccessory(new ThumbnailBuilder().setURL(icon));

  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(message))
    .addSectionComponents(section);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

async function sendAlert(guild, requesterUser) {
  const channelId = process.env.BOOSTER_ALERT_CHANNEL_ID?.trim();
  const channel = (channelId && guild.channels.cache.get(channelId)) || guild.systemChannel;
  if (!channel?.isTextBased?.() || !channel.send) {
    logError(`no usable alert channel configured for guild ${guild.id}`, new Error('Set BOOSTER_ALERT_CHANNEL_ID or configure a system channel.'));
    return;
  }
  try {
    await channel.send(makeAlertPayload(requesterUser));
  } catch (err) {
    logError(`sending booster alert in channel ${channel.id}`, err);
  }
}

async function findRecentBanAuditEntry(guild, targetId) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 6 });
    const now = Date.now();
    return logs.entries.find((entry) =>
      entry.target?.id === targetId && now - entry.createdTimestamp <= AUDIT_LOG_MAX_AGE_MS
    ) ?? null;
  } catch (err) {
    logError(`fetching ban audit log for user ${targetId}`, err);
    return null;
  }
}

async function handleGuildBanAdd(ban) {
  const { guild, user } = ban;
  try {
    // Prefer a cached member before Discord removes it, then use the persistent booster snapshot.
    const cachedMember = guild.members.cache.get(user.id);
    const booster = isBooster(cachedMember) || trackedAsBooster(guild.id, user.id);
    if (!booster) return;

    const auditEntry = await findRecentBanAuditEntry(guild, user.id);
    if (!auditEntry?.executor) {
      logError(`could not identify executor for booster ban ${user.id}`, new Error('No matching recent MemberBanAdd audit entry.'));
      return;
    }

    const executor = auditEntry.executor;
    let executorMember = guild.members.cache.get(executor.id);
    if (!executorMember) {
      try {
        executorMember = await guild.members.fetch(executor.id);
      } catch (err) {
        logError(`fetching ban executor ${executor.id}`, err);
      }
    }

    const authorized = executor.id === guild.ownerId || hasManagerRole(executorMember);
    if (authorized) return;

    try {
      await guild.members.unban(user.id, 'Reversing unauthorized ban of a server booster');
    } catch (err) {
      logError(`reverting unauthorized booster ban for ${user.id}`, err);
    }
    await sendAlert(guild, executor);
  } catch (err) {
    logError(`handling guildBanAdd for ${user?.id ?? 'unknown user'}`, err);
  }
}

/** Call this before any bot command executes member.ban(). */
async function canBanMember(member, requesterMember, alert = true) {
  if (!member || !isBooster(member)) return true;
  if (isExempt(requesterMember)) return true;
  if (alert) await sendAlert(member.guild, requesterMember?.user);
  return false;
}

module.exports = {
  EMOJI_X,
  canBanMember,
  handleGuildBanAdd,
  hydrateGuild,
  isBooster,
  logError,
  makeAlertPayload,
  rememberMember
};
