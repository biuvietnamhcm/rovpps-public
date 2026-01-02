const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('verify')
        .setDescription('Verify with VPPS'),
    async execute(interaction) {
        await interaction.deferReply();

        const oauthUrl = `https://rovpps.xyz/login`;

        // Create an embed
        const embed = new EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle("Verification Process")
            .setDescription("Link discord with roblox account")
            .setTimestamp()
            .setFooter({ text: "VPPS Verification" });

        const button = new ButtonBuilder()
            .setLabel("Link Account")
            .setURL(oauthUrl)
            .setStyle(ButtonStyle.Link);

        const row = new ActionRowBuilder().addComponents(button);

        await interaction.editReply({ embeds: [embed], components: [row]});
    },
};
