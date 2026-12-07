const { Events } = require('discord.js');
const { handleMemberBoostUpdate } = require('../utils/boost-system');

module.exports = {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    await handleMemberBoostUpdate(oldMember, newMember);
  }
};
