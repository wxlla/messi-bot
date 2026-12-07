const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder
} = require('discord.js');

const PAGE_SIZE = 4;
const MANAGER_ROLE = 'manager';
const EMOJI = {
  members: { name: 'membros', id: '1579240028817854645' },
  role: { name: 'cargo', id: '1579240026783613145' },
  add: { name: 'adicionar', id: '1579240036803547257' },
  lock: { name: 'cadeado', id: '1579240007917641769' },
  info: { name: 'info', id: '1579240040716967936' },
  previous: { name: 'anterior', id: '1579240044089319474' },
  next: { name: 'proxima', id: '1579240034689618001' }
};

// Track counts changed through this panel so they update immediately even before
// Discord's gateway cache receives the corresponding GuildMemberUpdate event.
const panelRoleCounts = new Map();

function hasManagerRole(member) {
  return member.roles.cache.some((role) => role.name.trim().toLowerCase() === MANAGER_ROLE);
}

function manageableRoles(guild, botMember) {
  const botHighest = botMember.roles.highest.position;
  return [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed && role.position <= botHighest)
    .sort((a, b) => b.position - a.position || a.id.localeCompare(b.id));
}

function canManageRole(role, guild, executorMember, botMember) {
  const botCanManage = botMember.roles.highest.position > role.position;
  const executorCanManage = guild.ownerId === executorMember.id || executorMember.roles.highest.position > role.position;
  return botCanManage && executorCanManage;
}

function createRoleButtonRow(role, ownerId, targetId, page, enabled) {
  const actionButton = new ButtonBuilder()
    .setCustomId(`cargo:toggle:${ownerId}:${targetId}:${page}:${role.id}`)
    .setStyle(enabled ? ButtonStyle.Success : ButtonStyle.Secondary)
    .setEmoji(enabled ? EMOJI.add : EMOJI.lock)
    .setDisabled(!enabled);
  const infoButton = new ButtonBuilder()
    .setCustomId(`cargo:info:${ownerId}:${targetId}:${page}:${role.id}`)
    .setStyle(ButtonStyle.Primary)
    .setEmoji(EMOJI.info);
  return new ActionRowBuilder().addComponents(actionButton, infoButton);
}

function createPaginationRow(ownerId, targetId, page, lastPage) {
  const previous = new ButtonBuilder()
    .setCustomId(`cargo:page:${ownerId}:${targetId}:${page - 1}`)
    .setStyle(ButtonStyle.Secondary)
    .setEmoji(EMOJI.previous)
    .setLabel('Anterior')
    .setDisabled(page <= 0);
  const next = new ButtonBuilder()
    .setCustomId(`cargo:page:${ownerId}:${targetId}:${page + 1}`)
    .setStyle(ButtonStyle.Secondary)
    .setEmoji(EMOJI.next)
    .setLabel('Próxima')
    .setDisabled(page >= lastPage);
  return new ActionRowBuilder().addComponents(previous, next);
}

