const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SlashCommandBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits
} = require('discord.js');
const store = require('../../utils/call-system');

const ACCENT_COLOR = 0x9b00ff;
const EMOJI_IDS = {
  gear: '1579240004473851964',
  people: '1579240002175635486',
  pencil: '1579240006172680203'
};
const BUTTON_PREFIX = 'call:';
const MODAL_PREFIX = 'callmodal:';

const data = new SlashCommandBuilder()
  .setName('call')
  .setDescription('Envia o painel de gerenciamento de call.');

function logError(step, err) {
  store.logError(step, err);
}

function emoji(client, id, fallbackName) {
  const cached = client.emojis.cache.get(id);
  if (cached) return `<${cached.animated ? 'a' : ''}:${cached.name}:${cached.id}>`;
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
  const icon = guild.iconURL({ extension: 'png', size: 256 }) ?? client.user.displayAvatarURL({ extension: 'png', size: 256 });
  const header = new SectionBuilder()
    .addTextDisplayComponents(
      text(`## ${gear} Gerenciamento de Call\nUtilize os botões abaixo para gerenciar sua call.`)
    );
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

function feedbackPayload(client, content, ephemeral = true) {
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

function hasManager(member) {
  return member.roles.cache.some((role) => role.name.trim().toLowerCase() === 'manager');
}

async function execute(context) {
  const interaction = context.interaction;
  const message = context.message;
  const guild = interaction?.guild ?? message?.guild;
  const user = interaction?.user ?? message?.author;
  const member = interaction?.member && interaction.member.roles?.cache
    ? interaction.member
    : message?.member;

  if (!guild) {
    if (interaction) await replySafely(interaction, feedbackPayload(context.client, 'Este comando só pode ser usado em um servidor.'));
    else await message.reply(feedbackPayload(context.client, 'Este comando só pode ser usado em um servidor.'));
    return;
  }
  const allowed = user.id === guild.ownerId || (member && hasManager(member));
  if (!allowed) {
    const payload = feedbackPayload(context.client, 'Apenas membros com o cargo **manager** podem enviar o painel.');
    if (interaction) await replySafely(interaction, payload);
    else await message.reply(payload);
    return;
  }

  const payload = makePanel(context.client, guild);
  if (interaction) await replySafely(interaction, payload);
  else await message.reply(payload);
}

function parseUserId(raw) {
  const id = String(raw ?? '').trim().replace(/[<@!>]/g, '');
  return /^\d{17,20}$/.test(id) ? id : null;
}

function modalFor(action, guildId, channelId, ownerId) {
  const needsLimit = action === 'limit';
  const title = ({ limit: 'Definir limite', add: 'Adicionar usuário', remove: 'Remover usuário', disconnect: 'Desconectar usuário', move: 'Mover usuário', transfer: 'Transferir propriedade', blacklist: 'Blacklist' })[action];
  const input = new TextInputBuilder()
    .setCustomId(needsLimit ? 'value' : 'user_id')
    .setLabel(needsLimit ? 'Limite de participantes (0–99)' : 'ID ou menção do usuário')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(needsLimit ? 2 : 25);
  if (needsLimit) input.setPlaceholder('0');
  const row = new ActionRowBuilder().addComponents(input);
  return new ModalBuilder()
    .setCustomId(`${MODAL_PREFIX}${action}:${guildId}:${channelId}:${ownerId}`)
    .setTitle(title)
    .addComponents(row);
}

async function claimOrCheckOwner(guild, channel, member, action) {
  let call = store.getActiveCall(guild.id, channel.id);
  if (call) {
    const owner = guild.members.cache.get(call.owner_id) ?? await guild.members.fetch(call.owner_id).catch(() => null);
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

async function handleButton(interaction) {
  const action = interaction.customId.slice(BUTTON_PREFIX.length);
  if (!['limit', 'private', 'public', 'owner', 'add', 'remove', 'disconnect', 'move', 'transfer', 'blacklist', 'save', 'apply'].includes(action)) return false;

  const guild = interaction.guild;
  if (!guild) {
    await replySafely(interaction, feedbackPayload(interaction.client, 'Esta ação só pode ser usada em um servidor.'));
    return true;
  }
  const member = await guild.members.fetch(interaction.user.id).catch((err) => {
    logError('buscar membro ao usar botão', err);
    return null;
  });
  if (!member) {
    await replySafely(interaction, feedbackPayload(interaction.client, 'Não foi possível localizar seu membro no servidor.'));
    return true;
  }

  if (action === 'owner') {
    const channelId = member.voice.channelId;
    const call = channelId ? store.getActiveCall(guild.id, channelId) : null;
    await replySafely(interaction, feedbackPayload(interaction.client, call
      ? `A call é controlada por <@${call.owner_id}>.`
      : 'Esta call não tem um dono ativo.'));
    return true;
  }

  if (!member.voice.channel) {
    await replySafely(interaction, feedbackPayload(interaction.client, 'Entre em um canal de voz antes de usar este botão.'));
    return true;
  }

  const channel = member.voice.channel;
  const { call, error } = await claimOrCheckOwner(guild, channel, member, action);
  if (error) {
    await replySafely(interaction, feedbackPayload(interaction.client, error));
    return true;
  }

  if (['limit', 'add', 'remove', 'disconnect', 'move', 'transfer', 'blacklist'].includes(action)) {
    await interaction.showModal(modalFor(action, guild.id, channel.id, member.id));
    return true;
  }

  try {
    if (action === 'private') {
      await channel.permissionOverwrites.edit(guild.roles.everyone, { Connect: false }, 'Call privated by owner');
      await channel.permissionOverwrites.edit(member.id, { Connect: true }, 'Allow call owner to join');
      await replySafely(interaction, feedbackPayload(interaction.client, 'A call foi privada.'));
    } else if (action === 'public') {
      await channel.permissionOverwrites.set(JSON.parse(call.original_overwrites), 'Restoring public access for call');
      await replySafely(interaction, feedbackPayload(interaction.client, 'A call foi desprivada e o acesso público foi restaurado.'));
    } else if (action === 'save') {
      store.saveConfig(guild.id, member.id, {
        userLimit: channel.userLimit,
        overwrites: store.serializeOverwrites(channel),
        blacklist: store.listBlacklisted(guild.id, channel.id)
      });
      await replySafely(interaction, feedbackPayload(interaction.client, 'Configuração da call salva.'));
    } else if (action === 'apply') {
      const config = store.loadConfig(guild.id, member.id);
      if (!config) {
        await replySafely(interaction, feedbackPayload(interaction.client, 'Você ainda não salvou uma configuração.'));
        return true;
      }
      await channel.setUserLimit(config.userLimit, 'Applying saved call configuration');
      await channel.permissionOverwrites.set(config.overwrites, 'Applying saved call configuration');
      for (const userId of store.listBlacklisted(guild.id, channel.id)) {
        store.removeAccess(guild.id, channel.id, userId, 'blacklist');
      }
      for (const userId of config.blacklist ?? []) {
        store.addAccess(guild.id, channel.id, userId, 'blacklist');
        await channel.permissionOverwrites.edit(userId, { Connect: false }, 'Restoring saved call blacklist');
      }
      await replySafely(interaction, feedbackPayload(interaction.client, 'Configuração salva aplicada à call.'));
    }
  } catch (err) {
    logError(`executar botão ${action}`, err);
    await replySafely(interaction, feedbackPayload(interaction.client, 'Ocorreu um erro ao atualizar a call. Verifique as permissões do bot.')).catch((replyErr) => logError(`responder erro do botão ${action}`, replyErr));
  }
  return true;
}

async function handleModal(interaction) {
  if (!interaction.customId.startsWith(MODAL_PREFIX)) return false;
  const [action, guildId, channelId, ownerId] = interaction.customId.slice(MODAL_PREFIX.length).split(':');
  const guild = interaction.guild;
  if (!guild || guild.id !== guildId || interaction.user.id !== ownerId) {
    await replySafely(interaction, feedbackPayload(interaction.client, 'Este formulário não pertence a você.'));
    return true;
  }

  const member = await guild.members.fetch(ownerId).catch((err) => {
    logError('buscar membro ao enviar formulário', err);
    return null;
  });
  const channel = guild.channels.cache.get(channelId);
  if (!member || !channel || member.voice.channelId !== channelId) {
    await replySafely(interaction, feedbackPayload(interaction.client, 'Você precisa continuar na mesma call para concluir esta ação.'));
    return true;
  }
  const { call, error } = await claimOrCheckOwner(guild, channel, member, action);
  if (error) {
    await replySafely(interaction, feedbackPayload(interaction.client, error));
    return true;
  }

  try {
    if (action === 'limit') {
      const value = Number.parseInt(interaction.fields.getTextInputValue('value'), 10);
      if (!Number.isInteger(value) || value < 0 || value > 99) {
        await replySafely(interaction, feedbackPayload(interaction.client, 'Informe um limite entre 0 e 99.'));
        return true;
      }
      await channel.setUserLimit(value, 'Call owner changed participant limit');
      await replySafely(interaction, feedbackPayload(interaction.client, `Limite da call definido para **${value}**.`));
      return true;
    }

    const targetId = parseUserId(interaction.fields.getTextInputValue('user_id'));
    if (!targetId) {
      await replySafely(interaction, feedbackPayload(interaction.client, 'Informe um ID ou uma menção válida.'));
      return true;
    }

    if (action === 'add') {
      await channel.permissionOverwrites.edit(targetId, { Connect: true }, 'Call owner allowed user');
      store.addAccess(guild.id, channel.id, targetId, 'allowed');
      await replySafely(interaction, feedbackPayload(interaction.client, `Permissão de entrada concedida para <@${targetId}>.`));
    } else if (action === 'remove') {
      await channel.permissionOverwrites.edit(targetId, { Connect: null }, 'Call owner removed user access');
      store.removeAccess(guild.id, channel.id, targetId, 'allowed');
      await replySafely(interaction, feedbackPayload(interaction.client, `Permissão de entrada removida de <@${targetId}>.`));
    } else if (action === 'disconnect' || action === 'move' || action === 'transfer') {
      const target = await guild.members.fetch(targetId).catch(() => null);
      if (!target) {
        await replySafely(interaction, feedbackPayload(interaction.client, 'Não encontrei esse membro neste servidor.'));
        return true;
      }
      if (action === 'disconnect') {
        if (target.voice.channelId !== channel.id) {
          await replySafely(interaction, feedbackPayload(interaction.client, 'Esse membro não está nesta call.'));
          return true;
        }
        await target.voice.disconnect('Disconnected by call owner');
        await replySafely(interaction, feedbackPayload(interaction.client, ` <@${targetId}> foi desconectado da call.`));
      } else if (action === 'move') {
        await target.voice.setChannel(channel, 'Moved by call owner');
        await replySafely(interaction, feedbackPayload(interaction.client, `<@${targetId}> foi movido para sua call.`));
      } else {
        if (target.voice.channelId !== channel.id) {
          await replySafely(interaction, feedbackPayload(interaction.client, 'O novo dono precisa estar na mesma call.'));
          return true;
        }
        store.updateOwner(guild.id, channel.id, targetId);
        await replySafely(interaction, feedbackPayload(interaction.client, `A propriedade da call foi transferida para <@${targetId}>.`));
      }
    } else if (action === 'blacklist') {
      const existing = store.getAccessType(guild.id, channel.id, targetId);
      if (existing === 'blacklist') {
        store.removeAccess(guild.id, channel.id, targetId, 'blacklist');
        await channel.permissionOverwrites.edit(targetId, { Connect: null }, 'Call owner removed user from blacklist');
        await replySafely(interaction, feedbackPayload(interaction.client, `<@${targetId}> foi removido da blacklist da call.`));
      } else {
        store.addAccess(guild.id, channel.id, targetId, 'blacklist');
        await channel.permissionOverwrites.edit(targetId, { Connect: false }, 'Call owner blacklisted user');
        const target = await guild.members.fetch(targetId).catch(() => null);
        if (target?.voice.channelId === channel.id) await target.voice.disconnect('Call blacklist enforcement');
        await replySafely(interaction, feedbackPayload(interaction.client, `<@${targetId}> foi adicionado à blacklist da call.`));
      }
    }
  } catch (err) {
    logError(`enviar formulário ${action}`, err);
    await replySafely(interaction, feedbackPayload(interaction.client, 'Ocorreu um erro ao executar esta ação. Verifique as permissões do bot.')).catch((replyErr) => logError(`responder erro do formulário ${action}`, replyErr));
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
    const blocked = store.listBlacklisted(guild.id, newState.channelId);
    if (blocked.includes(newState.id)) {
      try {
        const channel = newState.channel;
        await channel.permissionOverwrites.edit(newState.id, { Connect: false }, 'Enforcing call blacklist');
        if (newState.channelId) await newState.disconnect('User is blacklisted from this call');
      } catch (err) {
        logError('aplicar blacklist em voiceStateUpdate', err);
      }
    }
  }
}

module.exports = {
  data,
  execute,
  handleButton,
  handleModal,
  handleVoiceStateUpdate,
  makePanel
};
