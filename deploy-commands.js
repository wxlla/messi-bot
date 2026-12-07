const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');
require('dotenv').config();

const { TOKEN, CLIENT_ID, GUILD_ID } = process.env;
const ENABLED_COMMANDS = new Set(['lock', 'nuke', 'unlock', 'unban_all']);
if (!TOKEN || !CLIENT_ID) {
  console.error('Missing TOKEN or CLIENT_ID. Configure them in .env.');
  process.exit(1);
}

const commandMap = new Map();
const commandsDirectory = path.join(__dirname, 'commands');
function collectCommands(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectCommands(fullPath);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    if (!ENABLED_COMMANDS.has(path.basename(entry.name, '.js'))) continue;
    const command = require(fullPath);
    if (!ENABLED_COMMANDS.has(command.data?.name) || typeof command.data?.toJSON !== 'function') continue;
    const json = command.data.toJSON();
    commandMap.set(json.name, json);
  }
}

async function deployCommands() {
  collectCommands(commandsDirectory);
  const commands = [...commandMap.values()];
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  if (GUILD_ID?.trim()) {
    const guildId = GUILD_ID.trim();
    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, guildId), { body: commands });
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: [] });
    console.log(`Registered ${commands.length} unique slash command(s) in guild ${guildId}; global commands cleared.`);
  } else {
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log(`Registered ${commands.length} unique global slash command(s). Guild-specific commands are cleared automatically when the bot starts.`);
  }
}

deployCommands().catch((error) => {
  console.error('Failed to register slash commands:', error);
  process.exitCode = 1;
});
