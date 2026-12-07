const path = require('node:path');
const fs = require('node:fs');
const {
  Client,
  Collection,
  GatewayIntentBits,
  Events,
  REST,
  Routes,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder
} = require('discord.js');
const unbanAllCommand = require('./commands/slash/unban_all');
const callCommand = require('./commands/slash/call');
const gerenciarCommand = require('./commands/slash/gerenciar');
const clCommand = require('./commands/prefix/cl');
const boosterProtection = require('./utils/booster-protection');
require('dotenv').config();

const PREFIX = process.env.PREFIX || 'h!';
const TOKEN = process.env.TOKEN;
const ENABLED_COMMANDS = new Set(['lock', 'nuke', 'unlock', 'unban_all', 'call', 'gerenciar']);

if (!TOKEN) {
  console.error('Missing TOKEN. Copy .env.example to .env and add your Discord bot token.');
  process.exit(1);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMembers]
});
client.prefix = PREFIX;
client.commands = new Collection();
client.prefixCommands = new Collection();

function logError(step, err) {
  console.error(step, { message: err?.message, code: err?.code, rawError: err?.rawError });
}

function loadCommands(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      loadCommands(fullPath);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    if (!ENABLED_COMMANDS.has(path.basename(entry.name, '.js'))) continue;
    const command = require(fullPath);
    if (!command.data?.name || !ENABLED_COMMANDS.has(command.data.name) || typeof command.execute !== 'function') continue;
    if (client.commands.has(command.data.name)) throw new Error(`Duplicate active command name: ${command.data.name}`);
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

function loadReadyEvent() {
  const readyPath = path.join(__dirname, 'events', 'ready.js');
  if (!fs.existsSync(readyPath)) return;
  const event = require(readyPath);
  if (event.name === Events.ClientReady && typeof event.execute === 'function') {
    client.once(event.name, (...args) => event.execute(...args, client));
  }
}

loadCommands(path.join(__dirname, 'commands'));
loadReadyEvent();

function collectSlashCommands() {
  const commands = new Map();
  for (const command of client.commands.values()) {
    if (typeof command.data?.toJSON !== 'function') continue;
    const json = command.data.toJSON();
    if (ENABLED_COMMANDS.has(json.name)) commands.set(json.name, json);
  }
  return [...commands.values()];
}

async function synchronizeSlashCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  const applicationId = client.user.id;
  const commands = collectSlashCommands();
  const selectedGuildId = process.env.GUILD_ID?.trim();
  if (selectedGuildId) {
    await rest.put(Routes.applicationGuildCommands(applicationId, selectedGuildId), { body: commands });
    await rest.put(Routes.applicationCommands(applicationId), { body: [] });
    const others = [...client.guilds.cache.values()].filter((guild) => guild.id !== selectedGuildId);
    const results = await Promise.allSettled(others.map((guild) => rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: [] })));
    results.forEach((result, index) => {
      if (result.status === 'rejected') logError(`[slash cleanup] guild ${others[index].id}`, result.reason);
    });
  } else {
    await rest.put(Routes.applicationCommands(applicationId), { body: commands });
    const guilds = [...client.guilds.cache.values()];
    const results = await Promise.allSettled(guilds.map((guild) => rest.put(Routes.applicationGuildCommands(applicationId, guild.id), { body: [] })));
    results.forEach((result, index) => {
      if (result.status === 'rejected') logError(`[slash cleanup] guild ${guilds[index].id}`, result.reason);
    });
  }
  console.log(`Synchronized ${commands.length} unique slash command(s).`);
}

client.once(Events.ClientReady, async () => {
  try {
    await synchronizeSlashCommands();
  } catch (err) {
    logError('[ClientReady] slash registration failed', err);
  }
  for (const guild of client.guilds.cache.values()) await boosterProtection.hydrateGuild(guild);
});

