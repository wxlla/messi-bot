const {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  TextDisplayBuilder
} = require('discord.js');

const SEND_MESSAGES = PermissionFlagsBits.SendMessages;
const SEND_MESSAGES_IN_THREADS = PermissionFlagsBits.SendMessagesInThreads;
const MANAGE_CHANNELS = PermissionFlagsBits.ManageChannels;

function getUser(context) {
  return context.interaction?.user ?? context.message.author;
}

async function replyError(context, content) {
  if (!context.interaction) return context.message.reply({ content });

  const interaction = context.interaction;
  if (interaction.deferred || interaction.replied) {
    return interaction.editReply({ content });
  }
  return interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

function confirmationComponents(action, user, reason) {
  const title = action === 'lock' ? 'Canal Trancado' : 'Canal Destrancado';
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`<:martelo:1579240058769117194> ${title}`)
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `<:autor:1579240064993599598> **Autor:** <@${user.id}>\n` +
        `<:motivo:1579240063198306334> **Motivo:** ${reason}`
      )
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2
  };
}

async function executeChannelLock(context, action) {
  const { interaction, message } = context;

  // Acknowledge slash commands before any operation that may take time.
  if (interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const channel = interaction?.channel ?? message.channel;
  const guild = interaction?.guild ?? message.guild;
  const user = getUser(context);

  if (
    !guild ||
    !channel ||
    ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type) ||
    !channel.permissionOverwrites
  ) {
    await replyError(context, 'Este comando só pode ser usado em um canal de texto do servidor, não em uma thread.');
    return;
  }

  const memberPermissions = interaction
    ? interaction.memberPermissions
    : message.member?.permissions;
  if (!memberPermissions?.has(MANAGE_CHANNELS)) {
    await replyError(context, 'Você não tem permissão para gerenciar canais.');
    return;
  }

  const botMember = guild.members.me ?? await guild.members.fetchMe();
  const botPermissions = channel.permissionsFor(botMember);
  if (!botPermissions?.has(MANAGE_CHANNELS)) {
    await replyError(context, 'Não tenho permissão para gerenciar canais neste canal.');
    return;
  }
  if (!botPermissions.has(PermissionFlagsBits.SendMessages)) {
    await replyError(context, 'Não tenho permissão para enviar mensagens neste canal.');
    return;
  }

  const everyoneOverwrite = channel.permissionOverwrites.cache.get(guild.id);
  const isLocked = Boolean(everyoneOverwrite?.deny.has(SEND_MESSAGES));
  if ((action === 'lock' && isLocked) || (action === 'unlock' && !isLocked)) {
    const status = action === 'lock' ? 'já está trancado' : 'já está destrancado';
    await replyError(context, `Este canal ${status} para @everyone.`);
    return;
  }

  const providedReason = interaction
    ? interaction.options.getString('motivo')
    : context.rawArgs;
  const reasonText = typeof providedReason === 'string' ? providedReason.trim() : '';
  const reason = reasonText || (action === 'lock'
    ? `Canal trancado por <@${user.id}>`
    : `Canal destrancado por <@${user.id}>`);
  const auditReason = reason.slice(0, 512);

  // Post before locking so the bot does not lose its ability to send the required confirmation.
  let confirmation;
  if (action === 'lock') {
    try {
      confirmation = await channel.send(confirmationComponents(action, user, reason));
    } catch (error) {
      console.error('Could not send channel lock confirmation:', error);
      await replyError(context, 'Não consegui enviar a confirmação neste canal. Verifique minhas permissões e tente novamente.');
      return;
    }
  }

  try {
    const permissionChanges = action === 'lock'
      ? { SendMessages: false, SendMessagesInThreads: false }
      : { SendMessages: null, SendMessagesInThreads: null };
    await channel.permissionOverwrites.edit(guild.roles.everyone, permissionChanges, {
      reason: auditReason
    });
  } catch (error) {
    console.error(`Could not ${action} channel:`, error);
    if (confirmation) await confirmation.delete().catch(() => {});
    await replyError(context, `Não foi possível ${action === 'lock' ? 'trancar' : 'destrancar'} o canal. Verifique as permissões e tente novamente.`);
    return;
  }

  if (action === 'unlock') {
    try {
      await channel.send(confirmationComponents(action, user, reason));
    } catch (error) {
      console.error('Channel was unlocked, but its confirmation could not be sent:', error);
      await replyError(context, 'O canal foi destrancado, mas não consegui enviar a confirmação no canal.');
      return;
    }
  }

  if (interaction) {
    await interaction.editReply({
      content: action === 'lock' ? 'Canal trancado com sucesso.' : 'Canal destrancado com sucesso.'
    });
  }
}

module.exports = { executeChannelLock };
