const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  ModalBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThumbnailBuilder,
  UserSelectMenuBuilder
} = require('discord.js');
const store = require('../../utils/call-system');

const ACCENT_COLOR = 0x9b00ff;
const EMOJI_IDS = {
  gear: '1579240004473851964',
  people: '1579240002175635486',
  pencil: '1579240006172680203'
};
const BUTTON_PREFIX = 'call:';
const SELECT_PREFIX = 'callselect:';
const MODAL_PREFIX = 'callmodal:';
const USER_SELECT_ACTIONS = new Set(['add', 'remove', 'disconnect', 'move', 'transfer', 'blacklist']);
const VALID_ACTIONS = new Set(['limit', 'private', 'public', 'owner', ...USER_SELECT_ACTIONS, 'save', 'apply']);

const data = new SlashCommandBuilder()
  .setName('call')
  .setDescription('Envia o painel de gerenciamento de call.');

function logError(step, err) {
  store.logError(step, err);
}

function emoji(client, id, fallbackName) {
  try {
    const cached = client.emojis.cache.get(id);
    if (cached) return `<${cached.animated ? 'a' : ''}:${cached.name}:${cached.id}>`;
  } catch (err) {
    logError('buscar emoji personalizado no cache', err);
  }
  return `<:${fallbackName}:${id}>`;
}

function text(content) {
  return new TextDisplayBuilder().setContent(content);
}

function makeButton(action, label) {
  return new ButtonBuilder()
    .setCustomId(`${BUTTON_PREFIX}${action}`)
    .setLabel(label)
    .setStyle(ButtonStyle.Secondary);
}

