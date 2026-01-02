const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler');
const noblox = require('noblox.js')
const db = require('../../database/sqlite3dataconstructor');
module.exports = {
    data: new SlashCommandBuilder()
        .setName('xpbinds')
        .setDescription('initlizing server')
        .addSubcommand(subcommand => subcommand
            .setName('add')
            .setDescription("add")
            .addNumberOption(option => option
                .setName('rank_id')
                .setDescription("N/A")
                .setRequired(true)
            )
            .addNumberOption(option => option
                .setName('req_xp')
                .setDescription("N/A")
                .setRequired(true)
            )
            .addBooleanOption(option => option
                .setName('is_locked')
                .setDescription('the discord role you want to bind')
                .setRequired(false)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('delete')
            .setDescription('delete')
            .addNumberOption(option => option
                .setName('rank_id')
                .setDescription('bind id')
                .setRequired(true)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('view')
            .setDescription('view all binds in server')
        )
    ,

    async execute(interaction) {
        await interaction.deferReply();
        if (
            !interaction.member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
            return interaction.editReply(
                "🚫 You need the **Administrator** permission to run this command."
            );
        }
        const rank_id = interaction.options.getNumber('rank_id');
        const xp = interaction.options.getNumber('req_xp');
        const isLocked = interaction.options.getBoolean('is_locked');
        const config = await new Promise((resolve, reject) => {
            db.getGuildConfig(interaction.guild.id, (err, result) => {
                if (err) reject(err);
                else resolve(result);
            });
        });
        let roles;
        try {
            if(config.PrimaryGroup === 0 || !config.PrimaryGroup) {
                return interaction.editReply(
                    `❌ Please set a valid **Primary Group ID** in your [dashboard](https://rovpps.xyz/dashboard/server)`
                );
            }
            roles = await noblox.getRoles(config.PrimaryGroup);
            if (!roles || !Array.isArray(roles) || roles.length === 0) {
                return interaction.editReply(
                    `❌ Could not fetch group roles. Please check if the Primary Group ID is valid.\nYou can set it here: [dashboard](https://rovpps.xyz/dashboard/server)`
                );
            }
        } catch (err) {
            console.error("Error fetching roles:", err.message);
            return interaction.editReply(
                `❌ Failed to retrieve group roles due to an error.\nPlease ensure you've set a valid **Primary Group ID** in your [dashboard](https://rovpps.xyz/dashboard/server)`
            );
        }
        const role = roles.find(r => r.rank === rank_id);
        try {
            switch (interaction.options.getSubcommand()) {
                case "add":
                    if (!role) {
                        return interaction.editReply(`❌ The rank_id ${rank_id} does not exist in the group roles.`);
                    }
                    const callback = await nobloxhandler.addXPBinds(interaction.guild.id, rank_id, xp, isLocked);
                    if (callback) {

                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle("Bind Addition Successful")
                            .addFields(
                                { name: "Rank Id:", value: `${rank_id}`, inline: false },
                                { name: "XP Required:", value: `${xp}`, inline: false },
                                { name: "Lock:", value: `${isLocked ? "Yes" : "No"}`, inline: false },
                            )
                            .setFooter({ text: `${interaction.user.username} • Today at ${new Date().toLocaleTimeString()}` });

                        await interaction.editReply({ embeds: [embed] });
                    }
                    else {
                        interaction.editReply("There are errors occurs during adding xp binds")
                    }
                    break;
                case "view":
                    let xpbinds = await nobloxhandler.getXPBinds(interaction.guild.id);

                    if (!xpbinds || xpbinds.length === 0) {
                        return interaction.editReply("No XP binds found.");
                    }

                    // Sort by rankId ascending
                    xpbinds.sort((a, b) => a.rankId - b.rankId);

                    // Pagination (group into chunks of 9)
                    let fullList = [];
                    for (let i = 0; i < xpbinds.length; i += 9) {
                        fullList.push(xpbinds.slice(i, i + 9));
                    }
                    let currentPage = 0;
                    const totalPages = fullList.length;

                    // Embed Generator (now include role name)
                    const generateEmbed = (page) => {
                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(`XP Binds`)
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        fullList[page].forEach(rank => {
                            const role = roles.find(r => r.rank === rank.rankId);
                            const roleName = role ? role.name : "Unknown Role";

                            const rankId = rank.rankId || "N/A";
                            const xp = rank.xp || 0;
                            const isLocked = rank.isLock ? "Yes" : "No";

                            embed.addFields({
                                name: `Rank ID: ${rankId} | Role: ${roleName}`,
                                value: `XP: \`${xp}\`\nLocked: ${isLocked}`,
                                inline: true
                            });
                        });

                        return embed;
                    };


                    // Function to generate pagination buttons
                    const generateButtons = (page) => {
                        return new ActionRowBuilder().addComponents(
                            new ButtonBuilder()
                                .setCustomId('first_page')
                                .setLabel('First Page')
                                .setStyle(ButtonStyle.Primary)
                                .setDisabled(page === 0),
                            new ButtonBuilder()
                                .setCustomId('previous_page')
                                .setLabel('Previous Page')
                                .setStyle(ButtonStyle.Primary)
                                .setDisabled(page === 0),
                            new ButtonBuilder()
                                .setCustomId('next_page')
                                .setLabel('Next Page')
                                .setStyle(ButtonStyle.Primary)
                                .setDisabled(page === totalPages - 1),
                            new ButtonBuilder()
                                .setCustomId('last_page')
                                .setLabel('Last Page')
                                .setStyle(ButtonStyle.Primary)
                                .setDisabled(page === totalPages - 1)
                        );
                    };

                    const reply = await interaction.editReply({
                        embeds: [generateEmbed(currentPage)],
                        components: [generateButtons(currentPage)]
                    });

                    const collector = reply.createMessageComponentCollector({ time: 60000 });

                    collector.on('collect', async (buttonInteraction) => {
                        if (buttonInteraction.user.id !== interaction.user.id) {
                            return buttonInteraction.reply({ content: "You cannot control this pagination.", ephemeral: true });
                        }

                        switch (buttonInteraction.customId) {
                            case 'first_page': currentPage = 0; break;
                            case 'previous_page': currentPage = Math.max(0, currentPage - 1); break;
                            case 'next_page': currentPage = Math.min(totalPages - 1, currentPage + 1); break;
                            case 'last_page': currentPage = totalPages - 1; break;
                        }

                        await buttonInteraction.update({
                            embeds: [generateEmbed(currentPage)],
                            components: [generateButtons(currentPage)]
                        });
                    });

                    collector.on('end', () => {
                        interaction.editReply({ components: [] });
                    });

                    break;
                case "delete":
                    try {
                        const allbindss = await nobloxhandler.getXPBinds(interaction.guild.id);

                        if (!allbindss || Object.keys(allbindss).length === 0) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("There are no xp binds in this server.")
                                ]
                            });
                        }


                        const result = await nobloxhandler.removeXPsbinds(interaction.guild.id, rank_id);

                        if (!result) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("Failed to delete the xp bind. It may not exist.")
                                ]
                            });
                        }

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0x5865F2)
                                    .setTitle("✅ Success")
                                    .setDescription(`Successfully deleted xp ID **${rank_id}**`)
                            ]
                        });

                    } catch (error) {
                        console.error("Error deleting xp bind:", error);

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0xFF0000)
                                    .setTitle("❌ Error")
                                    .setDescription(`An error occurred while deleting the xp bind:\n\`\`\`${error.message}\`\`\``)
                            ]
                        });
                    }

            }
        } catch (error) {
            console.error('Error in execute:', error.message);
            interaction.editReply('An error occurred while processing your request.');
        }
    }

};