const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler')
module.exports = {
    data: new SlashCommandBuilder()
        .setName('groupbind')
        .setDescription('initlizing server')
        .addSubcommand(subcommand => subcommand
            .setName('add')
            .setDescription("add")
            .addNumberOption(option => option
                .setName('group_id')
                .setDescription('N/A')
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
                    const template = interaction.options.getString('template');
                    const prio = interaction.options.getNumber('priority') || 0;
                    const roles = interaction.options.getString('discord_roles') || '';
                    const existingBinds = await nobloxhandler.getGroupBind(interaction.guild.id) || {};
                    const isOverride = Object.prototype.hasOwnProperty.call(existingBinds, group_id);
                    // Extract numeric role IDs from <@&...> format
                    const rolesArray = roles.match(/<@&(\d+)>/g)?.map(r => r.replace(/<@&|>/g, '')) || [];
                    const newbinds = {
                        Template: template,
                        Priority: prio,
                        Roles: rolesArray
                    };

                    const callback = await nobloxhandler.addGroupBind(interaction.guild.id, group_id, newbinds);
                    if (callback) {
                        const formattedRoles = rolesArray.length > 0
                            ? rolesArray.map(id => `<@&${id}>`).join(', ')
                            : "None";

                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(isOverride ? "Bind Modified Successful" : "Bind Addition Successful")
                            .addFields(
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
                    const allbinds = await nobloxhandler.getGroupBind(interaction.guild.id);

                    if (!allbinds || Object.keys(allbinds).length === 0) {
                        return interaction.editReply("No group binds found.");
                    }

                    let fullList = Object.entries(allbinds).map(([groupId, bind]) => ({ groupId, ...bind }));

                    let currentPage = 0;
                    const totalPages = Math.ceil(fullList.length / 9);

                    const generateEmbed = (page) => {
                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(`Group Binds`)
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        fullList.slice(page * 9, (page + 1) * 9).forEach(bind => {
                            const formattedRoles = bind.Roles.length > 0
                                ? bind.Roles.map(id => `<@&${id}>`).join(', ')
                                : "None";

                            embed.addFields({
                                name: `Group: ${bind.groupId}`,
                                value: `Template: \`${bind.Template}\`\nPriority: ${bind.Priority}\nRoles: ${formattedRoles}`,
                                inline: false
                            });
                        });

                        return embed;
                    };

                    const generateButtons = (page) => new ActionRowBuilder().addComponents(
                        new ButtonBuilder().setCustomId('previous_page').setLabel('Previous').setStyle(ButtonStyle.Primary).setDisabled(page === 0),
                        new ButtonBuilder().setCustomId('next_page').setLabel('Next').setStyle(ButtonStyle.Primary).setDisabled(page === totalPages - 1)
                    );

                    const reply = await interaction.editReply({
                        embeds: [generateEmbed(currentPage)],
                        components: [generateButtons(currentPage)]
                    });

                    const collector = reply.createMessageComponentCollector({ time: 60000 });

                    collector.on('collect', async (buttonInteraction) => {
                        if (buttonInteraction.user.id !== interaction.user.id) {
                            return buttonInteraction.reply({ content: "You cannot control this pagination.", ephemeral: true });
                        }

                        currentPage += buttonInteraction.customId === 'next_page' ? 1 : -1;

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
                        const allbindss = await nobloxhandler.getGroupBind(interaction.guild.id);

                        if (!allbindss || Object.keys(allbindss).length === 0) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("There are no group binds in this server.")
                                ]
                            });
                        }

                        const group_ids = interaction.options.getNumber('group_id');

                        const result = await nobloxhandler.removeGroupBind(interaction.guild.id, group_ids)

                        if (!result) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("Failed to delete the group bind. It may not exist.")
                                ]
                            });
                        }

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0x5865F2)
                                    .setTitle("✅ Success")
                                    .setDescription(`Successfully deleted bind Group ID **${group_ids}**`)
                            ]
                        });

                    } catch (error) {
                        console.error("Error deleting rank bind:", error);

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0xFF0000)
                                    .setTitle("❌ Error")
                                    .setDescription(`An error occurred while deleting the group bind:\n\`\`\`${error.message}\`\`\``)
                            ]
                        });
                    }
                    break;
            }
        } catch (error) {
            console.error('Error in execute:', error.message);
            interaction.editReply('An error occurred while processing your request.');
        }
    }

};