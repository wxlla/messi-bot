const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder
} = require('discord.js');

// Custom emojis; use <:name:id>, or <a:name:id> if an emoji is animated.
const EMOJI_CADEADO = '<:cadeado:1579240009628647516>';
const EMOJI_CHECK = '';
const EMOJI_ERRO = '<:erro:1579240032969957446>';
const UNBAN_REASON = 'Unban all executado pela posse do servidor';
const BUTTON_PREFIX = 'unban_all';

const data = new SlashCommandBuilder()
  .setName('unban_all')
  .setDescription('Abre uma confirmação para desbanir todos os usuários do servidor.');

function containerPayload(text, rows = []) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  if (rows.length) container.addActionRowComponents(...rows);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function errorPayload(text) {
  return containerPayload(`${EMOJI_ERRO} ${text}`);
}

function confirmationPayload(guild, ownerId, total) {
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:confirm:${guild.id}:${ownerId}`)
      .setLabel(`Desbanir ${total}`)
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`${BUTTON_PREFIX}:cancel:${guild.id}:${ownerId}`)
      .setLabel('Cancelar')
      .setStyle(ButtonStyle.Secondary)
  );
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${EMOJI_CADEADO} Desbanir TODO MUNDO?`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`Isso vai remover o ban de **${total}** usuário(s). **Não dá pra desfazer.**`)
    )
    .addActionRowComponents(buttons);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function getGuild(context) {
  return context.interaction?.guild ?? context.message?.guild ?? null;
}

function getExecutorId(context) {
  return context.interaction?.user.id ?? context.message?.author.id;
}

async function execute(context) {
  const guild = getGuild(context);
  if (!guild) {
    const payload = errorPayload('Este comando só pode ser usado em um servidor.');
    return context.interaction ? context.interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }) : context.message.reply(payload);
  }

  const executorId = getExecutorId(context);
  if (executorId !== guild.ownerId) {
    const payload = errorPayload('Apenas o dono do servidor pode usar este comando.');
    return context.interaction ? context.interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }) : context.message.reply(payload);
  }

  let bans;
  try {
    bans = await guild.bans.fetch();
  } catch (error) {
    console.error(`Could not fetch bans for guild ${guild.id}:`, error);
    const payload = errorPayload('Não foi possível consultar os banimentos deste servidor.');
    return context.interaction ? context.interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }) : context.message.reply(payload);
  }

  if (bans.size === 0) {
    const payload = containerPayload(`${EMOJI_CADEADO} Não há usuários banidos neste servidor.`);
    return context.interaction ? context.interaction.reply(payload) : context.message.reply(payload);
  }

  const payload = confirmationPayload(guild, executorId, bans.size);
  return context.interaction ? context.interaction.reply(payload) : context.message.reply(payload);
}

async function handleButton(interaction) {
  const [namespace, action, guildId, ownerId] = interaction.customId.split(':');
  if (namespace !== BUTTON_PREFIX || !['confirm', 'cancel'].includes(action) || !guildId || !ownerId) {
    await interaction.reply({ ...errorPayload('Este botão de confirmação não é válido.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return;
  }

  const guild = interaction.guild;
  if (!guild || guild.id !== guildId || interaction.user.id !== ownerId || interaction.user.id !== guild.ownerId) {
    await interaction.reply({
      ...errorPayload('Apenas o dono do servidor pode usar estes botões.'),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
    });
    return;
  }

  if (action === 'cancel') {
    await interaction.update(containerPayload(`${EMOJI_CADEADO} Ação cancelada. Nenhum usuário foi desbanido.`));
    return;
  }

  await interaction.deferUpdate();
  let bans;
  try {
    bans = await guild.bans.fetch();
  } catch (error) {
    console.error(`Could not refresh bans for guild ${guild.id}:`, error);
    await interaction.message.edit(errorPayload('Não foi possível consultar os banimentos. Nenhum desbanimento foi iniciado.')).catch(() => {});
    return;
  }

  let unbannedCount = 0;
  for (const ban of bans.values()) {
    try {
      await guild.members.unban(ban.user.id, UNBAN_REASON);
      unbannedCount += 1;
    } catch (error) {
      console.error(`Failed to unban ${ban.user.id} in guild ${guild.id}:`, error);
    }
  }

  const result = containerPayload(`${EMOJI_CADEADO} ${EMOJI_CHECK} **${unbannedCount}** desbanido(s).`);
  await interaction.message.edit(result);
}

module.exports = { data, execute, handleButton };
