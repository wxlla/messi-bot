const { Events } = require('discord.js');
const { handleVoiceStateUpdate } = require('../commands/slash/call');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    try {
      await handleVoiceStateUpdate(oldState, newState);
    } catch (err) {
      console.error('[voiceStateUpdate] handler failure', {
        message: err?.message,
        code: err?.code,
        rawError: err?.rawError
      });
    }
  }
};
