const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const nobloxhandler = require('../utility/handler');
const noblox = require('noblox.js');
const database = require('../../database/sqlite3dataconstructor');
const xpdb = require('../../database/xpbindsconstructor');

async function setXP(guildId, roblox_id, amount) {
    return new Promise((resolve, reject) => {
        xpdb.setXP(guildId, roblox_id, amount, (err, res) => {
            if (err) reject(err);
            else resolve(res);
        });
    });
}

async function addXp(guildId, roblox_id, amount) {
    return new Promise((resolve, reject) => {
        xpdb.addXP(guildId, roblox_id, amount, (err, res) => {
            if (err) reject(err);
            else resolve(res);
        });
    });
}

async function getXp(guildId, roblox_id) {
    return new Promise((resolve, reject) => {
        xpdb.getXP(guildId, roblox_id, (err, res) => {
            if (err) reject(err);
            else resolve(res);
        });
    });
}

module.exports = {
    data: new SlashCommandBuilder()
        .setName('xp')
        .setDescription('XP operations')
        .addSubcommand(subcommand =>
            subcommand
                .setName('add')
                .setDescription("Add XP to user")
                .addStringOption(option =>
                    option.setName('username').setDescription("Roblox username").setRequired(true)
                )
                .addNumberOption(option =>
                    option.setName('amount').setMinValue(1).setDescription('XP amount').setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('set')
                .setDescription("Set user's XP")
                .addStringOption(option =>
                    option.setName('username').setDescription("Roblox username").setRequired(true)
                )
                .addNumberOption(option =>
                    option.setName('amount').setMinValue(0).setDescription('XP amount').setRequired(true)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('view')
                .setDescription("View user's XP")
                .addStringOption(option =>
                    option.setName('username').setDescription("Roblox username")
                )
        ),

    async execute(interaction) {
        await interaction.deferReply();
        const member = await interaction.guild.members.fetch(interaction.user.id);

        const roles = member.roles.cache.filter(role => role.name !== '@everyone');
        const permCheck = await nobloxhandler.groupcheck(interaction.guild.id, interaction.user.id,roles, "canusexp");
        try {
            const subcommand = interaction.options.getSubcommand();
            const amount = interaction.options.getNumber('amount');
            let username = interaction.options.getString('username') || interaction.user.id;

            let roblox_id;
            let executorRobloxId;

            // Get executor's Roblox ID and target's Roblox ID
            try {
                const executorUpdate = await nobloxhandler.getupdate(interaction.user.id);
                executorRobloxId = executorUpdate?.getuser?.roblox_id;

                if (username === interaction.user.id) {
                    roblox_id = executorRobloxId;
                    username = executorUpdate?.getuser?.roblox_username;
                } else {
                    roblox_id = await nobloxhandler.getusername(username);
                }
            } catch (err) {
                console.error("Error resolving Roblox ID:", err);
                return interaction.editReply("❌ Could not find the Roblox user.");
            }

            let config, groupinfo;
            try {
                config = await new Promise((resolve, reject) => {
                    database.getGuildConfig(interaction.guild.id, (err, result) => {
                        if (err) reject(err);
                        else resolve(result);
                    });
                });
                if (!config) {
                    return interaction.editReply("❌ Guild configuration not found. Please run the /init command first.");
                }
                if (!config.PrimaryGroup || config.PrimaryGroup === 0) {
                    return interaction.editReply("❌ Primary group is not set in the guild configuration.");
                }

                groupinfo = await noblox.getGroup(config.PrimaryGroup);
            } catch (err) {
                console.error("Error loading config/group info:", err);
                return interaction.editReply("❌ Failed to load configuration or group info.");
            }

            switch (subcommand) {
                case "add":
                    if (!permCheck) return interaction.editReply("❌ You do not have permission to use this command.");
                    if (executorRobloxId == roblox_id) return interaction.editReply("❌ You can't use this command on yourself.");
                    try {
                        await addXp(interaction.guild.id, roblox_id, amount);
                        await interaction.editReply(`✅ Successfully added ${amount} XP to ${username}.`);
                    } catch (err) {
                        console.error("Error adding XP:", err);
                        await interaction.editReply("❌ Failed to add XP.");
                    }
                    try {
                        //emit log event
                        const logEmbed = new EmbedBuilder()
                            .setTitle("XP Added")
                            .addFields(
                                { name: "Executor", value: interaction.user.tag, inline: true },
                                { name: "User", value: username, inline: true },
                                { name: "Amount", value: amount.toString(), inline: true }
                            )
                            .setColor(0x5865F2)
                            .setTimestamp()
                            .setFooter({ text: "RoVPPS" });
                        interaction.client.emit('createLog', {
                            guildId: interaction.guild.id,
                            embed: logEmbed.toJSON(),
                            type: "xpLogsChannel"
                        });
                    } catch (logErr) {
                        console.error("Failed to emit log event:", logErr);
                    }
                    break;

                case "set":
                    if (!permCheck) return interaction.editReply("❌ You do not have permission to use this command.");
                    console.log(executorRobloxId, roblox_id)
                    if (executorRobloxId == roblox_id) return interaction.editReply("❌ You can't use this command on yourself.");
                    try {
                        await setXP(interaction.guild.id, roblox_id, amount);
                        await interaction.editReply(`✅ Successfully set ${username}'s XP to ${amount}.`);
                    } catch (err) {
                        console.error("Error setting XP:", err);
                        await interaction.editReply("❌ Failed to set XP.");
                    }
                    try {
                        const logEmbed = new EmbedBuilder()
                            .setTitle("XP Set")
                            .addFields(
                                { name: "Executor", value: `<@${interaction.user.id}>`},
                                { name: "User", value: username},
                                { name: "Amount", value: amount.toString() }
                            )
                            .setColor(0x5865F2)
                            .setTimestamp()
                            .setFooter({ text: "RoVPPS" });
                        interaction.client.emit('createLog', {
                            guildId: interaction.guild.id,
                            embed: logEmbed.toJSON(),
                            type: "xpLogsChannel"
                        });
                    } catch (logErr) {
                        console.error("Failed to emit log event:", logErr);
                    }
                    break;

                case "view":
                    try {
                        const url = await noblox.getPlayerThumbnail(roblox_id, "420x420", "png", true, "headshot");
                        const xpinfo = await getXp(interaction.guild.id, roblox_id);
                        const currentXP = xpinfo?.xp || 0;
                        const roles = await noblox.getRoles(config.PrimaryGroup);
                        const currentRankId = await noblox.getRankInGroup(config.PrimaryGroup, roblox_id);

                        const binds = await nobloxhandler.getXPBinds(interaction.guild.id);
                        const sortedBinds = binds.sort((a, b) => a.xp - b.xp);

                        const nextRank = sortedBinds.find(b =>
                            b.rankId > currentRankId && b.xp > currentXP && (!b.isLock || b.isLock === false)
                        );

                        let fieldName = groupinfo.name;
                        let fieldValue = "You're at the highest XP rank! 🎉";
                        let progressBar = "";

                        if (nextRank) {
                            const nextXP = nextRank.xp;
                            const diffXP = nextXP - currentXP;
                            const previousBind = [...sortedBinds].reverse().find(b => b.xp <= currentXP) || { xp: 0 };
                            const currentProgress = currentXP - previousBind.xp;
                            const neededXP = nextXP - previousBind.xp;

                            const percent = Math.floor((currentXP / nextXP) * 100);
                            
                            const totalBlocks = 15;
                            const filledBlocks = Math.round((percent / 100) * totalBlocks);
                            const emptyBlocks = totalBlocks - filledBlocks;

                            progressBar = "Progress: " + "✅".repeat(filledBlocks) + "🔳".repeat(emptyBlocks) + ` (${percent}%)`;

                            const nextRole = roles.find(r => r.rank === nextRank.rankId);
                            const nextRoleName = nextRole?.name || `Rank ${nextRank.rankId}`;
                            fieldValue = `${diffXP} more XP to reach **${nextRoleName}**.`;
                        }

                        const embed = new EmbedBuilder()
                            .setTitle(`${username}`)
                            .setDescription(`**CURRENT XP:** ${currentXP}`)
                            .setColor(5793266)
                            .addFields(
                                { name: fieldName, value: fieldValue },
                                ...(progressBar ? [{ name: '\u200B', value: progressBar }] : [])
                            )
                            .setTimestamp()
                            .setThumbnail(url[0]?.imageUrl || null)
                            .setFooter({ text: "RoVPPS" });

                        await interaction.editReply({ embeds: [embed] });

                    } catch (err) {
                        console.error("Error in view subcommand:", err);
                        await interaction.editReply("❌ Failed to view user XP.");
                    }
                    break;

                default:
                    await interaction.editReply("❌ Unknown subcommand.");
            }

        } catch (err) {
            console.error("Unexpected error in execute():", err);
            try {
                await interaction.editReply("❌ An unexpected error occurred.");
            } catch (editErr) {
                console.error("Failed to send fallback error message:", editErr);
            }
        }
    }
};