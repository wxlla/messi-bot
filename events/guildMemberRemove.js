const { Events } = require('discord.js');
const { saveMemberSnapshot } = require('../utils/boost-system');

module.exports = {
  name: Events.GuildMemberRemove,
  execute(member) {
    // Preserve the last known role hierarchy before a ban removes the member from cache.
    saveMemberSnapshot(member);
  }
};
