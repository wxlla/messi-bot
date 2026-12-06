const {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  SeparatorBuilder,
  TextDisplayBuilder
} = require('discord.js');

const data = new SlashCommandBuilder()
  .setName('nuke')
  .setDescription('Clona este canal e remove o canal original.')
  .addStringOption((option) =>
    option
      .setName('motivo')
      .setDescription('Motivo exibido na confirmação do nuke.')
      .setMaxLength(1000)
      .setRequired(false)
  );

function getUser(context) {
  return context.interaction?.user ?? context.message.author;
}

async function respond(context, content) {
  if (context.interaction) {
    if (context.interaction.deferred || context.interaction.replied) {
      return context.interaction.editReply({ content });
    }
    return context.interaction.reply({ content, flags: MessageFlags.Ephemeral });
  }
  return context.message.reply({ content });
}

function buildConfirmation(user, motivoFinal) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent('<:martelo:1579240058769117194> Canal Nukado')
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `<:autor:1579240064993599598> **Autor:** <@${user.id}>\n` +
        `<:motivo:1579240063198306334> **Motivo:** ${motivoFinal}`
      )
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2
  };
}

async function execute(context) {
  const { interaction, message } = context;

  // Acknowledge the interaction before the current channel is removed.
  if (interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }

  const channel = interaction?.channel ?? message.channel;
  const guild = interaction?.guild ?? message.guild;
  const user = getUser(context);

  if (!guild || !channel || channel.type === ChannelType.DM || channel.isThread?.() || !channel.isTextBased() || typeof channel.clone !== 'function') {
    await respond(context, 'Este comando só pode ser usado em um canal de texto de um servidor.');
    return;
  }

  const member = interaction?.member ?? message.member;
  const memberHasPermission = interaction
    ? interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)
    : member?.permissions?.has(PermissionFlagsBits.ManageChannels);

  if (!memberHasPermission) {
    await respond(context, 'Você não tem permissão para gerenciar canais.');
    return;
  }

  const botMember = guild.members.me ?? await guild.members.fetchMe();
  const botPermissions = channel.permissionsFor(botMember);
  if (!botPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await respond(context, 'Não tenho permissão para gerenciar canais neste canal.');
    return;
  }
  if (!botPermissions.has(PermissionFlagsBits.SendMessages)) {
    await respond(context, 'Não tenho permissão para enviar a confirmação neste canal.');
    return;
  }

  const inputReason = interaction
    ? interaction.options.getString('motivo')
    : context.rawArgs;
  const enteredReason = typeof inputReason === 'string' ? inputReason.trim() : '';
  const motivoFinal = enteredReason || `Nuke executado por <@${user.id}>`;
  // Discord limits audit-log reasons to 512 characters; keep the displayed reason intact.
  const auditReason = motivoFinal.slice(0, 512);

  let replacement;
  try {
    replacement = await channel.clone({
      name: channel.name,
      position: channel.position,
      reason: auditReason
    });
    await channel.delete(auditReason);
  } catch (error) {
    console.error('Failed to clone or delete channel during nuke:', error);
    if (replacement && !channel.deleted) {
      await replacement.delete('Cleaning up failed nuke operation').catch(() => {});
    }
    await respond(context, 'Não foi possível concluir o nuke. Verifique as permissões e tente novamente.');
    return;
  }

  try {
    await replacement.send(buildConfirmation(user, motivoFinal));
  } catch (error) {
    console.error('Channel was replaced, but the nuke confirmation could not be sent:', error);
    await respond(context, `O canal foi nukado, mas não consegui enviar a confirmação em ${replacement}.`);
    return;
  }

  if (interaction) {
    await interaction.editReply({ content: `Canal nukado com sucesso: ${replacement}.` });
  }
}

module.exports = {
  data,
  prefix: { name: 'nuke' },
  execute
};
