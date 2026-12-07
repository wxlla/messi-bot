const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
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

function resolveEmoji(client, id, fallback) {
  try {
    const emoji = client.emojis.cache.get(id);
    if (emoji) return { id: emoji.id, name: emoji.name, animated: emoji.animated };
  } catch (err) {
    logError('resolving custom emoji', err);
  }
  return { name: fallback };
}

function emojiText(client, id, fallback) {
  try {
    const emoji = client.emojis.cache.get(id);
    if (emoji) return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
  } catch (err) {
    logError('resolving custom emoji for text', err);
  }
  return fallback;
}

function text(content) {
  return new TextDisplayBuilder().setContent(content);
}

function makeContainer(content) {
  return new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text(content));
}

function feedback(content) {
  return { components: [makeContainer(content)], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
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
  const botHierarchyOkay = Boolean(botMember && botCanManage && !role.managed && role.position < botMember.roles.highest.position);
  return executorHierarchyOkay && botHierarchyOkay;
}

function makeButton(customId, label, style, emoji, disabled = false) {
  return new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(label)
    .setStyle(style)
    .setEmoji(emoji)
    .setDisabled(disabled);
}

function buildPanel({ client, guild, executor, target, page }) {
  const roles = displayRoles(guild);
  const pageCount = Math.max(1, Math.ceil(roles.length / PAGE_SIZE));
  const currentPage = Math.max(0, Math.min(page, pageCount - 1));
  const shownRoles = roles.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const emojis = {
    peopleText: emojiText(client, EMOJI_IDS.people, '👥'),
    rolesText: emojiText(client, EMOJI_IDS.roles, '📋'),
    blocked: resolveEmoji(client, EMOJI_IDS.blocked, '🔒'),
    add: resolveEmoji(client, EMOJI_IDS.add, '➕'),
    info: resolveEmoji(client, EMOJI_IDS.info, 'ℹ️'),
    previous: resolveEmoji(client, EMOJI_IDS.previous, '◀️'),
    next: resolveEmoji(client, EMOJI_IDS.next, '▶️')
  };

  const content = [
    `# GERENCIAR CARGOS ${guild.name.toUpperCase()}`,
    `${emojis.peopleText} Você <@${executor.id}> está gerenciando os cargos de <@${target.id}>.`,
    `${emojis.rolesText} **Cargos atuais:** ${targetRoleMentions(target)}`
  ].join('\n');
  const container = makeContainer(content);
  const botMember = guild.members.me;

  for (const role of shownRoles) {
    const alreadyHasRole = target.roles.cache.has(role.id);
    const addAllowed = !alreadyHasRole && canAssign(role, executor, target, botMember, guild);
    const customId = `${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:${role.id}:${currentPage}`;
    container
      .addTextDisplayComponents(text(
        `${emojis.rolesText} **Cargo:** <@&${role.id}>\n` +
        `${emojis.peopleText} **Membros:** ${role.members.size}`
      ))
      .addActionRowComponents(new ActionRowBuilder().addComponents(
        addAllowed
          ? makeButton(`${customId}:add`, 'Adicionar', ButtonStyle.Success, emojis.add)
          : makeButton(`${customId}:blocked`, 'Bloqueado', ButtonStyle.Secondary, emojis.blocked, true),
        makeButton(`${customId}:info`, 'Info', ButtonStyle.Primary, emojis.info)
      ));
  }

  if (pageCount > 1) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page:${currentPage - 1}`, 'Anterior', ButtonStyle.Secondary, emojis.previous, currentPage === 0),
      makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page-label`, `${currentPage + 1}/${pageCount}`, ButtonStyle.Secondary, emojis.info, true),
      makeButton(`${CUSTOM_ID_PREFIX}${executor.id}:${target.id}:page:${currentPage + 1}`, 'Próximo', ButtonStyle.Secondary, emojis.next, currentPage === pageCount - 1)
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

async function execute(context) {
  const { client, interaction, message } = context;
  const guild = interaction?.guild ?? message?.guild;
  if (!guild) {
    const payload = feedback('Este comando só pode ser usado em um servidor.');
    if (interaction) await interaction.reply(payload);
    else await message.author.send(payload).catch((err) => logError('sending DM when command used outside guild', err));
    return;
  }

  const executor = await fetchMember(guild, interaction?.user.id ?? message.author.id, 'fetching command executor');
  if (!executor) {
    if (interaction) await interaction.reply(feedback('Não foi possível localizar seu membro no servidor.'));
    return;
  }
  if (!canOpen(executor, guild)) {
    const payload = feedback('Você precisa de **Gerenciar Cargos**, do cargo **manager** ou ser o dono do servidor para usar este comando.');
    if (interaction) await interaction.reply(payload);
    else await message.author.send(payload).catch((err) => logError('sending permission denial DM', err));
    return;
  }

  const targetId = interaction
    ? interaction.options.getUser('usuario')?.id ?? executor.id
    : parseTargetId(context.rawArgs, message);
  if (!targetId) {
    const payload = feedback('Informe uma menção ou ID de usuário válido.');
    if (interaction) await interaction.reply(payload);
    else await message.author.send(payload).catch((err) => logError('sending invalid target feedback', err));
    return;
  }

  const target = await fetchMember(guild, targetId, 'fetching target member');
  if (!target) {
    const payload = feedback('Não encontrei esse membro neste servidor.');
    if (interaction) await interaction.reply(payload);
    else await message.author.send(payload).catch((err) => logError('sending missing target feedback', err));
    return;
  }

  const panel = buildPanel({ client, guild, executor, target, page: 0 });
  if (interaction) await interaction.reply(panel);
  else await message.reply(panel);
}

async function handleButton(interaction) {
  if (!interaction.customId.startsWith(CUSTOM_ID_PREFIX)) return false;
  const parts = interaction.customId.slice(CUSTOM_ID_PREFIX.length).split(':');
  const [executorId, targetId, roleOrPage, pageOrAction, action] = parts;

  if (interaction.user.id !== executorId) {
    await interaction.reply(feedback('Este painel pertence a outra pessoa.'));
    return true;
  }

  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply(feedback('Esta ação só pode ser usada em um servidor.'));
    return true;
  }
  const executor = await fetchMember(guild, executorId, 'fetching panel executor');
  const target = await fetchMember(guild, targetId, 'fetching panel target');
  if (!executor || !target || !canOpen(executor, guild)) {
    await interaction.reply(feedback('Não foi possível validar o executor ou o alvo deste painel.'));
    return true;
  }

  if (roleOrPage === 'page') {
    const page = Number.parseInt(pageOrAction, 10);
    await interaction.update(buildPanel({ client: interaction.client, guild, executor, target, page: Number.isFinite(page) ? page : 0 }));
    return true;
  }

  const role = guild.roles.cache.get(roleOrPage);
  const page = Number.parseInt(pageOrAction, 10) || 0;
  if (!role || role.id === guild.id || role.managed || role.tags?.botId) {
    await interaction.reply(feedback('Esse cargo não pode ser gerenciado.'));
    return true;
  }
  if (action === 'info') {
    const container = makeContainer(
      `## ${emojiText(interaction.client, EMOJI_IDS.roles, '📋')} Informações do Cargo\n` +
      `**Nome:** ${role.name}\n` +
      `**Menção:** <@&${role.id}>\n` +
      `**ID:** \`${role.id}\`\n` +
      `**Cor Hex:** ${role.hexColor}\n` +
      `**Membros com o cargo:** ${role.members.size}\n` +
      `**Posição:** ${role.position}\n` +
      `**Possui o cargo:** ${target.roles.cache.has(role.id) ? 'Sim' : 'Não'}`
    );
    await interaction.reply({ components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    return true;
  }
  if (action !== 'add') {
    await interaction.reply(feedback('Ação de cargo inválida.'));
    return true;
  }

  const botMember = guild.members.me;
  if (target.roles.cache.has(role.id) || !canAssign(role, executor, target, botMember, guild)) {
    await interaction.reply(feedback('Este cargo já está atribuído ou não pode ser atribuído pela hierarquia e permissões atuais.'));
    return true;
  }

  try {
    await target.roles.add(role, `Assigned through gerenciar by ${executor.id}`);
    const refreshedTarget = await fetchMember(guild, target.id, 'refreshing target roles after assignment') ?? target;
    await interaction.update(buildPanel({ client: interaction.client, guild, executor, target: refreshedTarget, page }));
  } catch (err) {
    logError(`adding role ${role.id} to member ${target.id}`, err);
    const payload = feedback('Não foi possível atribuir o cargo. Verifique a hierarquia e as permissões do bot.');
    if (!interaction.deferred && !interaction.replied) await interaction.reply(payload).catch((replyErr) => logError('replying after role add failure', replyErr));
    else await interaction.followUp(payload).catch((replyErr) => logError('following up after role add failure', replyErr));
  }
  return true;
}

module.exports = {
  data,
  prefix: { name: 'gerenciar' },
  execute,
  handleButton
};
