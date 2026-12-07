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
const { handleCargoButton } = require('./utils/cargo-panel');
require('dotenv').config();

const PREFIX = process.env.PREFIX || 'h!';
const token = process.env.TOKEN;

if (!token) {
  console.error('Missing TOKEN. Copy .env.example to .env and add your Discord bot token.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildModeration,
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
    if (!command.data?.name || typeof command.execute !== 'function') {
      console.warn(`Skipping invalid command module: ${fullPath}`);
      continue;
    }

    const commandName = command.data.name;
    if (client.commands.has(commandName)) {
      throw new Error(`Duplicate slash command name: ${commandName}`);
    }
    client.commands.set(commandName, command);

    if (command.prefix?.name) {
      const names = [command.prefix.name, ...(command.prefix.aliases || [])];
      for (const name of names) {
        const normalized = name.toLowerCase();
        if (client.prefixCommands.has(normalized)) {
          throw new Error(`Duplicate prefix command or alias: ${normalized}`);
        }
        client.prefixCommands.set(normalized, command);
      }
    }
  }
}

function loadEvents(directory) {
  if (!fs.existsSync(directory)) return;

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      loadEvents(fullPath);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;

    const event = require(fullPath);
    if (!event.name || typeof event.execute !== 'function') {
      console.warn(`Skipping invalid event module: ${fullPath}`);
      continue;
    }

    const handler = (...args) => event.execute(...args, client);
    if (event.once) client.once(event.name, handler);
    else client.on(event.name, handler);
  }
}

loadCommands(path.join(__dirname, 'commands'));
loadEvents(path.join(__dirname, 'events'));

async function registerSlashCommands() {
  const commands = [...client.commands.values()]
    .filter((command) => typeof command.data?.toJSON === 'function')
    .map((command) => command.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(token);

  console.log(`Registering ${commands.length} slash command(s) globally...`);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });

  const guilds = [...client.guilds.cache.values()];
  const results = await Promise.allSettled(
    guilds.map((guild) =>
      rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: commands })
    )
  );
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      console.log(`Slash commands synchronized in guild ${guilds[index].id}.`);
    } else {
      console.error(`Could not synchronize slash commands in guild ${guilds[index].id}:`, result.reason);
    }
  });
  console.log('Global slash command registration completed.');
}

client.once(Events.ClientReady, async () => {
  try {
    await registerSlashCommands();
  } catch (error) {
    console.error('Failed to automatically register slash commands:', error);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton() && interaction.customId.startsWith('cargo:')) {
    try {
      await handleCargoButton(interaction);
    } catch (error) {
      console.error('Error handling cargo panel button:', error);
      const response = { content: 'Não foi possível processar esta ação do painel.', ephemeral: true };
      if (interaction.deferred || interaction.replied) await interaction.followUp(response).catch(() => {});
      else await interaction.reply(response).catch(() => {});
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = client.commands.get(interaction.commandName);
  if (!command) {
    await interaction.reply({ content: 'Esse comando não está disponível no momento.', ephemeral: true });
    return;
  }

  const context = {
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
  };

  try {
    await command.execute(context);
  } catch (error) {
    console.error(`Error executing slash command /${interaction.commandName}:`, error);
    const payload = { content: 'Ocorreu um erro ao executar este comando.', ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith(PREFIX)) return;

  const commandText = message.content.slice(PREFIX.length);
  const match = commandText.match(/^\s*(\S+)(?:\s+([\s\S]*))?$/);
  if (!match) return;

  const [, rawName, rawArgs = ''] = match;
  const trimmedArgs = rawArgs.trim();
  const args = trimmedArgs ? trimmedArgs.split(/\s+/) : [];
  const command = client.prefixCommands.get(rawName.toLowerCase());
  if (!command) return;

  const context = {
    client,
    interaction: null,
    message,
    options: null,
    args,
    rawArgs,
    commandName: command.data.name,
    reply: (payload) => message.reply(payload),
    deferReply: async () => null,
    editReply: async (payload) => message.reply(payload),
    followUp: (payload) => message.reply(payload)
  };

  try {
    await command.execute(context);
  } catch (error) {
    console.error(`Error executing prefix command ${PREFIX}${rawName}:`, error);
    await message.reply('Ocorreu um erro ao executar este comando.').catch(() => {});
  }
});

client.login(token).catch((error) => {
  console.error('Failed to log in to Discord:', error);
  process.exitCode = 1;
});
