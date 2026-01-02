const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler')
const noblox = require('noblox.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('denylists')
        .setDescription('Blacklist system')
        .addSubcommand(subcommand => subcommand
            .setName('user')
            .setDescription("add")
            .addStringOption(option => option
                .setName('username')
                .setDescription('N/A')
                .setRequired(true)
            )
            .addStringOption(option => option
                .setName('action')
                .setDescription("Action on denylist")
                .setRequired(true)
                .addChoices(
                    { name: 'None', value: 'none' },
                    { name: 'Kick', value: 'kick' },
                    { name: 'Ban', value: 'ban' },
                )


            )
            .addStringOption(option => option
                .setName('reason')
                .setDescription("Reason for this action")
                .setRequired(false)
            )

        )
        .addSubcommand(subcommand => subcommand
            .setName('group')
            .setDescription("add group denylist")
            .addNumberOption(option => option
                .setName('group_id')
                .setDescription('N/A')
                .setRequired(true)
            )
            .addStringOption(option => option
                .setName('action')
                .setDescription("Action on denylist")
                .setRequired(true)
                .addChoices(
                    { name: 'None', value: 'none' },
                    { name: 'Kick', value: 'kick' },
                    { name: 'Ban', value: 'ban' },
                )


            )
            .addStringOption(option => option
                .setName('reason')
                .setDescription("Reason for this action")
                .setRequired(false)
            )

        )
        .addSubcommand(subcommand => subcommand
            .setName('delete')
            .setDescription('delete')
            .addNumberOption(option => option
                .setName('id')
                .setDescription('id of the denylist')
                .setRequired(true)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('view')
            .setDescription('View list of denylist')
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
        const guildId = interaction.guild.id;
        const roblox_user = interaction.options.getString('username')
        const group_id = interaction.options.getNumber('group_id')
        const action = interaction.options.getString('action')
        const reason = interaction.options.getString('reason') || "No reason provided";
        const id = interaction.options.getNumber('id')
        try {
            switch (interaction.options.getSubcommand()) {
                case "user": {
                    const userId = await noblox.getIdFromUsername(roblox_user);
                    if (!userId) throw new Error(`Cannot find Roblox user: ${roblox_user}`);

                    const result = await nobloxhandler.addDenylist(guildId, "roblox_user", userId, action, reason);

                    // then use it in the embed
                    const embed = new EmbedBuilder()
                        .setColor(0x5865F2)
                        .setTitle("Denylist Addition Successful")
                        .addFields(
                            { name: "ID:", value: `${result.id}`, inline: true },
                            { name: "Type:", value: result.type === "roblox_user" ? "User" : "Group", inline: true },
                            { name: "Value:", value: result.value, inline: false },
                            { name: "Action:", value: result.action, inline: true },
                            { name: "Reason:", value: result.reason, inline: false }
                        )
                        .setFooter({
                            text: `${interaction.user.username} • Today at ${new Date().toLocaleTimeString()}`,
                        });

                    await interaction.editReply({ embeds: [embed] });

                    break;
                }
                case "group": {
                    const result = await nobloxhandler.addDenylist(guildId, "roblox_group", group_id, action, reason);

                    // then use it in the embed
                    const embed = new EmbedBuilder()
                        .setColor(0x5865F2)
                        .setTitle("Denylist Addition Successful")
                        .addFields(
                            { name: "ID:", value: `${result.id}`, inline: true },
                            { name: "Type:", value: result.type === "roblox_user" ? "User" : "Group", inline: true },
                            { name: "Value:", value: result.value, inline: false },
                            { name: "Action:", value: result.action, inline: true },
                            { name: "Reason:", value: result.reason, inline: false }
                        )
                        .setFooter({
                            text: `${interaction.user.username} • Today at ${new Date().toLocaleTimeString()}`,
                        });

                    await interaction.editReply({ embeds: [embed] });
                    break;
                }
                case "delete": {
                    try {
                        const result = await nobloxhandler.removeDenylist(guildId, id);
                        await interaction.editReply(`✅ ${result.message}`);
                    } catch (error) {
                        await interaction.editReply(`❌ ${error.message}`);
                    }
                    break;
                }
                case "view": {
                    const denylist = await nobloxhandler.getDenylist(interaction.guild.id);
                    
                    if (
                        (!denylist.roblox_user || denylist.roblox_user.length === 0) &&
                        (!denylist.roblox_group || denylist.roblox_group.length === 0)
                    ) {
                        return interaction.editReply("No denylist entries found.");
                    }

                    const robloxUserEntries = await Promise.all(
                        denylist.roblox_user.map(async (entry) => {
                            let username = "Unknown User";
                            try {
                                const userId = typeof entry.value === 'string' ? parseInt(entry.value) : entry.value;
                                username = await noblox.getUsernameFromId(userId);
                            } catch (err) {
                                console.warn("Failed to fetch username for", entry.value, err.message);
                            }
                            return {
                                ...entry,
                                displayValue: `👤 Username: **${username}**`,
                                type: "User"
                            };
                        })
                    );

                    const robloxGroupEntries = denylist.roblox_group.map(entry => ({
                        ...entry,
                        displayValue: `🏢 Group ID: **${entry.value}**`,
                        type: "Group"
                    }));

                    const entries = [...robloxUserEntries, ...robloxGroupEntries];

                    // Split into pages of 9
                    const chunkSize = 9;
                    const pages = [];
                    for (let i = 0; i < entries.length; i += chunkSize) {
                        pages.push(entries.slice(i, i + chunkSize));
                    }

                    let currentPage = 0;
                    const totalPages = pages.length;

                    const generateEmbed = (page) => {
                        const embed = new EmbedBuilder()
                            .setColor(0xFF5555)
                            .setTitle(`User or Group Denylist`)
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        pages[page].forEach(entry => {
                            embed.addFields({
                                name: `${entry.type} ID: ${entry.id}`,
                                value: `${entry.displayValue}\n🔧 Action: **${entry.action || "none"}**\n📌 Reason: ${entry.reason || "*No reason provided*"}`,
                                inline: false
                            });
                        });

                        return embed;
                    };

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
                            return buttonInteraction.reply({
                                content: "You cannot control this pagination.",
                                ephemeral: true
                            });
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
                }

            }
        } catch (error) {
            console.error('Error in execute:', error);
            await interaction.editReply(`An error occurred: ${error?.message || error}`);
        }
    }

};