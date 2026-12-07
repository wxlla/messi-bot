const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const dataDirectory = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDirectory, { recursive: true });
const db = new Database(path.join(dataDirectory, 'calls.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE IF NOT EXISTS active_calls (
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    original_limit INTEGER NOT NULL,
    original_overwrites TEXT NOT NULL,
    PRIMARY KEY (guild_id, channel_id)
  );
  CREATE TABLE IF NOT EXISTS call_access (
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    access_type TEXT NOT NULL CHECK (access_type IN ('allowed', 'blacklist')),
    PRIMARY KEY (guild_id, channel_id, user_id, access_type)
  );
  CREATE TABLE IF NOT EXISTS call_configs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    config_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const queries = {
  getCall: db.prepare('SELECT * FROM active_calls WHERE guild_id = ? AND channel_id = ?'),
  insertCall: db.prepare(`INSERT INTO active_calls (guild_id, channel_id, owner_id, original_limit, original_overwrites)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(guild_id, channel_id) DO NOTHING`),
  updateOwner: db.prepare('UPDATE active_calls SET owner_id = ? WHERE guild_id = ? AND channel_id = ?'),
  deleteCall: db.prepare('DELETE FROM active_calls WHERE guild_id = ? AND channel_id = ?'),
  getAccess: db.prepare('SELECT access_type FROM call_access WHERE guild_id = ? AND channel_id = ? AND user_id = ?'),
  addAccess: db.prepare(`INSERT OR IGNORE INTO call_access (guild_id, channel_id, user_id, access_type) VALUES (?, ?, ?, ?)`),
  removeAccess: db.prepare('DELETE FROM call_access WHERE guild_id = ? AND channel_id = ? AND user_id = ? AND access_type = ?'),
  listBlacklist: db.prepare("SELECT user_id FROM call_access WHERE guild_id = ? AND channel_id = ? AND access_type = 'blacklist'"),
  clearAccess: db.prepare('DELETE FROM call_access WHERE guild_id = ? AND channel_id = ?'),
  saveConfig: db.prepare(`INSERT INTO call_configs (guild_id, user_id, config_json, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET config_json = excluded.config_json, updated_at = CURRENT_TIMESTAMP`),
  getConfig: db.prepare('SELECT config_json FROM call_configs WHERE guild_id = ? AND user_id = ?')
};

function logError(step, err) {
  console.error(`[call-system] ${step}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError
  });
}

function serializeOverwrites(channel) {
  return channel.permissionOverwrites.cache.map((overwrite) => ({
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString()
  }));
}

function getActiveCall(guildId, channelId) {
  return queries.getCall.get(guildId, channelId) ?? null;
}

function snapshotCall(channel, ownerId) {
  const overwrites = serializeOverwrites(channel);
  queries.insertCall.run(
    channel.guild.id,
    channel.id,
    ownerId,
    channel.userLimit,
    JSON.stringify(overwrites)
  );
  return getActiveCall(channel.guild.id, channel.id);
}

async function restoreCall(channel, call, reason = 'Restaurando as configurações originais da call') {
  if (!call) return;
  const originalOverwrites = JSON.parse(call.original_overwrites);
  await channel.setUserLimit(call.original_limit, reason);
  await channel.permissionOverwrites.set(originalOverwrites, reason);
  queries.deleteCall.run(call.guild_id, call.channel_id);
  queries.clearAccess.run(call.guild_id, call.channel_id);
}

function getAccessType(guildId, channelId, userId) {
  return queries.getAccess.get(guildId, channelId, userId)?.access_type ?? null;
}

function addAccess(guildId, channelId, userId, type) {
  queries.addAccess.run(guildId, channelId, userId, type);
}

function removeAccess(guildId, channelId, userId, type) {
  queries.removeAccess.run(guildId, channelId, userId, type);
}

function listBlacklisted(guildId, channelId) {
  return queries.listBlacklist.all(guildId, channelId).map((row) => row.user_id);
}

function saveConfig(guildId, userId, config) {
  queries.saveConfig.run(guildId, userId, JSON.stringify(config));
}

function loadConfig(guildId, userId) {
  const row = queries.getConfig.get(guildId, userId);
  return row ? JSON.parse(row.config_json) : null;
}

module.exports = {
  addAccess,
  db,
  getAccessType,
  getActiveCall,
  listBlacklisted,
  loadConfig,
  logError,
  removeAccess,
  restoreCall,
  saveConfig,
  snapshotCall,
  serializeOverwrites,
  updateOwner: (guildId, channelId, ownerId) => queries.updateOwner.run(ownerId, guildId, channelId)
};
