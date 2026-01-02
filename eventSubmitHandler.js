const database = require('./database/sqlite3dataconstructor');
const mongodb = require('./database/mongodbconstuctor');
const redis = require('redis');
const { EmbedBuilder } = require('discord.js');

const client = redis.createClient({
    socket: {
        host: '127.0.0.1', 
        port: 6379,
    },
});

let isRedisConnected = false;
async function ensureRedisConnected() {
    if (!isRedisConnected) {
        await client.connect();
        isRedisConnected = true;
    }
}

async function handleEventSubmit(interaction) {
    try {
        const guildId = interaction.guild.id;
        const hostId = interaction.user.id;
        const key = `${hostId}_${guildId}`;

        const config = await new Promise((resolve, reject) => {
            database.getGuildConfig(guildId, (err, result) => {
                if (err) reject(err);
                else resolve(result);
            });
        });

        const tDate = new Date().toLocaleDateString('en-US');
        const eventName = interaction.fields.getTextInputValue('EventName');
        const eventDescription = interaction.fields.getTextInputValue('description');
        const gameLink = interaction.fields.getTextInputValue('gamelink');

        await ensureRedisConnected();

        const reply = await client.get(key);
        if (!reply) {
            console.error('No event data found in Redis');
            await interaction.reply({ content: 'Failed to retrieve event data. Please try again. [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
            return;
        }

        const eventData = JSON.parse(reply);
        const mentionedRoles = eventData.mentionedRoles || [];
        const nextEventId = await mongodb.peekNextEventId(guildId);
        const announcementChannelId = eventData.AnnouncementChannelId;
        const descriptionLines = eventDescription
            .split(/\||\n/) 
            .map(line => `> - ${line.trim()}`);

        if (announcementChannelId) {
            try {
                const announcementChannel = await interaction.client.channels.fetch(announcementChannelId);
                if (announcementChannel) {

                    const embed = {
                        color: 0x5865F2,
                        title: 'Event Annoucement',
                        description: `## **Event:** ${eventName}\n**Id:** \`\`${nextEventId}\`\``,
                        fields: [
                            {
                                name: 'Date:',
                                value: `\`\`${tDate}\`\``,
                                inline: true
                            },
                            {
                                name: 'Requirements:',
                                value: descriptionLines.join('\n'),
                            },
                            {
                                name: `Game Link: ${gameLink}`,
                                value: "\u200B"
                            }
                        ],
                        footer: {
                            text: `Host: ${interaction.user.username} | Co-Host: N/A`,
                            icon_url: 'https://rovpps.xyz/asset/default.png',
                        },
                        image: {
                            url: 'https://rovpps.xyz/asset/defaultthumb.png',
                        },
                        author: {
                            name: 'RoVPPS',
                            url: 'https://rovpps.xyz', 
                            icon_url: 'https://rovpps.xyz/asset/default.png',
                        },
                    };

                    await announcementChannel.send({
                        content: mentionedRoles.join(' '),
                        embeds: [embed],
                        allowedMentions: {
                            roles: mentionedRoles.map(r => r.replace(/[<@&>]/g, '')),
                        },
                    });

                    const newTraining = {
                        Host: hostId,
                        Name: eventName,
                    };

                    await mongodb.createevent(guildId, newTraining);
                    const logembed = new EmbedBuilder()
                        .setColor(0x5865F2)
                        .setTitle('Event Created')
                        .setDescription(`Event "${eventName}" has been created successfully!`)
                        .addFields(
                            { name: 'Event ID', value: `\`${nextEventId}\``, inline: true },
                            { name: 'Host', value: `<@${hostId}>`, inline: true },
                            { name: 'Date', value: `\`${tDate}\``, inline: true },
                        )
                        .setTimestamp()
                        .setFooter({ text: 'RoVPPS' });

                    interaction.client.emit('createLog', {
                        guildId: interaction.guild.id,
                        embed: logembed.toJSON(),
                        type: "eventsLogsChannel"
                    });

                    // database.updateGuildConfigField(guildId, 'TrainingLogs', newTraining, (err) => {
                    //     if (err) return console.error(err);
                    // });

                    await client.del(key);
                }
            } catch (error) {
                console.error(`Failed to send message to announcement channel: ${error}`);
            }
        } else {
            console.error(`No announcement channel ID found for guild ${guildId}`);
        }

        await interaction.reply({ content: `Event "${eventName}" created successfully!`, ephemeral: true });

    } catch (error) {

        await interaction.reply({ content: 'There was an error while creating the event. [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)', ephemeral: true });
    }
}

module.exports = { handleEventSubmit };
