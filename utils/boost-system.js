const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');
const { PermissionFlagsBits } = require('discord.js');

const databaseDirectory = path.join(__dirname, '..', 'data');
fs.mkdirSync(databaseDirectory, { recursive: true });
const db = new Database(path.join(databaseDirectory, 'boosters.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS guild_roles (
    guild_id TEXT PRIMARY KEY,
    role_id TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boosters (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    ban_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS member_role_snapshots (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    highest_role_position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const statements = {
  getRole: db.prepare('SELECT role_id FROM guild_roles WHERE guild_id = ?'),
  setRole: db.prepare(`INSERT INTO guild_roles (guild_id, role_id) VALUES (?, ?)
    ON CONFLICT(guild_id) DO UPDATE SET role_id = excluded.role_id`),
  getBooster: db.prepare('SELECT active, ban_count FROM boosters WHERE guild_id = ? AND user_id = ?'),
  listBoosters: db.prepare('SELECT user_id FROM boosters WHERE guild_id = ? AND active = 1'),
  activate: db.prepare(`INSERT INTO boosters (guild_id, user_id, active, ban_count) VALUES (?, ?, 1, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET active = 1,
    ban_count = CASE WHEN ? = 1 THEN 0 ELSE boosters.ban_count END`),
  deactivate: db.prepare(`INSERT INTO boosters (guild_id, user_id, active, ban_count) VALUES (?, ?, 0, 0)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET active = 0, ban_count = 0`),
  incrementBan: db.prepare('UPDATE boosters SET ban_count = ban_count + 1 WHERE guild_id = ? AND user_id = ? AND active = 1'),
  resetBan: db.prepare('UPDATE boosters SET ban_count = 0 WHERE guild_id = ? AND user_id = ?'),
  saveSnapshot: db.prepare(`INSERT INTO member_role_snapshots (guild_id, user_id, highest_role_position) VALUES (?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET highest_role_position = excluded.highest_role_position`),
  getSnapshot: db.prepare('SELECT highest_role_position FROM member_role_snapshots WHERE guild_id = ? AND user_id = ?')
};

const roleCreationLocks = new Map();
const BAN_ROLE_PERMISSIONS = [PermissionFlagsBits.BanMembers];
const ROLE_REASON = 'Cargo exclusivo de boosters com limite de banimentos';

function isBoosting(member) {
  return Boolean(member?.premiumSince || member?.premiumSinceTimestamp);
}

function getBooster(guildId, userId) {
  return statements.getBooster.get(guildId, userId) ?? null;
}

function isActiveBooster(guildId, userId) {
  return getBooster(guildId, userId)?.active === 1;
}

function setBoosterActive(guildId, userId, resetCounter = false) {
  statements.activate.run(guildId, userId, resetCounter ? 0 : (getBooster(guildId, userId)?.ban_count ?? 0), resetCounter ? 1 : 0);
}

function setBoosterInactive(guildId, userId) {
  statements.deactivate.run(guildId, userId);
}

function saveMemberSnapshot(member) {
  if (!member?.guild || !member.roles?.highest) return;
  statements.saveSnapshot.run(member.guild.id, member.id, member.roles.highest.position);
}

async function getBanRole(guild) {
  const storedId = statements.getRole.get(guild.id)?.role_id;
  let role = storedId ? guild.roles.cache.get(storedId) : null;
  if (!role) role = guild.roles.cache.find((candidate) => candidate.name.trim().toLowerCase() === 'ban');

  if (role) {
    if (!role.permissions.equals(BAN_ROLE_PERMISSIONS)) {
      role = await role.setPermissions(BAN_ROLE_PERMISSIONS, ROLE_REASON);
    }
    statements.setRole.run(guild.id, role.id);
    return role;
  }

  if (roleCreationLocks.has(guild.id)) return roleCreationLocks.get(guild.id);
  const creation = (async () => {
    const created = await guild.roles.create({
      name: 'ban',
      permissions: BAN_ROLE_PERMISSIONS,
      reason: ROLE_REASON
    });
    statements.setRole.run(guild.id, created.id);
    return created;
  })();
  roleCreationLocks.set(guild.id, creation);
  try {
    return await creation;
  } finally {
    roleCreationLocks.delete(guild.id);
  }
}

async function syncGuildBoosters(guild) {
  let members;
  try {
    members = await guild.members.fetch();
  } catch (error) {
    console.error(`Could not fetch members for booster sync in guild ${guild.id}; syncing cached members only:`, error);
    members = guild.members.cache;
  }

  const activeIds = new Set();
  for (const member of members.values()) {
    saveMemberSnapshot(member);
    if (isBoosting(member)) {
      const previouslyActive = isActiveBooster(guild.id, member.id);
      setBoosterActive(guild.id, member.id, !previouslyActive);
      activeIds.add(member.id);
    }
  }

  // Reconcile persisted boosters that are no longer boosting, including members
  // who left while the bot was offline.
  for (const { user_id: userId } of statements.listBoosters.all(guild.id)) {
    if (!activeIds.has(userId)) setBoosterInactive(guild.id, userId);
  }

  if (activeIds.size) {
    try {
      const role = await getBanRole(guild);
      for (const userId of activeIds) {
        const member = members.get(userId);
        if (member && !member.roles.cache.has(role.id)) {
          await member.roles.add(role, 'Sincronização de cargo de booster ativo');
        }
      }
    } catch (error) {
      console.error(`Could not synchronize booster role in guild ${guild.id}:`, error);
    }
  }
}

async function syncAllGuildBoosters(client) {
  for (const guild of client.guilds.cache.values()) {
    await syncGuildBoosters(guild);
  }
}

async function handleMemberBoostUpdate(oldMember, newMember) {
  saveMemberSnapshot(newMember);
  const wasBoosting = isBoosting(oldMember);
  const nowBoosting = isBoosting(newMember);

  if (!wasBoosting && nowBoosting) {
    setBoosterActive(newMember.guild.id, newMember.id, true);
    try {
      const banRole = await getBanRole(newMember.guild);
      await newMember.roles.add(banRole, 'Cargo único entregue ao iniciar boost');
    } catch (error) {
      console.error(`Could not assign booster ban role to ${newMember.id}:`, error);
    }
    return;
  }

  if (wasBoosting && !nowBoosting) {
    setBoosterInactive(newMember.guild.id, newMember.id);
    const roleId = statements.getRole.get(newMember.guild.id)?.role_id;
    const banRole = roleId ? newMember.guild.roles.cache.get(roleId) : null;
    if (banRole && newMember.roles.cache.has(banRole.id)) {
      await newMember.roles.remove(banRole, 'Remoção do cargo após encerramento do boost').catch((error) => {
        console.error(`Could not remove booster ban role from ${newMember.id}:`, error);
      });
    }
    return;
  }

  if (nowBoosting) setBoosterActive(newMember.guild.id, newMember.id, false);
}

function getHighestPosition(guildId, userId) {
  return statements.getSnapshot.get(guildId, userId)?.highest_role_position ?? null;
}

function incrementBanCount(guildId, userId) {
  statements.incrementBan.run(guildId, userId);
  return getBooster(guildId, userId)?.ban_count ?? 0;
}

function resetBanCount(guildId, userId) {
  statements.resetBan.run(guildId, userId);
}

/**
 * Check a proposed bot-command ban before executing it.
 * Returns { permitido: true } or { permitido: false, motivo }.
 */
async function verificarProtecaoBooster(guild, executorId, targetUserId) {
  if (executorId === guild.ownerId) return { permitido: true };

  let targetIsBooster = isActiveBooster(guild.id, targetUserId);
  if (!targetIsBooster) {
    const targetMember = await guild.members.fetch(targetUserId).catch(() => null);
    if (isBoosting(targetMember)) {
      setBoosterActive(guild.id, targetUserId, !isActiveBooster(guild.id, targetUserId));
      saveMemberSnapshot(targetMember);
      targetIsBooster = true;
    }
  }
  if (targetIsBooster) {
    return { permitido: false, motivo: 'Somente o dono do servidor pode banir um booster.' };
  }

  const executor = await guild.members.fetch(executorId).catch(() => null);
  if (!executor || !isActiveBooster(guild.id, executorId)) return { permitido: true };

  const roleId = statements.getRole.get(guild.id)?.role_id;
  if (!roleId || !executor.roles.cache.has(roleId)) return { permitido: true };

  const targetPosition = getHighestPosition(guild.id, targetUserId);
  if (targetUserId === guild.ownerId) {
    return { permitido: false, motivo: 'Boosters não podem banir o dono do servidor.' };
  }
  if (targetPosition !== null && targetPosition >= executor.roles.highest.position) {
    return { permitido: false, motivo: 'Boosters não podem banir membros com cargo igual ou superior ao seu.' };
  }

  const count = getBooster(guild.id, executorId)?.ban_count ?? 0;
  if (count >= 2) return { permitido: false, motivo: 'Você já utilizou os dois banimentos permitidos pelo cargo de booster.' };
  return { permitido: true };
}

async function handleBoosterBan(guild, executor, targetUserId, botUserId) {
  if (!executor || executor.id === botUserId || executor.id === guild.ownerId) {
    return { blocked: false, counted: false };
  }

  if (isActiveBooster(guild.id, targetUserId)) {
    return { blocked: true, reason: 'Somente o dono do servidor pode banir um booster.' };
  }

  const executorMember = await guild.members.fetch(executor.id).catch(() => null);
  if (!executorMember || !isActiveBooster(guild.id, executor.id)) {
    return { blocked: false, counted: false };
  }

  const roleId = statements.getRole.get(guild.id)?.role_id;
  if (!roleId || !executorMember.roles.cache.has(roleId)) return { blocked: false, counted: false };

  const targetPosition = getHighestPosition(guild.id, targetUserId);
  if (targetUserId === guild.ownerId || (targetPosition !== null && targetPosition >= executorMember.roles.highest.position)) {
    return { blocked: true, reason: 'O cargo do alvo é igual ou superior ao seu, ou o alvo é o dono do servidor.' };
  }

  const count = incrementBanCount(guild.id, executor.id);
  if (count >= 2) {
    const banRole = guild.roles.cache.get(roleId);
    if (banRole && executorMember.roles.cache.has(roleId)) {
      await executorMember.roles.remove(banRole, 'Limite de dois banimentos válidos do booster atingido');
    }
    resetBanCount(guild.id, executor.id);
    return { blocked: false, counted: true, limitReached: true };
  }
  return { blocked: false, counted: true, limitReached: false };
}

module.exports = {
  db,
  getBanRole,
  getBooster,
  getHighestPosition,
  handleBoosterBan,
  handleMemberBoostUpdate,
  incrementBanCount,
  isActiveBooster,
  isBoosting,
  resetBanCount,
  saveMemberSnapshot,
  setBoosterActive,
  setBoosterInactive,
  syncAllGuildBoosters,
  verificarProtecaoBooster
};