function buildPanel({ guild, executor, targetMember, botMember, page, messageId }) {
  const allRoles = manageableRoles(guild, botMember);
  const lastPage = Math.max(0, Math.ceil(allRoles.length / PAGE_SIZE) - 1);
  const safePage = Math.min(Math.max(0, page), lastPage);
  const displayedRoles = allRoles.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const currentRoles = [...targetMember.roles.cache.values()]
    .filter((role) => role.id !== guild.id)
    .sort((a, b) => b.position - a.position)
    .map((role) => `<@&${role.id}>`);
  const currentRolesText = currentRoles.length ? currentRoles.join(', ') : 'Nenhum';

  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**GERENCIAR CARGOS ${guild.name}**`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `<:membros:1579240028817854645> você <@${executor.id}> está gerenciando os cargos de <@${targetMember.id}>\n` +
        `<:cargo:1579240026783613145> cargos atuais: ${currentRolesText}`
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  for (const role of displayedRoles) {
    const cachedCount = role.members.size;
    const override = panelRoleCounts.get(messageId)?.get(role.id);
    const count = override ?? cachedCount;
    container
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `<:cargo:1579240026783613145> cargo: <@&${role.id}>\n` +
          `<:membros:1579240028817854645> membros: ${count}`
        )
      )
      .addActionRowComponents(
        createRoleButtonRow(role, executor.id, targetMember.id, safePage, canManageRole(role, guild, executor, botMember))
      );
  }

  if (allRoles.length > PAGE_SIZE) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addActionRowComponents(createPaginationRow(executor.id, targetMember.id, safePage, lastPage));
  }

  if (allRoles.length === 0) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent('Nenhum cargo gerenciável disponível.'));
  }

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function ephemeralMessage(content) {
  return { content, flags: MessageFlags.Ephemeral };
}

async function handleCargoButton(interaction) {
  const parts = interaction.customId.split(':');
  const [namespace, action, ownerId, targetId, pageText, roleId] = parts;
  if (namespace !== 'cargo' || !ownerId || !targetId) {
    await interaction.reply(ephemeralMessage('Este botão do painel não é válido.'));
    return;
  }

  if (interaction.user.id !== ownerId) {
    await interaction.reply(ephemeralMessage('Apenas quem executou o comando pode usar este painel.'));
    return;
  }
  if (!interaction.inGuild() || !interaction.guild) {
    await interaction.reply(ephemeralMessage('Este painel só pode ser usado no servidor em que foi criado.'));
    return;
  }

  const guild = interaction.guild;
  const executor = await guild.members.fetch(ownerId).catch(() => null);
  if (!executor || !hasManagerRole(executor)) {
    await interaction.reply(ephemeralMessage('Você não possui mais o cargo `manager` necessário para usar este painel.'));
    return;
  }

  const targetMember = await guild.members.fetch(targetId).catch(() => null);
  const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
  if (!targetMember || !botMember) {
    await interaction.reply(ephemeralMessage('Não consegui encontrar o membro alvo ou o membro do bot no servidor.'));
    return;
  }

  const page = Number.parseInt(pageText, 10) || 0;
  if (action === 'page') {
    await interaction.update(buildPanel({ guild, executor, targetMember, botMember, page, messageId: interaction.message.id }));
    return;
  }

  if (!roleId || !['toggle', 'info'].includes(action)) {
    await interaction.reply(ephemeralMessage('Esta ação do painel não é válida.'));
    return;
  }

  const role = guild.roles.cache.get(roleId);
  if (!role || role.id === guild.id || role.managed) {
    await interaction.reply(ephemeralMessage('Este cargo não está mais disponível para gerenciamento.'));
    return;
  }

  if (action === 'info') {
    const hasRole = targetMember.roles.cache.has(role.id);
    await interaction.reply(ephemeralMessage(
      hasRole
        ? `O membro <@${targetMember.id}> possui o cargo <@&${role.id}>.`
        : `O membro <@${targetMember.id}> não possui o cargo <@&${role.id}>.`
    ));
    return;
  }

  if (!canManageRole(role, guild, executor, botMember) || !manageableRoles(guild, botMember).some((entry) => entry.id === role.id)) {
    await interaction.reply(ephemeralMessage('Este cargo está bloqueado e não pode ser alterado por este painel.'));
    return;
  }
  if (!botMember.permissions.has('ManageRoles')) {
    await interaction.reply(ephemeralMessage('O bot não possui a permissão Gerenciar Cargos.'));
    return;
  }

  await interaction.deferUpdate();
  const hadRole = targetMember.roles.cache.has(role.id);
  try {
    if (hadRole) await targetMember.roles.remove(role, `Cargo alterado pelo painel de ${executor.user.tag}`);
    else await targetMember.roles.add(role, `Cargo alterado pelo painel de ${executor.user.tag}`);

    const currentCount = panelRoleCounts.get(interaction.message.id)?.get(role.id) ?? role.members.size;
    let counts = panelRoleCounts.get(interaction.message.id);
    if (!counts) {
      counts = new Map();
      panelRoleCounts.set(interaction.message.id, counts);
    }
    counts.set(role.id, Math.max(0, currentCount + (hadRole ? -1 : 1)));

    const refreshedTarget = await guild.members.fetch({ user: targetId, force: true }).catch(() => targetMember);
    await interaction.message.edit(buildPanel({
      guild,
      executor,
      targetMember: refreshedTarget,
      botMember: guild.members.me ?? botMember,
      page,
      messageId: interaction.message.id
    }));

    await interaction.followUp(ephemeralMessage(
      hadRole
        ? `O cargo <@&${role.id}> foi removido de <@${targetId}>.`
        : `O cargo <@&${role.id}> foi adicionado a <@${targetId}>.`
    ));
  } catch (error) {
    console.error('Could not update member role from cargo panel:', error);
    await interaction.followUp(ephemeralMessage('Não foi possível alterar este cargo. Verifique as permissões e a hierarquia do bot.')).catch(() => {});
  }
}

module.exports = {
  buildPanel,
  handleCargoButton,
  hasManagerRole
};
