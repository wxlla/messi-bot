const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder
} = require('discord.js');

const ACCENT_COLOR = 0x9b00ff;
const PAGE_SIZE = 4;
const CUSTOM_ID_PREFIX = 'gerenciar:';
const EMOJI_IDS = {
  people: '1579240028817854645',
  roles: '1579240026783613145',
  blocked: '1579240007917641769',
  add: '1579240036803547257',
  info: '1579240040716967936',
  previous: '1579240044089319474',
  next: '1579240034689618001'
};
const emojiCache = new Map();

const data = new SlashCommandBuilder()
  .setName('gerenciar')
  .setDescription('Gerencia os cargos de um membro do servidor.')
  .addUserOption((option) => option
    .setName('usuario')
    .setDescription('Membro cujos cargos deseja gerenciar; padrão: você.')
    .setRequired(false));

function logError(step, err) {
  console.error(`[gerenciar] ${step}`, {
    message: err?.message,
    code: err?.code,
    rawError: err?.rawError
  });
}

async function resolveEmoji(client, emojiId, fallbackEmoji) {
  try {
    let emoji = client.emojis.cache.get(emojiId);
    if (!emoji) {
      if (!emojiCache.has(emojiId)) {
        emojiCache.set(emojiId, client.emojis.fetch(emojiId).catch((err) => {
          logError(`fetch custom emoji ${emojiId}`, err);
          return null;
        }));
      }
      emoji = await emojiCache.get(emojiId);
    }
    if (emoji) return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
  } catch (err) {
    logError(`resolve custom emoji ${emojiId}`, err);
  }
  return fallbackEmoji;
}

function buttonEmoji(value) {
  const custom = /^<(a?):([^:]+):(\d+)>$/.exec(value);
  return custom
    ? { id: custom[3], name: custom[2], animated: custom[1] === 'a' }
    : value;
}

function text(content) {
  return new TextDisplayBuilder().setContent(content);
}

function feedback(content) {
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text(content));
  return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function hasManager(member) {
  return member.roles.cache.some((role) => role.name.trim().toLowerCase() === 'manager');
}

function canOpen(member, guild) {
  return member.id === guild.ownerId || hasManager(member) || member.permissions.has(PermissionFlagsBits.ManageRoles);
}

function displayRoles(guild) {
  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed && !role.tags?.botId)
    .sort((a, b) => b.position - a.position || b.id.localeCompare(a.id));
}

function targetRoleMentions(target) {
  const roles = target.roles.cache
    .filter((role) => role.id !== target.guild.id)
    .sort((a, b) => b.position - a.position)
    .map((role) => `<@&${role.id}>`);
  return roles.length ? roles.join(', ') : 'Nenhum';
}

function canAssign(role, executor, target, botMember, guild) {
  const executorIsOwner = executor.id === guild.ownerId;
  const executorCanManage = executor.permissions.has(PermissionFlagsBits.ManageRoles);
  const botCanManage = botMember?.permissions.has(PermissionFlagsBits.ManageRoles);
  const executorHierarchyOkay = executorIsOwner || (
    executorCanManage && role.position < executor.roles.highest.position &&
    target.roles.highest.position < executor.roles.highest.position
  );
  const botHierarchyOkay = Boolean(
    botMember && botCanManage && !role.managed && role.position < botMember.roles.highest.position
  );
  return executorHierarchyOkay && botHierarchyOkay;
}

function makeButton(customId, label, style, emoji, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(label)
    .setStyle(style)
    .setEmoji(buttonEmoji(emoji))
    .setDisabled(disabled);
}

