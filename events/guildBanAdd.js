const { Events } = require('discord.js');
const protection = require('../utils/booster-protection');

module.exports = {
  name: Events.GuildBanAdd,
  async execute(ban) {
    try {
      await protection.handleGuildBanAdd(ban);
    } catch (err) {
      protection.logError('guildBanAdd event wrapper', err);
    }
  }
};
