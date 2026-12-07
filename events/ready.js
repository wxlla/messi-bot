// Evento de inicialização e sincronização única dos Slash Commands ativos.
const { Events } = require('discord.js');

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    console.log(`Logged in as ${client.user.tag}; prefix: ${client.prefix}`);
  }
};