function makePanel(client, guild) {
  const gear = emoji(client, EMOJI_IDS.gear, 'engrenagem');
  const people = emoji(client, EMOJI_IDS.people, 'pessoas');
  const pencil = emoji(client, EMOJI_IDS.pencil, 'lapis');
  const icon = guild.iconURL({ extension: 'png', size: 256 }) || client.user.displayAvatarURL({ extension: 'png', size: 256 });
  const header = new SectionBuilder()
    .addTextDisplayComponents(text(`## ${gear} Gerenciamento de Call\nUtilize os botões abaixo para gerenciar sua call.`));
  if (icon) header.setThumbnailAccessory(new ThumbnailBuilder().setURL(icon));

  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addSectionComponents(header)
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(text(
      `### ${gear} Configurações Gerais\n` +
      `${pencil} **Limite** — Controla quantas pessoas podem entrar\n` +
      `${pencil} **Privar** — Bloqueia o acesso para todos exceto você\n` +
      `${pencil} **Desprivar** — Libera o acesso público novamente\n` +
      `${pencil} **Ver Dono** — Mostra quem controla a call`
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      makeButton('limit', 'Limite'), makeButton('private', 'Privar'), makeButton('public', 'Desprivar'), makeButton('owner', 'Ver Dono')
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(text(
      `### ${people} Controle de Participantes\n` +
      `${pencil} **Adicionar** — Permite que um usuário entre na call.\n` +
      `${pencil} **Remover** — Remove a permissão de entrada.\n` +
      `${pencil} **Desconectar** — Desconecta um usuário da call.\n` +
      `${pencil} **Mover** — Move um usuário para sua call.`
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      makeButton('add', 'Adicionar'), makeButton('remove', 'Remover'), makeButton('disconnect', 'Desconectar'), makeButton('move', 'Mover')
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(text(
      `### ${gear} Opções Avançadas\n` +
      `${pencil} **Transferir** — Transfere a propriedade da call.\n` +
      `${pencil} **Blacklist** — Bloqueia usuários específicos.\n` +
      `${pencil} **Salvar Config** — Salva suas preferências.\n` +
      `${pencil} **Usar Config** — Aplica configurações salvas.`
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      makeButton('transfer', 'Transferir'), makeButton('blacklist', 'Blacklist'), makeButton('save', 'Salvar Config'), makeButton('apply', 'Usar Config')
    ));

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

function feedbackPayload(content, ephemeral = true) {
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text(content));
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0)
  };
}

async function replySafely(interaction, payload) {
  if (!interaction.deferred && !interaction.replied) return interaction.reply(payload);
  return interaction.followUp(payload);
}

async function updateSafely(interaction, payload) {
  if (interaction.isMessageComponent?.() && !interaction.deferred && !interaction.replied) {
    return interaction.update(payload);
  }
  if (!interaction.deferred && !interaction.replied) return interaction.reply(payload);
  return interaction.editReply(payload);
}

function hasManager(member) {
  return Boolean(member?.roles?.cache?.some((role) => role.name.trim().toLowerCase() === 'manager'));
}

async function execute(context) {
  const interaction = context.interaction;
  const message = context.message;
  const guild = interaction?.guild ?? message?.guild;
  const user = interaction?.user ?? message?.author;
  const member = interaction?.member?.roles?.cache
    ? interaction.member
    : message?.member;

  if (!guild) {
    const payload = feedbackPayload('Este comando só pode ser usado em um servidor.');
    if (interaction) await replySafely(interaction, payload);
    else await message.reply(payload);
    return;
  }

  const allowed = user.id === guild.ownerId || hasManager(member);
  if (!allowed) {
    const payload = feedbackPayload('Apenas membros com o cargo **manager** podem enviar o painel.');
    if (interaction) await replySafely(interaction, payload);
    else await message.reply(payload);
    return;
  }

  const payload = makePanel(context.client, guild);
  if (interaction) {
    await replySafely(interaction, payload);
    return;
  }

  // Prefix command is only deleted after authorization succeeds.
  await message.delete().catch((err) => {
    if (err) logError('apagar mensagem autorizada h!call', err);
    return null;
  });
  await message.channel.send(payload);
}

function makeLimitModal(guildId, channelId, ownerId) {
  const input = new TextInputBuilder()
    .setCustomId('value')
    .setLabel('Limite de participantes (0–99)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(2)
    .setPlaceholder('0');
  return new ModalBuilder()
    .setCustomId(`${MODAL_PREFIX}limit:${guildId}:${channelId}:${ownerId}`)
    .setTitle('Definir limite')
    .addComponents(new ActionRowBuilder().addComponents(input));
}

function makeUserSelect(action, guildId, channelId, ownerId) {
  const labels = {
    add: 'Selecione quem poderá entrar',
    remove: 'Selecione quem perderá a permissão',
    disconnect: 'Selecione quem desconectar',
    move: 'Selecione quem mover para sua call',
    transfer: 'Selecione o novo dono da call',
    blacklist: 'Selecione quem bloquear ou desbloquear'
  };
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`${SELECT_PREFIX}${action}:${guildId}:${channelId}:${ownerId}`)
    .setPlaceholder(labels[action])
    .setMinValues(1)
    .setMaxValues(1);
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text(`${emojiForMenuTitle(action)} Selecione um usuário usando a lista ou digite o nome para filtrar.`))
    .addActionRowComponents(new ActionRowBuilder().addComponents(menu));
  return { components: [container], flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };
}

function emojiForMenuTitle(action) {
  return action === 'transfer' ? 'Transferir propriedade:' : 'Usuário da call:';
}

async function claimOrCheckOwner(guild, channel, member, action) {
  let call = store.getActiveCall(guild.id, channel.id);
  if (call) {
    let owner = guild.members.cache.get(call.owner_id);
    if (!owner) {
      owner = await guild.members.fetch(call.owner_id).catch((err) => {
        logError('buscar dono da call', err);
        return null;
      });
    }
    if (!owner || owner.voice.channelId !== channel.id) {
      await store.restoreCall(channel, call, 'Call owner left; restoring original channel settings');
      call = null;
    }
  }

  if (!call && ['private', 'public'].includes(action)) {
    call = store.snapshotCall(channel, member.id);
  }
  if (!call) return { call: null, error: 'Esta call ainda não tem dono. Use **Privar** ou **Desprivar** para reivindicar o controle.' };
  if (call.owner_id !== member.id) return { call, error: `Esta call é controlada por <@${call.owner_id}>.` };
  return { call, error: null };
}

async function getGuildMember(guild, userId, step) {
  try {
    return await guild.members.fetch(userId);
  } catch (err) {
    logError(step, err);
    return null;
  }
}

async function executeUserAction({ guild, channel, owner, targetId, action }) {
  const target = await getGuildMember(guild, targetId, `buscar alvo da ação ${action}`);
  if (action !== 'add' && action !== 'blacklist' && !target) {
    return { ok: false, message: 'Não encontrei esse membro neste servidor.' };
  }

  if (action === 'add') {
    await channel.permissionOverwrites.edit(targetId, { Connect: true }, 'Call owner allowed user');
    store.removeAccess(guild.id, channel.id, targetId, 'blacklist');
    store.addAccess(guild.id, channel.id, targetId, 'allowed');
    return { ok: true, message: `Permissão de entrada concedida para <@${targetId}>.` };
  }
  if (action === 'remove') {
    await channel.permissionOverwrites.edit(targetId, { Connect: null }, 'Call owner removed user access');
    store.removeAccess(guild.id, channel.id, targetId, 'allowed');
    return { ok: true, message: `Permissão de entrada removida de <@${targetId}>.` };
  }
  if (action === 'disconnect') {
    if (target.voice.channelId !== channel.id) return { ok: false, message: 'Esse membro não está nesta call.' };
    await target.voice.disconnect('Disconnected by call owner');
    return { ok: true, message: `<@${targetId}> foi desconectado da call.` };
  }
  if (action === 'move') {
    await target.voice.setChannel(channel, 'Moved by call owner');
    return { ok: true, message: `<@${targetId}> foi movido para sua call.` };
  }
  if (action === 'transfer') {
    if (target.voice.channelId !== channel.id) return { ok: false, message: 'O novo dono precisa estar na mesma call.' };
    store.updateOwner(guild.id, channel.id, targetId);
    return { ok: true, message: `A propriedade da call foi transferida para <@${targetId}>.` };
  }
  if (action === 'blacklist') {
    if (store.getAccessType(guild.id, channel.id, targetId) === 'blacklist') {
      store.removeAccess(guild.id, channel.id, targetId, 'blacklist');
      await channel.permissionOverwrites.edit(targetId, { Connect: null }, 'Call owner removed user from blacklist');
      return { ok: true, message: `<@${targetId}> foi removido da blacklist da call.` };
    }
    store.addAccess(guild.id, channel.id, targetId, 'blacklist');
    store.removeAccess(guild.id, channel.id, targetId, 'allowed');
    await channel.permissionOverwrites.edit(targetId, { Connect: false }, 'Call owner blacklisted user');
    if (target?.voice.channelId === channel.id) await target.voice.disconnect('Call blacklist enforcement');
    return { ok: true, message: `<@${targetId}> foi adicionado à blacklist da call.` };
  }
  return { ok: false, message: 'Ação desconhecida.' };
}

async function handleButton(interaction) {
  const action = interaction.customId.slice(BUTTON_PREFIX.length);
  if (!VALID_ACTIONS.has(action)) return false;

  const guild = interaction.guild;
  if (!guild) {
    await replySafely(interaction, feedbackPayload('Esta ação só pode ser usada em um servidor.'));
    return true;
  }
  const member = await getGuildMember(guild, interaction.user.id, 'buscar executor ao usar botão');
  if (!member) {
    await replySafely(interaction, feedbackPayload('Não foi possível localizar seu membro no servidor.'));
    return true;
  }

  if (action === 'owner') {
    const channelId = member.voice.channelId;
    const call = channelId ? store.getActiveCall(guild.id, channelId) : null;
    await replySafely(interaction, feedbackPayload(call ? `A call é controlada por <@${call.owner_id}>.` : 'Esta call não tem um dono ativo.'));
    return true;
  }

  if (!member.voice.channel) {
    await replySafely(interaction, feedbackPayload('Entre em um canal de voz antes de usar este botão.'));
    return true;
  }

  const channel = member.voice.channel;
  const { call, error } = await claimOrCheckOwner(guild, channel, member, action);
  if (error) {
    await replySafely(interaction, feedbackPayload(error));
    return true;
  }

  if (action === 'limit') {
    await interaction.showModal(makeLimitModal(guild.id, channel.id, member.id));
    return true;
  }
  if (USER_SELECT_ACTIONS.has(action)) {
    await replySafely(interaction, makeUserSelect(action, guild.id, channel.id, member.id));
    return true;
  }

  try {
    if (action === 'private') {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { Connect: false }, 'Call privated by owner');
      await channel.permissionOverwrites.edit(member.id, { Connect: true }, 'Allow call owner to join');
      await replySafely(interaction, feedbackPayload('A call foi privada.'));
    } else if (action === 'public') {
      const overwrites = JSON.parse(call.original_overwrites);
      await channel.permissionOverwrites.set(overwrites, 'Restoring public access for call');
      await replySafely(interaction, feedbackPayload('A call foi desprivada e o acesso público foi restaurado.'));
    } else if (action === 'save') {
      store.saveConfig(guild.id, member.id, {
        userLimit: channel.userLimit,
        overwrites: store.serializeOverwrites(channel),
        blacklist: store.listBlacklisted(guild.id, channel.id)
      });
      await replySafely(interaction, feedbackPayload('Configuração da call salva.'));
    } else if (action === 'apply') {
      const config = store.loadConfig(guild.id, member.id);
      if (!config) {
        await replySafely(interaction, feedbackPayload('Você ainda não salvou uma configuração.'));
        return true;
      }
      await channel.setUserLimit(config.userLimit, 'Applying saved call configuration');
      await channel.permissionOverwrites.set(config.overwrites, 'Applying saved call configuration');
      for (const userId of store.listBlacklisted(guild.id, channel.id)) store.removeAccess(guild.id, channel.id, userId, 'blacklist');
      for (const userId of config.blacklist ?? []) {
        store.addAccess(guild.id, channel.id, userId, 'blacklist');
        await channel.permissionOverwrites.edit(userId, { Connect: false }, 'Restoring saved call blacklist');
      }
      await replySafely(interaction, feedbackPayload('Configuração salva aplicada à call.'));
    }
  } catch (err) {
    logError(`executar botão ${action}`, err);
    await replySafely(interaction, feedbackPayload('Ocorreu um erro ao atualizar a call. Verifique as permissões do bot.'))
      .catch((replyErr) => logError(`responder erro do botão ${action}`, replyErr));
  }
  return true;
}

