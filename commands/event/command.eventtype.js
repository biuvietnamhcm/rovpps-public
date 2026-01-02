const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ActionRowBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const nobloxhandler = require('../utility/handler');
const database = require('../../database/sqlite3dataconstructor');

const mongodb = require('../../database/mongodbconstuctor');
const redis = require('redis');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('event-type')
        .setDescription('Set a type for specific channel')
        .addSubcommand(subcommand =>
            subcommand
                .setName('view')
                .setDescription('View event types')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('new')
                .setDescription('Create a new event type')
                .addStringOption(option =>
                    option.setName('name')
                        .setDescription('Name of the event type')
                        .setRequired(true)
                )
                .addChannelOption(option =>
                    option.setName('channel')
                        .setDescription('Channel for event type.')
                        .addChannelTypes(0, 5)
                        .setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('delete')
                .setDescription('Delete an event type')
                .addStringOption(option =>
                    option.setName('name')
                        .setDescription('Name of the event type')
                        .setRequired(true)
                )
        ),

    async execute(interaction) {
        await interaction.deferReply();

        if (
            !interaction.member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
            return interaction.editReply(
                "🚫 You need the **Administrator** permission to run this command."
            );
        }
        const subcommand = interaction.options.getSubcommand();
        try {
            switch (subcommand) {
                case 'view': {
                    const allEvents = await nobloxhandler.getEventType(interaction.guild.id);

                    if (!allEvents || Object.keys(allEvents).length === 0) {
                        return interaction.editReply("❌ No event types found.");
                    }

                    const entries = Object.entries(allEvents); // [ [eventname, channelid], ... ]
                    let currentPage = 0;
                    const totalPages = Math.ceil(entries.length / 10);

                    const generateEmbed = (page) => {
                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle('📋 Event Types')
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        entries.slice(page * 10, (page + 1) * 10).forEach(([eventname, channelid]) => {
                            embed.addFields({
                                name: `🔹 ${eventname}`,
                                value: `Channel: <#${channelid}> (ID: \`${channelid}\`)`,
                                inline: false
                            });
                        });

                        return embed;
                    };

                    const generateButtons = (page) => new ActionRowBuilder().addComponents(
                        new ButtonBuilder()
                            .setCustomId('prev_event_page')
                            .setLabel('Previous')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(page === 0),
                        new ButtonBuilder()
                            .setCustomId('next_event_page')
                            .setLabel('Next')
                            .setStyle(ButtonStyle.Primary)
                            .setDisabled(page === totalPages - 1)
                    );

                    const reply = await interaction.editReply({
                        embeds: [generateEmbed(currentPage)],
                        components: [generateButtons(currentPage)]
                    });

                    const collector = reply.createMessageComponentCollector({ time: 60000 });

                    collector.on('collect', async (btnInteraction) => {
                        if (btnInteraction.user.id !== interaction.user.id) {
                            return btnInteraction.reply({ content: "⚠️ You cannot control this pagination.", ephemeral: true });
                        }

                        currentPage += btnInteraction.customId === 'next_event_page' ? 1 : -1;

                        await btnInteraction.update({
                            embeds: [generateEmbed(currentPage)],
                            components: [generateButtons(currentPage)]
                        });
                    });

                    collector.on('end', () => {
                        interaction.editReply({ components: [] });
                    });

                    break;
                }
                case 'new': {
                    const name = interaction.options.getString('name');
                    const channel = interaction.options.getChannel('channel');
                    // console.log(channel)
                    // if (!channel || !['GUILD_TEXT', 'GUILD_FORUM'].includes(channel.type)) {
                    //     return interaction.editReply('Please select a valid text or forum channel.');
                    // }
                    const result = await nobloxhandler.addEventType(interaction.guild.id, name, channel.id);
                    if (result) {
                        return interaction.editReply(`✅ Event type **${name}** created successfully in <#${channel.id}>.`);
                    } else {
                        return interaction.editReply('❌ Failed to create event type. It may already exist.');
                    }
                    break;
                }
                case 'delete':
                    const typeName = interaction.options.getString('name');
                    const deleteResult = await nobloxhandler.removeEventType(interaction.guild.id, typeName);
                    if (deleteResult) {
                        return interaction.editReply(`✅ Event type **${typeName}** deleted successfully.`);
                    } else {
                        return interaction.editReply(`❌ Event type **${typeName}** does not exist or could not be deleted.`);
                    }
                    break;
            }
        } catch (err) {
            const errorMsg = err.message || 'An unexpected error occurred.';
            return interaction.editReply(errorMsg);
        }
    }
};
