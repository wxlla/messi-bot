const { Events } = require('discord.js');
const { syncAllGuildBoosters } = require('../utils/boost-system');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`Logged in as ${client.user.tag}; prefix: ${client.prefix}`);
    await syncAllGuildBoosters(client);
  }
};
