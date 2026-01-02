const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler')
module.exports = {
    data: new SlashCommandBuilder()
        .setName('custombind')
        .setDescription('initlizing server')
        .addSubcommand(subcommand => subcommand
            .setName('add')
            .setDescription("add")
            .addStringOption(option => option
                .setName('code')
                .setDescription('lua based code')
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
                .setName('id')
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
                    const code = interaction.options.getString('code');
                    const template = interaction.options.getString('template');
                    const prio = interaction.options.getNumber('priority') || 0;
                    const roles = interaction.options.getString('discord_roles') || '';
                    const allBinds = await nobloxhandler.getGuildCustomBinds(interaction.guild.id) || {};


                    const isOverride = Object
                        .values(allBinds)
                        .some(entry => entry.String === code);
                    const rolesArray = roles.match(/<@&(\d+)>/g)?.map(r => r.replace(/<@&|>/g, '')) || [];


                    const newbinds = {
                        Template: template,
                        Priority: prio,
                        Roles: rolesArray
                    };

                    const callback = await nobloxhandler.addGuildCustomBinds(interaction.guild.id, code, newbinds);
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
                                { name: "Code:", value: `${code}`, inline: false },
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
                    const custombinds = await nobloxhandler.getGuildCustomBinds(interaction.guild.id);
                    if (!custombinds || Object.keys(custombinds).length === 0) {
                        return interaction.editReply("No custom binds found.");
                    }

                    const entries = Object.entries(custombinds).map(([idx, entry]) => ({
                        idx,
                        code: entry.String,
                        ...entry.BindData
                    }));

                    // 3) Chunk into pages of up to 9 entries
                    const pageSize = 9;
                    const pages = [];
                    for (let i = 0; i < entries.length; i += pageSize) {
                        pages.push(entries.slice(i, i + pageSize));
                    }
                    const totalPages = pages.length;
                    let currentPage = 0;

                    // 4) Embed generator for page `p`
                    const generateEmbed = (p) => {
                        const slice = pages[p];
                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(`Custom Binds`)
                            .setDescription(`Page ${p + 1} of ${totalPages}`);

                        slice.forEach(item => {
                            const { idx, code, Template, Priority, Roles = [] } = item;
                            const rolesText = Roles.length
                                ? Roles.map(r => `<@&${r}>`).join(", ")
                                : "None";

                            embed.addFields({
                                name: `#${idx}`,
                                value:
                                    `• Code: \`${code}\`\n` +
                                    `• Template: \`${Template}\`\n` +
                                    `• Priority: ${Priority}\n` +
                                    `• Roles: ${rolesText}`,
                                inline: false
                            });
                        });

                        return embed;
                    };


                    const generateButtons = (p) => new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId('first_page')
                            .setLabel('⏮ First')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(p === 0),
                        new ButtonBuilder()
                            .setCustomId('previous_page')
                            .setLabel('◀ Prev')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(p === 0),
                        new ButtonBuilder()
                            .setCustomId('next_page')
                            .setLabel('Next ▶')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(p === totalPages - 1),
                        new ButtonBuilder()
                            .setCustomId('last_page')
                            .setLabel('Last ⏭')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(p === totalPages - 1)
                    );

                    const reply = await interaction.editReply({
                        embeds: [generateEmbed(currentPage)],
                        components: totalPages > 1 ? [generateButtons(currentPage)] : []
                    });


                    const collector = reply.createMessageComponentCollector({ time: 60000 });
                    collector.on('collect', async btnInt => {
                        if (btnInt.user.id !== interaction.user.id) {
                            return btnInt.reply({ content: "You can't control this.", ephemeral: true });
                        }

                        switch (btnInt.customId) {
                            case 'first_page': currentPage = 0; break;
                            case 'previous_page': currentPage = Math.max(0, currentPage - 1); break;
                            case 'next_page': currentPage = Math.min(totalPages - 1, currentPage + 1); break;
                            case 'last_page': currentPage = totalPages - 1; break;
                        }

                        await btnInt.update({
                            embeds: [generateEmbed(currentPage)],
                            components: [generateButtons(currentPage)]
                        });
                    });
                    collector.on('end', () => {
                        // remove buttons when collector stops
                        interaction.editReply({ components: [] });
                    });

                    break;
                case "delete":
                    try {
                        const index = interaction.options.getNumber('id') || 0;
                        const allbindss = await nobloxhandler.getGuildCustomBinds(interaction.guild.id);

                        if (!allbindss || Object.keys(allbindss).length === 0) {
                            return interaction.editReply({
                                embeds: [
                                    new EmbedBuilder()
                                        .setColor(0xFF0000)
                                        .setTitle("❌ Error")
                                        .setDescription("There are no custom binds in this server.")
                                ]
                            });
                        }

                        const result = await nobloxhandler.removeGuildCustomBinds(interaction.guild.id, index);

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
                                    .setDescription(`Successfully deleted Custom Bind ID **${index}**`)
                            ]
                        });

                    } catch (error) {
                        console.error("Error deleting custom bind:", error);

                        return interaction.editReply({
                            embeds: [
                                new EmbedBuilder()
                                    .setColor(0xFF0000)
                                    .setTitle("❌ Error")
                                    .setDescription(`An error occurred while deleting the custom bind:\n\`\`\`${error.message}\`\`\``)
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