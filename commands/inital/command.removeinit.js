const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const database = require('../../database/sqlite3dataconstructor');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('rinit')
        .setDescription('Remove data for you server'),

    async execute(interaction) {
        if (interaction.user.id !== "870952739100823592") {
            return interaction.reply({ content: "Only biu can execute this", ephemeral: true });
        }
        const confirm = new ButtonBuilder()
            .setCustomId('confirm')
            .setLabel("Confirm")
            .setStyle(ButtonStyle.Danger);
        
        const cancel = new ButtonBuilder()
            .setCustomId('cancel')
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary);

        const row = new ActionRowBuilder().addComponents(cancel, confirm);


        await interaction.reply({
            content: `Are you sure you want to remove (reset) for current group ${interaction.guild.id}?`,
            components: [row],
        });

        const collectorFilter = i => i.user.id === interaction.user.id;

        try {
            const confirmation = await interaction.channel.awaitMessageComponent({ filter: collectorFilter, time: 60_000 });

            if (confirmation.customId === 'cancel') {
                return confirmation.update({ content: "Cancelled.", components: [] });
            }

            if (confirmation.customId === 'confirm') {
                database.checkdb(interaction.guild.id, (err, config) => {
                    if (err) {
                        console.error(err);
                        return confirmation.update({ content: "Database error occurred.", components: [] });
                    }

                    database.deleteGuild(interaction.guild.id, (err, stat) => {
                        if (err) {
                            return confirmation.update({ content: "Error deleting guild: " + err, components: [] });
                        }

                        confirmation.update({ content: `Removed: ${JSON.stringify(stat)}`, components: [] });
                    });
                });
            }

        } catch (error) {
            await interaction.editReply({ content: 'Confirmation not received within 1 minute, cancelling.', components: [] });
        }
    },
};
