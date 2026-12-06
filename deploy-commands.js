const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');
require('dotenv').config();

const { TOKEN, CLIENT_ID, GUILD_ID } = process.env;
if (!TOKEN || !CLIENT_ID) {
  console.error('Missing TOKEN or CLIENT_ID. Configure them in your .env file.');
  process.exit(1);
}

const commands = [];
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

    const command = require(fullPath);
    if (!command.data?.toJSON || typeof command.execute !== 'function') {
      console.warn(`Skipping invalid command module: ${fullPath}`);
      continue;
    }
    commands.push(command.data.toJSON());
  }
}

async function deployCommands() {
  collectCommands(commandsDirectory);
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
    : Routes.applicationCommands(CLIENT_ID);
  const scope = GUILD_ID ? `guild ${GUILD_ID}` : 'globally';

  console.log(`Registering ${commands.length} slash command(s) ${scope}...`);
  await rest.put(route, { body: commands });
  console.log('Slash commands registered successfully.');
}

deployCommands().catch((error) => {
  console.error('Failed to register slash commands:', error);
  process.exitCode = 1;
});
