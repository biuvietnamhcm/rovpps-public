const { REST, Routes, Client, GatewayIntentBits } = require('discord.js');
const { clientId, token } = require('./config.json');

const rest = new REST().setToken(token);
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

(async () => {
    try {
        console.log('Deleting global commands...');
        await rest.put(Routes.applicationCommands(clientId), { body: [] });
        console.log('✅ Successfully deleted all global commands.');
    } catch (error) {
        console.error('❌ Failed to delete global commands:', error);
    }
})();

client.once('ready', async () => {
    try {
        console.log(`Logged in as ${client.user.tag}`);
        
        const guilds = client.guilds.cache.map(guild => guild.id);
        for (const guildId of guilds) {
            try {
                console.log(`Deleting commands for guild ${guildId}...`);
                await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: [] });
                console.log(`✅ Successfully deleted commands for guild ${guildId}.`);
            } catch (error) {
                console.error(`❌ Failed to delete commands for guild ${guildId}:`, error);
            }
        }

        console.log('Finished deleting all commands.');
        process.exit();
    } catch (error) {
        console.error('❌ Error while fetching guilds:', error);
        process.exit(1);
    }
});

client.login(token);