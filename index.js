const fs = require('fs');
const path = require('path');
const { Client, Events, GatewayIntentBits, SlashCommandBuilder, Collection } = require('discord.js');
const database = require('./database/sqlite3dataconstructor')
const { handleEventSubmit } = require('./eventSubmitHandler')



const initLogPool = require('./logger');      
const logPool = initLogPool(2);            

const os = require('os');
console.log('Available CPU cores:', os.cpus().length);




const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,

    ],
    shards: [0],
    shardCount: 1
});

client.commands = new Collection();

const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath).filter(file => fs.statSync(path.join(foldersPath, file)).isDirectory());

for (const folder of commandFolders) {
    const commandsPath = path.join(foldersPath, folder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
            client.commands.set(command.data.name, command);
        } else {
            console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
        }
    }
}
client.on(Events.GuildCreate, guild => {
    console.log(`Joined new guild: ${guild.name} (${guild.id})`);

    database.checkdb(guild.id, (err, config) => {
        if (err) {
            console.error(`Error initializing config for guild ${guild.id}:`, err);
        } else {
            console.log(`Configuration initialized for guild ${guild.id}`);
        }
    });
});
client.on('createLog', task => {
    logPool.send(task);
});

client.on(Events.InteractionCreate, async interaction => {
    if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);

        if (!command) {
            console.error(`No command matching ${interaction.commandName} was found.`);
            return;
        }

        try {
            await command.execute(interaction);
        } catch (error) {
            console.error(error);
            if (interaction.replied || interaction.deferred) {
                await interaction.followUp({ content: 'There was an error while executing this command! [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
            } else {
                await interaction.reply({ content: 'There was an error while executing this command! [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
            }
        }
    }
    if (interaction.isModalSubmit() && interaction.customId === 'eventModel') {
        await handleEventSubmit(interaction);
    }
});

client.once('ready', () => {
    console.log(`Logged in as ${client.user.tag}!`);

    client.user.setPresence({
        activities: [{
            name: 'Updated at 25/12/2025',
            type: 3
        }],
        status: 'online'
    });
});
client.login(process.env.TOKEN);