async function buildPanel({ client, guild, executor, target, page }) {
  const roles = displayRoles(guild);
  const pageCount = Math.max(1, Math.ceil(roles.length / PAGE_SIZE));
  const currentPage = Math.max(0, Math.min(page, pageCount - 1));
  const shownRoles = roles.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const [people, roleEmoji, blocked, add, info, previous, next] = await Promise.all([
    resolveEmoji(client, EMOJI_IDS.people, '👥'),
    resolveEmoji(client, EMOJI_IDS.roles, '📋'),
    resolveEmoji(client, EMOJI_IDS.blocked, '🔒'),
    resolveEmoji(client, EMOJI_IDS.add, '➕'),
    resolveEmoji(client, EMOJI_IDS.info, 'ℹ️'),
    resolveEmoji(client, EMOJI_IDS.previous, '◀️'),
    resolveEmoji(client, EMOJI_IDS.next, '▶️')
  ]);

  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text('# GERENCIAR CARGOS'))
    .addTextDisplayComponents(text(`## ${guild.name.toUpperCase()}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(text(`${people} Você <@${executor.id}> está gerenciando os cargos de <@${target.id}>.`))
    .addTextDisplayComponents(text(`${roleEmoji} **Cargos atuais:** ${targetRoleMentions(target)}`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  const botMember = guild.members.me;
  for (const role of shownRoles) {
    const hasRole = target.roles.cache.has(role.id);
    const assignable = !hasRole && canAssign(role, executor, target, botMember, guild);
    const customId = `${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:role:${role.id}:${currentPage}`;
    container
      .addTextDisplayComponents(text(
        `${roleEmoji} **Cargo:** <@&${role.id}>\n` +
        `${people} **Membros:** ${role.members.size}`
      ))
      .addActionRowComponents(new ActionRowBuilder().addComponents(
        assignable
          ? makeButton(`${customId}:add`, 'Adicionar', ButtonStyle.Success, add)
          : makeButton(`${customId}:blocked`, 'Bloqueado', ButtonStyle.Secondary, blocked, true),
        makeButton(`${customId}:info`, 'Info', ButtonStyle.Primary, info)
      ));
  }

  if (pageCount > 1) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addActionRowComponents(new ActionRowBuilder().addComponents(
        makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page:${currentPage - 1}`, 'Anterior', ButtonStyle.Secondary, previous, currentPage === 0),
        makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page-label`, `Página ${currentPage + 1}/${pageCount}`, ButtonStyle.Secondary, info, true),
        makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page:${currentPage + 1}`, 'Próximo', ButtonStyle.Secondary, next, currentPage === pageCount - 1)
      ));
  }

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { users: [], roles: [] }
  };
}

function parseTargetId(rawArgs, message) {
  const mentioned = message.mentions.members.first();
  if (mentioned) return mentioned.id;
  const value = String(rawArgs ?? '').trim().replace(/[<@!>]/g, '');
  if (!value) return message.author.id;
  return /^\d{17,20}$/.test(value) ? value : null;
}

async function fetchMember(guild, userId, stage) {
  try {
    return await guild.members.fetch(userId);
  } catch (err) {
    logError(stage, err);
    return null;
  }
}

async function deleteInvocation(message) {
  try {
    await message.delete();
  } catch (err) {
    logError('deleting h!gerenciar invocation', err);
  }
}

async function sendPrefixPayload(message, payload) {
  try {
    await message.channel.send(payload);
  } catch (err) {
    logError('sending prefix command response', err);
  }
}

async function execute(context) {
  const { client, interaction, message } = context;
  const guild = interaction?.guild ?? message?.guild;
  if (!guild) {
    if (interaction) await interaction.reply(feedback('Este comando só pode ser usado em um servidor.'));
    return;
  }

  if (message) await deleteInvocation(message);

  const executor = await fetchMember(guild, interaction?.user.id ?? message.author.id, 'fetching command executor');
  if (!executor) {
    if (interaction) await interaction.reply(feedback('Não foi possível localizar seu membro no servidor.'));
    else await sendPrefixPayload(message, feedback('Não foi possível localizar seu membro no servidor.'));
    return;
  }
  if (!canOpen(executor, guild)) {
    const payload = feedback('Você precisa de **Gerenciar Cargos**, do cargo **manager** ou ser o dono do servidor para usar este comando.');
    if (interaction) await interaction.reply(payload);
    else await sendPrefixPayload(message, payload);
    return;
  }

  const targetId = interaction
    ? interaction.options.getUser('usuario')?.id ?? executor.id
    : parseTargetId(context.rawArgs, message);
  if (!targetId) {
    const payload = feedback('Informe uma menção ou ID de usuário válido.');
    if (interaction) await interaction.reply(payload);
    else await sendPrefixPayload(message, payload);
    return;
  }

  const target = await fetchMember(guild, targetId, 'fetching target member');
  if (!target) {
    const payload = feedback('Não encontrei esse membro neste servidor.');
    if (interaction) await interaction.reply(payload);
    else await sendPrefixPayload(message, payload);
    return;
  }

  try {
    const panel = await buildPanel({ client, guild, executor, target, page: 0 });
    if (interaction) await interaction.reply(panel);
    else await message.channel.send(panel);
  } catch (err) {
    logError('building or sending role panel', err);
    if (interaction && !interaction.deferred && !interaction.replied) {
      await interaction.reply(feedback('Não foi possível montar o painel de cargos.')).catch((replyErr) => logError('replying after panel failure', replyErr));
    } else if (message) {
      await sendPrefixPayload(message, feedback('Não foi possível montar o painel de cargos.'));
    }
  }
}

