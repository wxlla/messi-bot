const {
  ContainerBuilder,
  MessageFlags,
  PermissionsBitField,
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder
} = require('discord.js');

// Custom emoji constants: use <:name:id>, or <a:name:id> for animated emoji.
const EMOJI_USUARIO = '<:usuario:1579240064993599598>';
const EMOJI_AUTOR = '<:autor:1579240058769117194>';
const EMOJI_MOTIVO = '<:motivo:1579287357096468621>';
const EMOJI_ERRO = '<:erro:1579240032969957446>';
const ACCENT_COLOR = 0x9b00ff;
const BAN_REASON_DEFAULT = 'Não informado';

const data = new SlashCommandBuilder()
  .setName('kick')
  .setDescription('Bane um usuário do servidor.')
  .addUserOption((option) =>
    option.setName('usuario').setDescription('Usuário ou membro que será banido.').setRequired(true)
  )
  .addStringOption((option) =>
    option.setName('motivo').setDescription('Motivo do banimento.').setMaxLength(512).setRequired(false)
  );

function errorPayload(message) {
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${EMOJI_ERRO} **| ${message}**`)
    );
  return { components: [container], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

function successPayload(guild, targetUser, executor, reason) {
  const content =
    `${EMOJI_USUARIO} **Usuário Banido:**\n` +
    `<@${targetUser.id}>${targetUser.username}\n\n` +
    `${EMOJI_AUTOR} **Autor do Banimento:**\n` +
    `<@${executor.id}>${executor.username}`;
  const section = new SectionBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(content)
  );
  const iconURL = guild.iconURL({ extension: 'png', size: 512 });
  if (iconURL) section.setThumbnailAccessory(new ThumbnailBuilder().setURL(iconURL));

  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${guild.name} - Blacklist`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addSectionComponents(section)
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`${EMOJI_MOTIVO} **Motivo:**\n${reason}`)
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }
  };
}

function getReason(context) {
  if (context.interaction) return context.interaction.options.getString('motivo')?.trim() || BAN_REASON_DEFAULT;
  const args = context.args ?? [];
  return args.slice(1).join(' ').trim() || BAN_REASON_DEFAULT;
}

async function sendError(context, text) {
  const payload = errorPayload(text);
  if (context.interaction) {
    if (context.interaction.deferred || context.interaction.replied) {
      return context.interaction.editReply(payload);
    }
    return context.interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  }
  return context.message.reply(payload);
}

async function execute(context) {
  const guild = context.interaction?.guild ?? context.message?.guild;
  if (!guild) {
    await sendError(context, 'Este comando só pode ser usado em um servidor.');
    return;
  }

  const executorUser = context.interaction?.user ?? context.message.author;
  const executor = await guild.members.fetch(executorUser.id).catch(() => null);
  if (!executor) {
    await sendError(context, 'Não foi possível localizar quem executou o comando no servidor.');
    return;
  }

  const isOwner = executor.id === guild.ownerId;
  if (!isOwner && !executor.permissions.has(PermissionsBitField.Flags.BanMembers)) {
    await sendError(context, 'Você precisa da permissão Banir Membros para usar este comando.');
    return;
  }

  const targetUser = context.interaction
    ? context.interaction.options.getUser('usuario', true)
    : await resolvePrefixTarget(context);
  if (!targetUser) {
    await sendError(context, 'Uso: `h!kick <@usuário ou ID> [motivo]`.');
    return;
  }

  const botUserId = context.client.user.id;
  if (targetUser.id === executor.id) {
    await sendError(context, 'Você não pode banir a si mesmo.');
    return;
  }
  if (targetUser.id === botUserId) {
    await sendError(context, 'Você não pode banir o bot.');
    return;
  }
  if (targetUser.id === guild.ownerId) {
    await sendError(context, 'O dono do servidor não pode ser banido.');
    return;
  }

  const targetMember = await guild.members.fetch(targetUser.id).catch(() => null);
  if (targetMember && targetMember.roles.highest.position >= executor.roles.highest.position) {
    await sendError(context, 'Você não pode banir um membro com cargo igual ou superior ao seu.');
    return;
  }
  if (targetMember && !targetMember.bannable) {
    await sendError(context, 'Não posso banir este membro. Verifique a hierarquia de cargos e as permissões do bot.');
    return;
  }

  const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
  if (!botMember?.permissions.has(PermissionsBitField.Flags.BanMembers)) {
    await sendError(context, 'O bot não tem a permissão Banir Membros neste servidor.');
    return;
  }

  const reason = getReason(context).slice(0, 512);
  try {
    await guild.members.ban(targetUser.id, { reason });
  } catch (error) {
    console.error(`Could not ban ${targetUser.id} in guild ${guild.id}:`, error);
    await sendError(context, 'Não foi possível banir esse usuário. Verifique as permissões e tente novamente.');
    return;
  }

  const payload = successPayload(guild, targetUser, executorUser, reason);
  if (context.interaction) {
    if (context.interaction.deferred || context.interaction.replied) await context.interaction.editReply(payload);
    else await context.interaction.reply(payload);
  } else {
    await context.message.reply(payload);
  }
}

async function resolvePrefixTarget(context) {
  const mention = context.message.mentions.users.first();
  if (mention) return mention;
  const firstArgument = context.args?.[0];
  if (!firstArgument) return null;
  const id = firstArgument.replace(/[<@!>]/g, '');
  if (!/^\d{17,20}$/.test(id)) return null;
  return context.client.users.fetch(id).catch(() => null);
}

module.exports = {
  data,
  prefix: { name: 'kick' },
  execute
};
