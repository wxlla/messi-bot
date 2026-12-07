const { MessageFlags, ContainerBuilder, SectionBuilder, TextDisplayBuilder, ThumbnailBuilder } = require('discord.js');
const boosterProtection = require('../utils/booster-protection');

const ACCENT_COLOR = 0x9b00ff;
const EMOJI_X = '';
const EMOJI_ERRO = '<:erro:1579240032969957446>';

function logError(step, err) {
  console.error(`[ban command] ${step}`, { message: err?.message, code: err?.code, rawError: err?.rawError });
}

function buildBlockedPayload(requesterUser) {
  const avatar = requesterUser?.displayAvatarURL?.({ extension: 'png', size: 128 });
  const footer = new SectionBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`Requested by **${requesterUser?.username ?? 'Desconhecido'}** | Hoje às ${new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date())}`)
  );
  if (avatar) footer.setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar));
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${EMOJI_X || EMOJI_ERRO} | Você não pode banir um booster do servidor.**`))
    .addSectionComponents(footer);
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

/**
 * Call this guard immediately before member.ban() in every bot ban command.
 * Returns false and sends the Components V2 alert when an unauthorized booster ban is attempted.
 */
async function authorizeBan({ targetMember, requesterMember, alertChannel }) {
  try {
    const allowed = await boosterProtection.canBanMember(targetMember, requesterMember, false);
    if (allowed) return true;
    if (alertChannel?.isTextBased?.()) {
      await alertChannel.send(buildBlockedPayload(requesterMember?.user));
    }
    return false;
  } catch (err) {
    logError('checking booster ban before bot ban', err);
    return false;
  }
}

module.exports = { ACCENT_COLOR, EMOJI_X, authorizeBan, buildBlockedPayload };
