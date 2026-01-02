const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType
} = require('discord.js');
const database = require('../../database/sqlite3dataconstructor');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('init')
        .setDescription('Initializing server'),
    async execute(interaction) {
        const sendConfigEmbed = async (page = 0, isRefresh = false, componentInteraction = null, mode = 'ranks') => {
            try {
                database.checkdb(interaction.guild.id, async (err, config) => {
                    if (err) {
                        console.error("Database error:", err);
                        if (!interaction.replied) {
                            try {
                                await interaction.reply({ content: '❌ Failed to load server configuration. [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
                            } catch (e) {
                                console.error("Failed to reply about DB error:", e);
                            }
                        }
                        return;
                    }

                    try {
                        const itemsPerPage = 10;
                        const allGroupRanks = config.Whitelist.GroupRank || {};
                        const groupIds = Object.keys(allGroupRanks);

                        // Build a flattened list of ranks with their group ID
                        const groupedPages = [];
                        groupIds.forEach(groupId => {
                            const ranks = Object.entries(allGroupRanks[groupId] || {});
                            for (let i = 0; i < ranks.length; i += itemsPerPage) {
                                groupedPages.push({
                                    groupId,
                                    ranks: ranks.slice(i, i + itemsPerPage)
                                });
                            }
                        });

                        const trainings = config.TrainingLogs || [];
                        const totalPages = mode === 'ranks' ? groupedPages.length : Math.ceil(trainings.length / itemsPerPage);

                        const embed = new EmbedBuilder()
                            .setTitle('🔧 Server Configuration')
                            .setColor(0x00AE86)
                            .addFields(
                                { name: 'Primary Group ID', value: `\`${config.PrimaryGroup}\``, inline: false },
                                { 
                                    name: '🟢 Verified Role', 
                                    value: (Array.isArray(config.VerifiedRole) 
                                        ? config.VerifiedRole.map(role => `• <@&${role}>`).join('\n') 
                                        : `• <@&${config.VerifiedRole}>`
                                    ), 
                                    inline: true 
                                },
                                { 
                                    name: '🔴 Unverified Role', 
                                    value: (Array.isArray(config.UnverifiedRole) 
                                        ? config.UnverifiedRole.map(role => `• <@&${role}>`).join('\n') 
                                        : `• <@&${config.UnverifiedRole}>`
                                    ), 
                                    inline: true 
                                }
                            )
                            .setFooter({
                                text: `Page ${page + 1}/${totalPages} | Viewing: ${mode === 'ranks' ? `Group Ranks - ${groupedPages[page]?.groupId || 'N/A'}` : 'Training Logs'}`,
                            })
                            .setTimestamp();

                        if (mode === 'ranks') {
                            const current = groupedPages[page];
                            const rankDisplay = current?.ranks.map(([rank, perms]) => {
                                const xp = perms.canusexp ? '✅' : '❌';
                                const rankAccess = perms.canuseranking ? '✅' : '❌';
                                const eventAccess = perms.canuseevent ? '✅' : '❌';  // New event field
                                const paddedRank = String(rank).padStart(3, ' ');
                                return `Rank ${paddedRank}: XP ${xp} | Ranking ${rankAccess} | Event Access ${eventAccess}`;
                            }).join('\n') || '*No ranks available*';
                            
                            embed.addFields({
                                name: `📊 Group Ranks - ${current?.groupId || 'Unknown'}`,
                                value: `\`\`\`\n${rankDisplay}\n\`\`\`` // Use code block for rank display
                            });
                            
                        } else if (mode === 'trainings') {
                            const pageTrainings = trainings.slice(page * itemsPerPage, (page + 1) * itemsPerPage);

                            const maxIdLength = Math.max(...pageTrainings.map(log => String(log.Id).length), 2);
                            
                            const trainingDisplay = pageTrainings.map(log => {
                                const paddedId = String(log.Id).padStart(maxIdLength, ' ');
                                return `• ID: ${paddedId} | "${log.Name}" by <@${log.Host}>`;
                            }).join('\n') || '*No training logs available*';
                            
                            embed.addFields({
                                name: '📅 Training Logs',
                                value: `${trainingDisplay}\n`
                            });
                        }

                        const row = new ActionRowBuilder().addComponents(
                            new ButtonBuilder()
                                .setCustomId('prev_page')
                                .setLabel('⏮ Prev')
                                .setStyle(ButtonStyle.Secondary)
                                .setDisabled(page === 0),
                            new ButtonBuilder()
                                .setCustomId('next_page')
                                .setLabel('⏭ Next')
                                .setStyle(ButtonStyle.Secondary)
                                .setDisabled(page >= totalPages - 1),
                            new ButtonBuilder()
                                .setCustomId('toggle_view')
                                .setLabel(mode === 'ranks' ? '📅 View Trainings' : '📊 View Ranks')
                                .setStyle(ButtonStyle.Primary),
                            new ButtonBuilder()
                                .setCustomId('refresh')
                                .setLabel('🔄 Refresh')
                                .setStyle(ButtonStyle.Success)
                        );

                        if (isRefresh && componentInteraction) {
                            await componentInteraction.update({ embeds: [embed], components: [row] });
                        } else {
                            const reply = await interaction.reply({ embeds: [embed], components: [row], fetchReply: true });

                            const collector = reply.createMessageComponentCollector({
                                componentType: ComponentType.Button,
                                time: 120_000,
                            });

                            let currentPage = page;
                            let currentMode = mode;

                            collector.on('collect', async (i) => {
                                if (i.user.id !== interaction.user.id) {
                                    return i.reply({ content: 'Only the command user can use these buttons.', ephemeral: true });
                                }

                                if (i.customId === 'next_page') currentPage++;
                                if (i.customId === 'prev_page') currentPage--;
                                if (i.customId === 'refresh') currentPage = 0;
                                if (i.customId === 'toggle_view') {
                                    currentMode = currentMode === 'ranks' ? 'trainings' : 'ranks';
                                    currentPage = 0;
                                }

                                await sendConfigEmbed(currentPage, true, i, currentMode);
                            });

                            collector.on('end', async () => {
                                try {
                                    await interaction.editReply({ components: [] });
                                } catch (e) {
                                    console.error("Error clearing components on timeout:", e);
                                }
                            });
                        }
                    } catch (errInLogic) {
                        console.error("Error during embed generation or reply:", errInLogic);
                    }
                });
            } catch (outerErr) {
                console.error("Unexpected error in sendConfigEmbed():", outerErr);
            }
        };

        try {
            await sendConfigEmbed();
        } catch (outerExecuteError) {
            console.error("Error in /init command execution:", outerExecuteError);
            if (!interaction.replied) {
                await interaction.reply({ content: '❌ Something went wrong running this command. [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
            }
        }
    }
};
