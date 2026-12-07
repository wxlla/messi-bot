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

// Custom emojis; use <:name:id>, or <a:name:id> for animated emoji.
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

function ephemeralErrorPayload(text) {
  return { ...errorPayload(text), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function confirmationPayload(guild, ownerId, total) {
  const row = new ActionRowBuilder().addComponents(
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
    .addActionRowComponents(row);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function getGuild(context) {
  return context.interaction?.guild ?? context.message?.guild ?? null;
}

function getExecutorId(context) {
  return context.interaction?.user.id ?? context.message?.author.id;
}

async function reply(context, payload) {
  if (context.interaction) return context.interaction.reply(payload);
  return context.message.reply(payload);
}

async function execute(context) {
  const guild = getGuild(context);
  if (!guild) {
    await reply(context, ephemeralErrorPayload('Este comando só pode ser usado em um servidor.'));
    return;
  }

  const ownerId = getExecutorId(context);
  if (ownerId !== guild.ownerId) {
    await reply(context, ephemeralErrorPayload('Apenas o dono do servidor pode usar este comando.'));
    return;
  }

  let bans;
  try {
    bans = await guild.bans.fetch();
  } catch (error) {
    console.error(`Could not fetch bans for guild ${guild.id}:`, error);
    await reply(context, ephemeralErrorPayload('Não foi possível consultar os banimentos deste servidor.'));
    return;
  }

  const total = bans.size;
  if (total === 0) {
    await reply(context, containerPayload(`${EMOJI_CADEADO} Não há usuários banidos neste servidor.`));
    return;
  }

  await reply(context, confirmationPayload(guild, ownerId, total));
}

async function handleButton(interaction) {
  const [namespace, action, guildId, ownerId] = interaction.customId.split(':');
  if (namespace !== BUTTON_PREFIX || !['confirm', 'cancel'].includes(action) || !guildId || !ownerId) {
    await interaction.reply(ephemeralErrorPayload('Este botão de confirmação não é válido.'));
    return;
  }

  const guild = interaction.guild;
  if (!guild || guild.id !== guildId || interaction.user.id !== ownerId || interaction.user.id !== guild.ownerId) {
    await interaction.reply(ephemeralErrorPayload('Apenas o dono do servidor pode usar estes botões.'));
    return;
  }

  if (action === 'cancel') {
    await interaction.update(containerPayload(`${EMOJI_CADEADO} Ação cancelada. Nenhum usuário foi desbanido.`));
    return;
  }

  // Remove the buttons immediately, preventing duplicate clicks while processing.
  await interaction.update(containerPayload(`${EMOJI_CADEADO} Processando a solicitação...`));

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

  await interaction.message.edit(
    containerPayload(`${EMOJI_CADEADO} ${EMOJI_CHECK} **${unbannedCount}** desbanido(s).`)
  );
}

module.exports = {
  data,
  prefix: { name: 'unban_all' },
  execute,
  handleButton
};
