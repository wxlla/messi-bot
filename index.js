const path = require('node:path');
const fs = require('node:fs');
const {
  Client,
  Collection,
  GatewayIntentBits,
  Events,
  REST,
  Routes
} = require('discord.js');
require('dotenv').config();

const PREFIX = process.env.PREFIX || 'h!';
const TOKEN = process.env.TOKEN;
const ENABLED_COMMANDS = new Set(['lock', 'nuke', 'unlock']);

if (!TOKEN) {
  console.error('Missing TOKEN. Copy .env.example to .env and add your Discord bot token.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

client.prefix = PREFIX;
client.commands = new Collection();
client.prefixCommands = new Collection();

function loadCommands(directory) {
  if (!fs.existsSync(directory)) return;

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      loadCommands(fullPath);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;

    const command = require(fullPath);
    if (!command.data?.name || !ENABLED_COMMANDS.has(command.data.name) || typeof command.execute !== 'function') continue;

    if (client.commands.has(command.data.name)) {
      throw new Error(`Duplicate active command name: ${command.data.name}`);
    }
    client.commands.set(command.data.name, command);

    if (command.prefix?.name) {
      for (const name of [command.prefix.name, ...(command.prefix.aliases || [])]) {
        const normalized = name.toLowerCase();
        if (client.prefixCommands.has(normalized)) throw new Error(`Duplicate prefix command or alias: ${normalized}`);
        client.prefixCommands.set(normalized, command);
      }
    }
  }
}

// Only the ready event is retained. Old/retired feature event modules are never loaded.
function loadReadyEvent() {
  const readyPath = path.join(__dirname, 'events', 'ready.js');
  if (!fs.existsSync(readyPath)) return;
  const event = require(readyPath);
  if (event.name !== Events.ClientReady || typeof event.execute !== 'function') return;
  client.once(event.name, (...args) => event.execute(...args, client));
}

loadCommands(path.join(__dirname, 'commands'));
loadReadyEvent();

function collectSlashCommands() {
  // Map by command name prevents accidental duplicate registrations from modules.
  const unique = new Map();
  for (const command of client.commands.values()) {
    if (typeof command.data?.toJSON !== 'function') continue;
    const json = command.data.toJSON();
    unique.set(json.name, json);
  }
  return [...unique.values()];
}

async function synchronizeSlashCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  const applicationId = client.user.id;
  const commands = collectSlashCommands();
  const selectedGuildId = process.env.GUILD_ID?.trim();

  if (selectedGuildId) {
    await rest.put(Routes.applicationGuildCommands(applicationId, selectedGuildId), { body: commands });
    await rest.put(Routes.applicationCommands(applicationId), { body: [] });
    const otherGuilds = [...client.guilds.cache.values()].filter((guild) => guild.id !== selectedGuildId);
    const cleanup = await Promise.allSettled(otherGuilds.map((guild) =>
      rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: [] })
    ));
    cleanup.forEach((result, index) => {
      if (result.status === 'rejected') console.error(`Could not clear old commands in guild ${otherGuilds[index].id}:`, result.reason);
    });
    console.log(`Registered ${commands.length} unique slash command(s) in guild ${selectedGuildId}; cleared global and other guild command scopes.`);
    return;
  }

  await rest.put(Routes.applicationCommands(applicationId), { body: commands });
  const guilds = [...client.guilds.cache.values()];
  const cleanup = await Promise.allSettled(guilds.map((guild) =>
    rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: [] })
  ));
  cleanup.forEach((result, index) => {
    if (result.status === 'rejected') console.error(`Could not clear old commands in guild ${guilds[index].id}:`, result.reason);
  });
  console.log(`Registered ${commands.length} unique global slash command(s); cleared guild-specific command scopes.`);
}

client.once(Events.ClientReady, async () => {
  try {
    await synchronizeSlashCommands();
  } catch (error) {
    console.error('Failed to synchronize slash commands:', error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const command = client.commands.get(interaction.commandName);
  if (!command) {
    await interaction.reply({ content: 'Esse comando não está disponível.', ephemeral: true });
    return;
  }

  try {
    await command.execute({
      client,
      interaction,
      message: null,
      options: interaction.options,
      args: [],
      rawArgs: '',
      commandName: interaction.commandName,
      reply: (payload) => interaction.reply(payload),
      deferReply: (payload) => interaction.deferReply(payload),
      editReply: (payload) => interaction.editReply(payload),
      followUp: (payload) => interaction.followUp(payload)
    });
  } catch (error) {
    console.error(`Error executing slash command /${interaction.commandName}:`, error);
    const payload = { content: 'Ocorreu um erro ao executar este comando.', ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;
  const match = message.content.slice(PREFIX.length).match(/^\s*(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return;

  const [, rawName, rawArgs = ''] = match;
  const command = client.prefixCommands.get(rawName.toLowerCase());
  if (!command) return;
  const trimmedArgs = rawArgs.trim();
  try {
    await command.execute({
      client,
      interaction: null,
      message,
      options: null,
      args: trimmedArgs ? trimmedArgs.split(/\s+/) : [],
      rawArgs,
      commandName: command.data.name,
      reply: (payload) => message.reply(payload),
      deferReply: async () => null,
      editReply: async (payload) => message.reply(payload),
      followUp: (payload) => message.reply(payload)
    });
  } catch (error) {
    console.error(`Error executing prefix command ${PREFIX}${rawName}:`, error);
    await message.reply('Ocorreu um erro ao executar este comando.').catch(() => {});
  }
});

client.login(TOKEN).catch((error) => {
  console.error('Failed to log in to Discord:', error);
  process.exitCode = 1;
});