async function buildRoleInfo(client, role, target) {
  const roleEmoji = await resolveEmoji(client, EMOJI_IDS.roles, '📋');
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text(`## ${roleEmoji} Informações do Cargo`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(text(
      `**Nome:** ${role.name}\n` +
      `**Menção:** <@&${role.id}>\n` +
      `**ID:** \`${role.id}\`\n` +
      `**Cor Hex:** ${role.hexColor}\n` +
      `**Membros com o cargo:** ${role.members.size}\n` +
      `**Posição:** ${role.position}\n` +
      `**Possui o cargo:** ${target.roles.cache.has(role.id) ? 'Sim' : 'Não'}`
    ));
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    allowedMentions: { users: [], roles: [] }
  };
}

async function respondSafely(interaction, payload) {
  try {
    if (!interaction.deferred && !interaction.replied) return await interaction.reply(payload);
    return await interaction.followUp(payload);
  } catch (err) {
    logError('responding to component interaction', err);
  }
}

async function handleButton(interaction) {
  if (!interaction.customId.startsWith(CUSTOM_ID_PREFIX)) return false;
  const [executorId, targetId, kind, value, pageValue, action] = interaction.customId.slice(CUSTOM_ID_PREFIX.length).split(':');
  if (interaction.user.id !== executorId) {
    await respondSafely(interaction, feedback('Este painel pertence a outra pessoa.'));
    return true;
  }

  const guild = interaction.guild;
  if (!guild) {
    await respondSafely(interaction, feedback('Esta ação só pode ser usada em um servidor.'));
    return true;
  }
  const executor = await fetchMember(guild, executorId, 'fetching panel executor');
  const target = await fetchMember(guild, targetId, 'fetching panel target');
  if (!executor || !target || !canOpen(executor, guild)) {
    await respondSafely(interaction, feedback('Não foi possível validar o executor ou o alvo deste painel.'));
    return true;
  }

  if (kind === 'page') {
    const page = Number.parseInt(value, 10);
    try {
      await interaction.update(await buildPanel({ client: interaction.client, guild, executor, target, page: Number.isFinite(page) ? page : 0 }));
    } catch (err) {
      logError('updating role panel page', err);
      await respondSafely(interaction, feedback('Não foi possível atualizar a página.'));
    }
    return true;
  }
  if (kind !== 'role') {
    await respondSafely(interaction, feedback('Ação de painel inválida.'));
    return true;
  }

  const roleId = value;
  const page = Number.parseInt(pageValue, 10) || 0;
  const roleAction = action;
  const role = guild.roles.cache.get(roleId);
  if (!role || role.id === guild.id || role.managed || role.tags?.botId) {
    await respondSafely(interaction, feedback('Esse cargo não pode ser gerenciado.'));
    return true;
  }

  if (roleAction === 'info') {
    try {
      await interaction.reply(await buildRoleInfo(interaction.client, role, target));
    } catch (err) {
      logError(`building role info for ${role.id}`, err);
      await respondSafely(interaction, feedback('Não foi possível exibir as informações do cargo.'));
    }
    return true;
  }
  if (roleAction !== 'add') {
    await respondSafely(interaction, feedback('Ação de cargo inválida.'));
    return true;
  }

  const botMember = guild.members.me;
  if (target.roles.cache.has(role.id) || !canAssign(role, executor, target, botMember, guild)) {
    await respondSafely(interaction, feedback('Este cargo já está atribuído ou não pode ser atribuído pela hierarquia e permissões atuais.'));
    return true;
  }

  try {
    await target.roles.add(role);
    const refreshedTarget = await fetchMember(guild, target.id, 'refreshing target after role assignment') ?? target;
    await interaction.update(await buildPanel({ client: interaction.client, guild, executor, target: refreshedTarget, page }));
  } catch (err) {
    logError(`adding role ${role.id} to member ${target.id}`, err);
    await respondSafely(interaction, feedback('Não foi possível atribuir o cargo. Verifique a hierarquia e as permissões do bot.'));
  }
  return true;
}

module.exports = {
  data,
  prefix: { name: 'gerenciar' },
  execute,
  handleButton,
  resolveEmoji
};
