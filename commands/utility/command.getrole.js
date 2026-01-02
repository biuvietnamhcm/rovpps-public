const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const noblox = require('noblox.js');
const database = require('../../database/sqlite3dataconstructor')
module.exports = {
    data: new SlashCommandBuilder()
        .setName('getrole')
        .setDescription('Get group role info'),
    
    async execute(interaction) {
        await interaction.deferReply();
        try {
            
            const config = await new Promise((resolve, reject) => {
                database.getGuildConfig(interaction.guild.id, (err, result) => {
                    if (err) reject(err);
                    else resolve(result);
                });
            });
            if(config.PrimaryGroup == 0){await interaction.followUp("You have set primary group yet"); return}
            const roles = await noblox.getRoles(config.PrimaryGroup);
                    
            let roleList = roles.map(role => `${role.rank}: ${role.name}`).join('\n');

            if (roleList.length > 4000) { // Adjusted for Discord's embed limits
                roleList = roleList.slice(0, 4000) + '...\n(List truncated)';
            }

            const embed = new EmbedBuilder()
                .setTitle("Group Role:")
                .setColor("#0099ff")
                .setAuthor({
                    name: "RoVPPS Management System",
                    iconURL: "https://upload.wikimedia.org/wikipedia/vi/9/99/Bieu_trung_canh_ve_VN.png"
                })
                .setFooter({
                    text: "RoVPPS System",
                    iconURL: "https://upload.wikimedia.org/wikipedia/vi/9/99/Bieu_trung_canh_ve_VN.png"
                })
                .setTimestamp(new Date())
                .setDescription(`${roleList}`);

            await interaction.followUp({ embeds: [embed] });
        } catch (err) {
            console.error(err);
            await interaction.followUp("An error occurred while fetching roles.");
        }
    }
};