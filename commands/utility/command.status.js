const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('status')
        .setDescription('Check your current server bot status'),

    async execute(interaction) {
        // Get shard ID (your bot is running with explicit shard config)
        // const shardId = interaction.client.shard?.ids[0] ?? 0;
        // console.log(interaction.client.shard)
        // // Map shard to location
        // const shardLocations = {
        //     0: 'Germany',
        //     1: 'Singapore'
        // };

        const embed = new EmbedBuilder()
            .setTitle('Server Status')
            .setColor(0x5865F2)
            .addFields(
                { name: 'Shard ID', value: "2,3", inline: true },
                { name: 'Location', value: process.env.LOCATION || 'Unknown', inline: true },
                { name: 'Ping', value: `${interaction.client.ws.ping}ms`, inline: true }
            )
            .setTimestamp()
            .setFooter({ text: 'RoVPPS' });

        await interaction.reply({ embeds: [embed] });
    }
};
