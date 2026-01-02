const { SlashCommandBuilder } = require('discord.js');
const nobloxhandler = require('./handler'); // Importing handler.js
const e = require('express');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setrank')
        .setDescription('Set a player\'s rank in a Roblox group')
        .addSubcommand(subcommand =>
            subcommand
                .setName('roblox-username')
                .setDescription('Set rank via Roblox username')
                .addStringOption(option =>
                    option.setName('username')
                        .setDescription('Target Roblox username')
                        .setRequired(true)
                )
                .addNumberOption(option =>
                    option.setName('rank-id')
                        .setDescription('New rank ID')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for rank change')
                        .setRequired(false)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('discord-user')
                .setDescription('Set rank via Discord user (must be verified with RoVPPS)')
                .addUserOption(option =>
                    option.setName('user')
                        .setDescription('Discord user to set rank')
                        .setRequired(true)
                )
                .addNumberOption(option =>
                    option.setName('rank-id')
                        .setDescription('New rank ID')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option.setName('reason')
                        .setDescription('Reason for rank change')
                        .setRequired(false)
                )
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const member = await interaction.guild.members.fetch(interaction.user.id);

        const roles = member.roles.cache.filter(role => role.name !== '@everyone');
        const permCheck = await nobloxhandler.groupcheck(interaction.guild.id, interaction.user.id, roles,"canuseranking");
        if (!permCheck) {
            return interaction.editReply("❌ You do not have permission to use this command.");
        }

        const reason = interaction.options.getString('reason') || "No reason provided";
        const rankId = interaction.options.getNumber('rank-id');

        try {
            switch (interaction.options.getSubcommand()) {
                case "roblox-username": {
                    const username = interaction.options.getString('username');
                    const userId = await nobloxhandler.getusername(username);
                    if (!userId) {
                        return interaction.editReply(`❌ Could not find a Roblox user with the username: **${username}**`);
                    }
                    const result = await nobloxhandler.setrank(interaction.guild.id, userId, rankId, interaction.user.id, reason);                    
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
                    const result = await nobloxhandler.setrank(interaction.guild.id, roVppsData.getuser.roblox_id, rankId, interaction.user.id, reason);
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
            console.error("Error while executing setrank command:", error);
            return interaction.editReply(error.message || "❌ An error occurred while executing the command.");
        }
    }
};