async function handleUserSelect(interaction) {
  if (!interaction.customId.startsWith(SELECT_PREFIX)) return false;
  const [action, guildId, channelId, ownerId] = interaction.customId.slice(SELECT_PREFIX.length).split(':');
  const guild = interaction.guild;
  if (!guild || guild.id !== guildId || interaction.user.id !== ownerId) {
    await replySafely(interaction, feedbackPayload('Este seletor não pertence a você.'));
    return true;
  }

  const member = await getGuildMember(guild, ownerId, 'buscar dono ao selecionar usuário');
  const channel = guild.channels.cache.get(channelId);
  if (!member || !channel || member.voice.channelId !== channelId) {
    await replySafely(interaction, feedbackPayload('Você precisa continuar na mesma call para concluir esta ação.'));
    return true;
  }
  const { error } = await claimOrCheckOwner(guild, channel, member, action);
  if (error) {
    await updateSafely(interaction, feedbackPayload(error));
    return true;
  }

  const targetId = interaction.values?.[0] ?? interaction.users?.first()?.id;
  if (!targetId) {
    await updateSafely(interaction, feedbackPayload('Selecione um usuário válido.'));
    return true;
  }

  try {
    const result = await executeUserAction({ guild, channel, owner: member, targetId, action });
    await updateSafely(interaction, feedbackPayload(result.message));
  } catch (err) {
    logError(`executar seletor de usuário ${action}`, err);
    await updateSafely(interaction, feedbackPayload('Ocorreu um erro ao executar esta ação. Verifique as permissões do bot.'))
      .catch((replyErr) => logError(`responder erro do seletor ${action}`, replyErr));
  }
  return true;
}

