
const { parentPort } = require('worker_threads');
const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const database = require('../database/sqlite3dataconstructor');

parentPort.on('message', async ({ guildId, embed, type}) => {



  
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  try {
    await client.login(process.env.TOKEN);

    const guild = await client.guilds.fetch(guildId).catch(() => null);
    const config = await new Promise((resolve, reject) => {
      database.getGuildConfig(guildId, (err, result) => {
        if (err) reject(err);
        else resolve(result);
      });
    });
    if (!guild) return client.destroy();
    await guild.channels.fetch();
    const logTypeKey = type || 'logsChannel';
    const logChannelId = config?.Logs?.[logTypeKey];

    const channel = logChannelId
      ? guild.channels.cache.get(logChannelId)
      : null;
    if (channel) {
      const logEmbed = EmbedBuilder.from(embed);
      await channel.send({ embeds: [logEmbed] });
    }
  } catch (err) {
    console.error('[LogWorker] error:', err);
  } finally {
    client.destroy();
  }
});
