const { REST, Routes, Client, GatewayIntentBits } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');

const commands = [];
const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath);

for (const folder of commandFolders) {
    const commandsPath = path.join(foldersPath, folder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));
    
    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        if ('data' in command && 'execute' in command) {
            commands.push(command.data.toJSON());
        } else {
            console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
        }
    }
}

const rest = new REST().setToken(process.env.TOKEN);


const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once('ready', async () => {
    console.log(`Logged in as ${client.user.tag}, deploying commands globally...`);

    try {
        console.log('Deploying commands globally...');
        const data = await rest.put(
            Routes.applicationCommands("1244233721863864331"), // Using this to register globally
            { body: commands }
        );
        console.log(`Successfully deployed ${data.length} commands globally.`);
    } catch (error) {
        console.error('Failed to deploy global commands:', error);
    }

    console.log('Finished deploying commands globally.');
    process.exit();
});

client.login(process.env.TOKEN);