const { SlashCommandBuilder } = require('discord.js');
const { executeChannelLock } = require('../../utils/channel-lock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Tranca este canal para @everyone.')
    .addStringOption((option) =>
      option
        .setName('motivo')
        .setDescription('Motivo para trancar o canal.')
        .setMaxLength(1000)
        .setRequired(false)
    ),
  prefix: { name: 'lock' },
  execute: (context) => executeChannelLock(context, 'lock')
};
