const { SlashCommandBuilder } = require('discord.js');
const nobloxhandler = require('./handler'); // Importing handler.js
const xpdb = require('../../database/xpbindsconstructor');
async function getXp(guildId, roblox_id) {
    return new Promise((resolve, reject) => {
        xpdb.getXP(guildId, roblox_id, (err, res) => {
            if (err) reject(err);
            else {
                resolve(res)
            }
        })
    })
}
async function setXP(guildId, roblox_id, amount) {
    console.log(guildId)
    return new Promise((resolve, reject) => {
        xpdb.setXP(guildId, roblox_id, amount, (err, res) => {
            if (err) reject(err);  // Reject the Promise on error
            else {
                console.log(res);
                resolve(res);  // Resolve the Promise with the result
            }
        });
    });
}
module.exports = {
    data: new SlashCommandBuilder()
        .setName('promote')
        .setDescription('Promote a player in a Roblox group')
        .addSubcommand(subcommand =>
            subcommand
                .setName('roblox-username')
                .setDescription('Promote via Roblox username')
                .addStringOption(option =>
                    option.setName('username')
                        .setDescription('Target Roblox username')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for promotion')
                        .setRequired(false)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('discord-user')
                .setDescription('Promote via Discord user (must be verified with RoVPPS)')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('Discord user to promote')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for promotion')
                        .setRequired(false)
                )
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const member = await interaction.guild.members.fetch(interaction.user.id);

        const roles = member.roles.cache.filter(role => role.name !== '@everyone');
        const permCheck = await nobloxhandler.groupcheck(interaction.guild.id, interaction.user.id, roles, "canuseranking");
        if (!permCheck) {
            return interaction.editReply("❌ You do not have permission to use this command.");
        }

        const reason = interaction.options.getString('reason') || "No reason provided";

        try {
            switch (interaction.options.getSubcommand()) {
                case "roblox-username": {
                    const username = interaction.options.getString('username');
                    const userId = await nobloxhandler.getusername(username);
                    if (!userId) {
                        return interaction.editReply(`❌ Could not find a Roblox user with the username: **${username}**`);
                    }
                    const result = await nobloxhandler.promote(interaction.guild.id, userId, interaction.user.id, reason);
                    interaction.client.emit('createLog', {
                        guildId: interaction.guild.id,
                        embed: result.data,
                        type: "rankingLogsChannel"
                    });
                    return interaction.editReply({ embeds: [result] });
                }
                case "discord-user": {
                    const user = interaction.options.getUser('user');
                    const roVppsData = await nobloxhandler.getupdate(user.id);
                    if (!roVppsData || !roVppsData.getuser?.roblox_id) {
                        return interaction.editReply(`❌ Could not find a linked Roblox account for Discord user: **${user.tag}**`);
                    }
                    const result = await nobloxhandler.promote(interaction.guild.id, roVppsData.getuser.roblox_id, interaction.user.id, reason);
                    interaction.client.emit('createLog', {
                        guildId: interaction.guild.id,
                        embed: result.data,
                        type: "rankingLogsChannel"
                    });
                    
                    return interaction.editReply({ embeds: [result] });
                }
                default:
                    return interaction.editReply("❌ Invalid subcommand.");
            }
        } catch (error) {
            console.error("Error while executing promote command:", error);
            return interaction.editReply(error.message || "❌ An error occurred while executing the command.");
        }
    }
};
