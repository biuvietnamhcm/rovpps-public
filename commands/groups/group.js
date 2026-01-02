const { SlashCommandBuilder, EmbedBuilder, ButtonBuilder, ActionRowBuilder, ButtonStyle } = require('discord.js');
const nobloxhandler = require('../utility/handler');
const database = require('../../database/sqlite3dataconstructor');
const redis = require('redis');

const redisClient = redis.createClient({
    socket: { host: '127.0.0.1', port: 6379 },
});
redisClient.connect();
const COOLDOWN_TIME = 3 * 60 * 1000;
module.exports = {
    data: new SlashCommandBuilder()
        .setName('group')
        .setDescription('Handle group request')
        .addSubcommand(subcommand =>
            subcommand
                .setName('list')
                .setDescription('View group requests')
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('deny')
                .setDescription('Deny group request')
                .addStringOption(option =>
                    option.setName('username')
                        .setDescription('Target Roblox username')
                        .setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('accept')
                .setDescription('Accept group request')
                .addStringOption(option =>
                    option.setName('username')
                        .setDescription('Target Roblox username')
                        .setRequired(true)
                )
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const roles = member.roles.cache.filter(r => r.name !== '@everyone');
        const permCheck = await nobloxhandler.groupcheck(interaction.guild.id, interaction.user.id, roles, "canuseranking");
        if (!permCheck)
            return interaction.editReply("You do not have permission to use this command.");

        const subcommand = interaction.options.getSubcommand();
        const apiKey = await new Promise((resolve, reject) =>
            database.getOpenCloudKey(interaction.guild.id, (err, key) => err ? reject(err) : resolve(key))
        );
        const username = interaction.options.getString('username');
        try {
            switch (subcommand) {
                case 'list': {
                    const lastRun = Number(await redisClient.get(`group-list:${interaction.guild.id}`) || 0);
                    if (Date.now() - lastRun < COOLDOWN_TIME) {
                        const mins = Math.ceil((COOLDOWN_TIME - (Date.now() - lastRun)) / 60_000);
                        return interaction.editReply(`⚠️ Please wait **${mins} minute(s)** before running this again.`);
                    }
                    await redisClient.set(`group-list:${interaction.guild.id}`, Date.now());
                    const raw = await nobloxhandler.fetchGroupJoinRequests(interaction.guild.id, apiKey);
                    if (!raw?.length)
                        return interaction.editReply("No group requests found.");

                    // 2) Extract numeric userIds
                    const userIds = raw.map(r =>
                        parseInt(r.path.split('/').pop(), 10)
                    );
                    const estTimeSec = Math.ceil(userIds.length / 100 * 1.5);
                    await interaction.editReply(
                        `🔄 System is gathering info... Estimated time: **${estTimeSec} second(s)**.`
                    );

                    const usernameMap = new Map();

                    const maxChunkSize = 100;
                    function delay(ms) {
                        return new Promise(resolve => setTimeout(resolve, ms));
                    }

                    for (let i = 0; i < userIds.length; i += maxChunkSize) {
                        const chunk = userIds.slice(i, i + maxChunkSize);

                        let success = false;
                        let attempts = 0;
                        const maxAttempts = 5;

                        while (!success && attempts < maxAttempts) {
                            try {
                                const res = await fetch('https://users.roblox.com/v1/users', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ userIds: chunk })
                                });

                                const json = await res.json();

                                if (!json.data) {
                                    console.error("Unexpected response:", json);
                                    if (json.errors?.[0]?.code === 4) {
                                        // Rate limited
                                        console.warn("Rate limited, retrying after delay...");
                                        await delay(1500 + attempts * 500); // exponential backoff
                                    } else {
                                        await delay(500);
                                    }
                                    attempts++;
                                    continue;
                                }

                                for (const user of json.data) {
                                    usernameMap.set(user.id, user.name);
                                }

                                success = true;
                            } catch (error) {
                                console.error("Fetch error:", error);
                                await delay(1000 + attempts * 500);
                                attempts++;
                            }
                        }

                        // Prevent hammering Roblox API
                        await delay(300);
                    }
                    // 4) Enrich & sort by date descending
                    const requests = raw
                        .map(r => {
                            const id = parseInt(r.path.split('/').pop(), 10);
                            return {
                                userId: id,
                                username: usernameMap.get(id) || 'Unknown',
                                createTime: new Date(r.createTime)
                            };
                        })
                        .sort((a, b) => b.createTime - a.createTime);

                    // 5) Chunk into pages of 9
                    const pages = [];
                    for (let i = 0; i < requests.length; i += 9) {
                        pages.push(requests.slice(i, i + 9));
                    }
                    let currentPage = 0;
                    const totalPages = pages.length;

                    // Embed generator
                    const generateEmbed = page => {
                        const embed = new EmbedBuilder()
                            .setColor(0x5865F2)
                            .setTitle(`Group Join Requests`)
                            .setDescription(`Page ${page + 1} / ${totalPages}`);

                        for (const r of pages[page]) {
                            embed.addFields({
                                name: `${r.username} (\`${r.userId}\`)`,
                                value: `Requested at: <t:${Math.floor(r.createTime.getTime() / 1000)}:f>`,
                                inline: false
                            });
                        }
                        return embed;
                    };

                    // Button row generator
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

                    // Collector to handle button clicks
                    const collector = reply.createMessageComponentCollector({
                        filter: btn => btn.user.id === interaction.user.id,
                        time: 120_000
                    });

                    collector.on('collect', async btn => {
                        switch (btn.customId) {
                            case 'first_page': currentPage = 0; break;
                            case 'previous_page': currentPage = Math.max(0, currentPage - 1); break;
                            case 'next_page': currentPage = Math.min(totalPages - 1, currentPage + 1); break;
                            case 'last_page': currentPage = totalPages - 1; break;
                        }
                        await btn.update({
                            embeds: [generateEmbed(currentPage)],
                            components: [generateButtons(currentPage)]
                        });
                    });

                    collector.on('end', () =>
                        interaction.editReply({ components: [] })
                    );
                    break;
                }

                case 'deny':
                    const userIds = await nobloxhandler.getusername(username);
                    if (!userIds)
                        return interaction.editReply("User not found or invalid username.");
                    await nobloxhandler.declineJoinRequest(interaction.guild.id, userId, apiKey);
                    return interaction.editReply(`✅ Denied group join request for **${username}**.`);
                case 'accept':
                    const userId = await nobloxhandler.getusername(username);
                    if (!userId)
                        return interaction.editReply("User not found or invalid username.");
                    await nobloxhandler.acceptJoinRequest(interaction.guild.id, userId, apiKey);
                    return interaction.editReply(`✅ Accepted group join request for **${username}**.`);
            }
        } catch (err) {
            console.error(err);
            const errorMsg = err.message || 'An unexpected error occurred.';
            return interaction.editReply(errorMsg);
        }
    }
};