async function handleModal(interaction) {
  if (!interaction.customId.startsWith(MODAL_PREFIX)) return false;
  const [action, guildId, channelId, ownerId] = interaction.customId.slice(MODAL_PREFIX.length).split(':');
  const guild = interaction.guild;
  if (!guild || guild.id !== guildId || interaction.user.id !== ownerId) {
    await replySafely(interaction, feedbackPayload('Este formulário não pertence a você.'));
    return true;
  }

  const member = await getGuildMember(guild, ownerId, 'buscar membro ao enviar formulário');
  const channel = guild.channels.cache.get(channelId);
  if (!member || !channel || member.voice.channelId !== channelId) {
    await replySafely(interaction, feedbackPayload('Você precisa continuar na mesma call para concluir esta ação.'));
    return true;
  }
  const { error } = await claimOrCheckOwner(guild, channel, member, action);
  if (error) {
    await replySafely(interaction, feedbackPayload(error));
    return true;
  }

  try {
    const value = Number.parseInt(interaction.fields.getTextInputValue('value'), 10);
    if (!Number.isInteger(value) || value < 0 || value > 99) {
      await replySafely(interaction, feedbackPayload('Informe um limite entre 0 e 99.'));
      return true;
    }
    await channel.setUserLimit(value, 'Call owner changed participant limit');
    await replySafely(interaction, feedbackPayload(`Limite da call definido para **${value}**.`));
  } catch (err) {
    logError('enviar formulário de limite', err);
    await replySafely(interaction, feedbackPayload('Ocorreu um erro ao alterar o limite da call.'))
      .catch((replyErr) => logError('responder erro do formulário de limite', replyErr));
  }
  return true;
}

async function handleVoiceStateUpdate(oldState, newState) {
  const guild = newState.guild ?? oldState.guild;
  if (oldState.channelId && oldState.channelId !== newState.channelId) {
    const call = store.getActiveCall(guild.id, oldState.channelId);
    if (call?.owner_id === oldState.id) {
      const channel = oldState.channel ?? guild.channels.cache.get(oldState.channelId);
      if (channel) {
        try {
          await store.restoreCall(channel, call);
        } catch (err) {
          logError('restaurar call quando dono saiu', err);
        }
      }
    }
  }

  if (newState.channelId) {
    try {
      const blocked = store.listBlacklisted(guild.id, newState.channelId);
      if (blocked.includes(newState.id)) {
        await newState.channel.permissionOverwrites.edit(newState.id, { Connect: false }, 'Enforcing call blacklist');
        if (newState.channelId) await newState.disconnect('User is blacklisted from this call');
      }
    } catch (err) {
      logError('aplicar blacklist em voiceStateUpdate', err);
    }
  }
}

module.exports = {
  data,
  prefix: { name: 'call' },
  execute,
  handleButton,
  handleModal,
  handleUserSelect,
  handleVoiceStateUpdate,
  makePanel
};
