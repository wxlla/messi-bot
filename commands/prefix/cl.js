const { ChannelType } = require('discord.js');

const COMMAND_PATTERN = /^!cl(?:\s+([\s\S]*))?$/i;
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

function logError(step, err) {
  console.error(`[!cl] ${step}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError
  });
}

function parseTargetId(argument, message) {
  const mentioned = message.mentions.users.first();
  if (mentioned) return mentioned.id;

  const candidate = String(argument ?? '').trim().replace(/[<@!>]/g, '');
  return /^\d{17,20}$/.test(candidate) ? candidate : null;
}

async function deleteCommandMessage(message) {
  try {
    await message.delete();
  } catch (err) {
    logError('deleting invoking command message', err);
  }
}

function hasAnyRolePermission(member, guild) {
  if (member.id === guild.ownerId) return true;
  return member.roles.cache.some((role) =>
    role.id !== guild.id && role.permissions.bitfield > 0n
  );
}

async function fetchAllGuildTextAndThreads(guild) {
  const channelCollection = await guild.channels.fetch();
  const channels = new Map();

  for (const channel of channelCollection.values()) {
    if (!channel || channel.type === ChannelType.GuildCategory) continue;
    if (channel.isTextBased?.() && channel.messages?.fetch) channels.set(channel.id, channel);

    if (!channel.threads?.fetchActive) continue;
    try {
      const active = await channel.threads.fetchActive();
      for (const thread of active.threads.values()) channels.set(thread.id, thread);
    } catch (err) {
      logError(`fetching active threads for channel ${channel.id}`, err);
    }

    for (const [archiveType, fetchArchived] of [
      ['public', () => channel.threads.fetchArchived({ type: 'public', limit: 100 })],
      ['private', () => channel.threads.fetchArchived({ type: 'private', limit: 100 })]
    ]) {
      try {
        const archived = await fetchArchived();
        for (const thread of archived.threads.values()) channels.set(thread.id, thread);
      } catch (err) {
        // Missing permission to list private archives should not stop other channels.
        logError(`fetching ${archiveType} archived threads for channel ${channel.id}`, err);
      }
    }
  }

  return [...channels.values()];
}

async function fetchRecentMessages(channel) {
  try {
    return await channel.messages.fetch({ limit: 200 });
  } catch (err) {
    logError(`fetching recent messages in channel ${channel.id}`, err);
    return null;
  }
}

async function deleteTargetMessages(channel, messages, targetId) {
  const targetMessages = [...messages.values()].filter((msg) => msg.author?.id === targetId);
  if (targetMessages.length === 0) return;

  const cutoff = Date.now() - FOURTEEN_DAYS_MS;
  const recent = targetMessages.filter((msg) => msg.createdTimestamp >= cutoff);
  const old = targetMessages.filter((msg) => msg.createdTimestamp < cutoff);

  if (recent.length) {
    try {
      await channel.bulkDelete(recent, true);
    } catch (err) {
      logError(`bulk deleting target messages in channel ${channel.id}`, err);
      for (const msg of recent) {
        try {
          await msg.delete();
        } catch (deleteErr) {
          logError(`fallback deleting message ${msg.id} in channel ${channel.id}`, deleteErr);
        }
      }
    }
  }

  for (const msg of old) {
    try {
      await msg.delete();
    } catch (err) {
      logError(`deleting older message ${msg.id} in channel ${channel.id}`, err);
    }
  }
}

async function execute(message, argument) {
  // Always remove the command message, even when the caller is not authorized.
  await deleteCommandMessage(message);

  const guild = message.guild;
  if (!guild) return;

  let member = message.member;
  if (!member) {
    try {
      member = await guild.members.fetch(message.author.id);
    } catch (err) {
      logError('fetching command author membership', err);
      return;
    }
  }

  if (!hasAnyRolePermission(member, guild)) return;

  const targetId = parseTargetId(argument, message);
  if (!targetId) return;

  let channels;
  try {
    channels = await fetchAllGuildTextAndThreads(guild);
  } catch (err) {
    logError('fetching guild channels', err);
    return;
  }

  for (const channel of channels) {
    const messages = await fetchRecentMessages(channel);
    if (messages) await deleteTargetMessages(channel, messages, targetId);
  }
}

module.exports = {
  COMMAND_PATTERN,
  execute
};