client.on(Events.GuildMemberAdd, (member) => {
  try { boosterProtection.rememberMember(member); }
  catch (err) { boosterProtection.logError('GuildMemberAdd booster snapshot', err); }
});
client.on(Events.GuildMemberUpdate, (_oldMember, newMember) => {
  try { boosterProtection.rememberMember(newMember); }
  catch (err) { boosterProtection.logError('GuildMemberUpdate booster snapshot', err); }
});
client.on(Events.GuildBanAdd, async (ban) => {
  try { await boosterProtection.handleGuildBanAdd(ban); }
  catch (err) { boosterProtection.logError('GuildBanAdd listener', err); }
});
client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  try { await callCommand.handleVoiceStateUpdate(oldState, newState); }
  catch (err) { logError('[voiceStateUpdate] call management failed', err); }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton() && interaction.customId.startsWith('gerenciar:')) {
    try {
      await gerenciarCommand.handleButton(interaction);
    } catch (err) {
      logError('[gerenciar button] failed', err);
      const container = new ContainerBuilder().setAccentColor(0x9b00ff)
        .addTextDisplayComponents(new TextDisplayBuilder().setContent('Não foi possível processar esta ação.'));
      const payload = { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
      if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[gerenciar button] error reply failed', replyErr));
      else await interaction.followUp(payload).catch((replyErr) => logError('[gerenciar button] error follow-up failed', replyErr));
    }
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('unban_all:')) {
    try { await unbanAllCommand.handleButton(interaction); }
    catch (err) {
      logError('[unban_all button] failed', err);
      const container = new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent('<:erro:1579240032969957446> Não foi possível concluir esta ação.'));
      const payload = { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
      if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[unban_all error reply]', replyErr));
      else await interaction.followUp(payload).catch((replyErr) => logError('[unban_all error follow-up]', replyErr));
    }
    return;
  }

  if (interaction.isButton() && interaction.customId.startsWith('call:')) {
    try { await callCommand.handleButton(interaction); }
    catch (err) {
      logError('[call button] failed', err);
      const payload = { ...callCommand.makeFeedbackPayload('Falha ao processar o botão.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
      if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[call error reply]', replyErr));
      else await interaction.followUp(payload).catch((replyErr) => logError('[call error follow-up]', replyErr));
    }
    return;
  }

  if (interaction.isUserSelectMenu() && interaction.customId.startsWith('callselect:')) {
    try { await callCommand.handleUserSelect(interaction); }
    catch (err) {
      logError('[call user select] failed', err);
      const payload = { ...callCommand.makeFeedbackPayload('Falha ao processar o usuário selecionado.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
      if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[call select error reply]', replyErr));
      else await interaction.followUp(payload).catch((replyErr) => logError('[call select error follow-up]', replyErr));
    }
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('callmodal:')) {
    try { await callCommand.handleModal(interaction); }
    catch (err) {
      logError('[call modal] failed', err);
      const payload = { ...callCommand.makeFeedbackPayload('Falha ao processar o formulário.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
      if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[call modal error reply]', replyErr));
      else await interaction.followUp(payload).catch((replyErr) => logError('[call modal error follow-up]', replyErr));
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;
  const command = client.commands.get(interaction.commandName);
  if (!command) {
    await interaction.reply({ content: 'Esse comando não está disponível.', ephemeral: true });
    return;
  }
  try {
    await command.execute({
      client, interaction, message: null, options: interaction.options, args: [], rawArgs: '',
      commandName: interaction.commandName,
      reply: (payload) => interaction.reply(payload),
      deferReply: (payload) => interaction.deferReply(payload),
      editReply: (payload) => interaction.editReply(payload),
      followUp: (payload) => interaction.followUp(payload)
    });
  } catch (err) {
    logError(`[slash /${interaction.commandName}] failed`, err);
    const payload = { content: 'Ocorreu um erro ao executar este comando.', ephemeral: true };
    if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('[slash error reply]', replyErr));
    else await interaction.followUp(payload).catch((replyErr) => logError('[slash error follow-up]', replyErr));
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.content.startsWith('!')) return;
  const match = clCommand.COMMAND_PATTERN.exec(message.content);
  if (!match) return;
  try { await clCommand.execute(message, match[1] ?? ''); }
  catch (err) { logError('[!cl] command execution failed', err); }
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
      client, interaction: null, message, options: null,
      args: trimmedArgs ? trimmedArgs.split(/\s+/) : [], rawArgs,
      commandName: command.data.name,
      reply: (payload) => message.reply(payload),
      deferReply: async () => null,
      editReply: async (payload) => message.reply(payload),
      followUp: (payload) => message.reply(payload)
    });
  } catch (err) {
    logError(`[prefix ${PREFIX}${rawName}] failed`, err);
    await message.reply('Ocorreu um erro ao executar este comando.').catch((replyErr) => logError('[prefix error reply]', replyErr));
  }
});

client.login(TOKEN).catch((err) => {
  logError('[login] failed', err);
  process.exitCode = 1;
});
