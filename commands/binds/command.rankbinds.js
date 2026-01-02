const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler')
module.exports = {
    data: new SlashCommandBuilder()
        .setName('rankbind')
        .setDescription('initlizing server')
        .addSubcommand(subcommand => subcommand
            .setName('add')
            .setDescription("add")
            .addNumberOption(option => option
                .setName('group_id')
                .setDescription('N/A')
                .setRequired(true)
            )
            .addNumberOption(option => option
                .setName('rank_id')
                .setDescription("N/A")
                .setRequired(true)
            )
            .addStringOption(option => option
                .setName('template')
                .setDescription("The nickname format for this bind")
                .setRequired(true)
            )
            .addNumberOption(option => option
                .setName('priority')
                .setDescription("Priorty for this bind")
                .setRequired(false)
            )
            .addStringOption(option => option
                .setName('discord_roles')
                .setDescription('the discord role you want to bind')
                .setRequired(false)
            )
        )
        .addSubcommand(subcommand => subcommand
            .setName('delete')
            .setDescription('delete')
            .addNumberOption(option => option
                .setName('group_id')
                .setDescription('bind id')
                .setRequired(true)
            )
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
        try {
            switch (interaction.options.getSubcommand()) {
                case "add":
                    const group_id = interaction.options.getNumber('group_id');
                    const rank_id = interaction.options.getNumber('rank_id');
                    const template = interaction.options.getString('template');
                    const prio = interaction.options.getNumber('priority') || 0;
                    const roles = interaction.options.getString('discord_roles') || '';
                    const allBinds = await nobloxhandler.getRankBinds(interaction.guild.id) || {};
                    const groupBinds = allBinds[group_id] || {};
                  
                    // 2️⃣ Check if this exact rank_id already exists → override
                    const isOverride = Object.values(groupBinds)
                      .some(b => b.RankId === rank_id);
                  
                    // Extract numeric role IDs from <@&...> format
                    const rolesArray = roles.match(/<@&(\d+)>/g)?.map(r => r.replace(/<@&|>/g, '')) || [];


                    const newbinds = {
                        RankId: rank_id,
                        Template: template,
                        Priority: prio,
                        Roles: rolesArray
                    };

                    const callback = await nobloxhandler.addrankbinds(interaction.guild.id, group_id, newbinds);
                    if (callback) {
                        const formattedRoles = rolesArray.length > 0
                            ? rolesArray.map(id => `<@&${id}>`).join(', ')
                            : "None";

                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(isOverride 
                                ? "Bind Modified Successful" 
                                : "Bind Addition Successful")
                            .addFields(
                                { name: "Rank Id:", value: `${rank_id}`, inline: false },
                                { name: "Template:", value: `${template}`, inline: false },
                                { name: "Priority:", value: `${prio}`, inline: false },
                                { name: "Roles:", value: formattedRoles, inline: false }
                            )
                            .setFooter({ text: `${interaction.user.username} • Today at ${new Date().toLocaleTimeString()}` });

                        await interaction.editReply({ embeds: [embed] });
                    }
                    else {
                        interaction.editReply("There are errors occurs during adding rank binds")
                    }
                    break;
                case "view":
                    const allbinds = await nobloxhandler.getRankBinds(interaction.guild.id);

                    if (!allbinds || Object.keys(allbinds).length === 0) {
                        return interaction.editReply("No rank binds found.");
                    }

                    // Sort group IDs
                    const groupIds = Object.keys(allbinds);

                    // Flatten all group data into a single paginated structure
                    let fullList = [];
                    let pageMapping = [];
                    groupIds.forEach(groupId => {
                        let ranks = Object.values(allbinds[groupId]);
                        for (let i = 0; i < ranks.length; i += 9) {
                            fullList.push({ groupId, ranks: ranks.slice(i, i + 9) });
                            pageMapping.push(groupId);
                        }
                    });

                    let currentPage = 0;
                    const totalPages = fullList.length;

                    // Function to generate an embed for the current page
                    const generateEmbed = (page) => {
                        const { groupId, ranks } = fullList[page];

                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(`Rankbinds - Group ${groupId}`)
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        ranks.forEach(rank => {
                            const formattedRoles = rank.Roles.length > 0
                                ? rank.Roles.map(id => `<@&${id}>`).join(', ')
                                : "None";

                            embed.addFields({
                                name: `Rank: ${rank.RankId}`,
                                value: `Template: \`${rank.Template}\`\nPriority: ${rank.Priority}\nRoles: ${formattedRoles}`,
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
                        const allbindss = await nobloxhandler.getRankBinds(interaction.guild.id);

                        if (!allbindss || Object.keys(allbindss).length === 0) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("There are no rank binds in this server.")
                                ]
                            });
                        }

                        const group_ids = interaction.options.getNumber('group_id');
                        const rank_ids = interaction.options.getNumber('rank_id');

                        const result = await nobloxhandler.removeRankBinds(interaction.guild.id, group_ids, rank_ids);

                        if (!result) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("Failed to delete the rank bind. It may not exist.")
                                ]
                            });
                        }

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0x5865F2)
                                    .setTitle("✅ Success")
                                    .setDescription(`Successfully deleted Rank ID **${rank_ids}** from Group ID **${group_ids}**`)
                            ]
                        });

                    } catch (error) {
                        console.error("Error deleting rank bind:", error);

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0xFF0000)
                                    .setTitle("❌ Error")
                                    .setDescription(`An error occurred while deleting the rank bind:\n\`\`\`${error.message}\`\`\``)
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