const { AuditLogEvent, ContainerBuilder, Events, MessageFlags, SeparatorBuilder, TextDisplayBuilder } = require('discord.js');

function formatDateTime(date) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).format(date);
}

function createNotification(guild, executor, reason, dateTime) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`<:alerta:1579284833337745429> **Blacklist | ${guild.name}**`)
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '<:alerta:1579284833337745429> Você foi adicionado à blacklist do servidor. Enquanto essa restrição estiver ativa, você não poderá ser desbanido.'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `<:adicionado_por:1579240036803547257> **Adicionado por:** ${executor ? `<@${executor.id}>` : 'Equipe de Moderação'}\n` +
        `<:motivo:1579287357096468621> **Motivo:** ${reason}\n` +
        '<:duracao:1579240042373840966> **Duração:** Permanente\n' +
        '<:expira_em:1579240013860704347> **Expira em:** Permanente'
      )
    )
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`<:data_hora:1579240040716967936> ${dateTime}`)
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2
  };
}

module.exports = {
  name: Events.GuildBanAdd,
  async execute(ban, client) {
    let executor = null;
    let reason = null;

    try {
      const auditLogs = await ban.guild.fetchAuditLogs({
        type: AuditLogEvent.MemberBanAdd,
        limit: 1
      });
      const entry = auditLogs.entries.first();

      // Avoid attributing a concurrent ban to the wrong audit-log entry.
      if (entry?.target?.id === ban.user.id) {
        executor = entry.executor ?? null;
        reason = entry.reason ?? null;
      }
    } catch (error) {
      console.warn(`Could not read ban audit logs for guild ${ban.guild.id}:`, error);
    }

    if (executor?.id && executor.id === client.user?.id) {
      return;
    }

    const motivoFinal = reason?.trim() || 'Não informado';
    const dataHoraFormatada = formatDateTime(new Date());

    try {
      await ban.user.send(createNotification(ban.guild, executor, motivoFinal, dataHoraFormatada));
    } catch (error) {
      console.warn(`Could not send ban notification DM to user ${ban.user.id}:`, error);
    }
  }
};
