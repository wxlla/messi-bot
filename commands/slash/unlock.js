const { SlashCommandBuilder } = require('discord.js');
const { executeChannelLock } = require('../../utils/channel-lock');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Destranca este canal para @everyone.')
    .addStringOption((option) =>
      option
        .setName('motivo')
        .setDescription('Motivo para destrancar o canal.')
        .setMaxLength(1000)
        .setRequired(false)
    ),
  prefix: { name: 'unlock' },
  execute: (context) => executeChannelLock(context, 'unlock')
};
