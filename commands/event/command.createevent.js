const { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, EmbedBuilder, AttachmentBuilder, StringSelectMenuBuilder, ComponentType } = require('discord.js');
const { GridFSBucket } = require('mongodb'); // At the top if not already
const redis = require('redis');
const client = redis.createClient({
    socket: {
        host: '127.0.0.1',  // Use the correct host IP for your Redis server
        port: 6379,
    },
});
const nobloxhandler = require('../utility/handler');
const mongodbconstuctor = require('../../database/mongodbconstuctor');
client.on('error', (err) => console.error('Redis Client Error', err));
let isRedisConnected = false;
async function ensureRedisConnected() {
    if (!isRedisConnected) {
        await client.connect();
        isRedisConnected = true;
    }
}
module.exports = {
    data: new SlashCommandBuilder()
        .setName('event')
        .setDescription('init event')
        .addSubcommand(subcommand =>
            subcommand
                .setName('create')
                .setDescription("create an event")
                .addStringOption(option =>
                    option
                        .setName('roles')
                        .setDescription('Mention one or more roles to ping')
                        .setRequired(false)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('log')
                .setDescription('log an event')
                .addNumberOption(option =>
                    option
                        .setName('id')
                        .setDescription('Name of the event')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option
                        .setName('attendees')
                        .setDescription('roblox usernames of attendees')
                        .setRequired(true)
                )
                .addAttachmentOption(option =>
                    option
                        .setName('proof')
                        .setDescription('Proof of event completion (e.g., screenshot)')
                        .setRequired(true)
                )
                .addStringOption(option =>
                    option
                        .setName('passed')
                        .setDescription('List of passed attendees')
                        .setRequired(false)
                )
                .addStringOption(option =>
                    option
                        .setName('failed')
                        .setDescription('List of failed attendees')
                        .setRequired(false)
                )
        )
        .addSubcommand(subcommand =>
            subcommand
                .setName('view')
                .setDescription('view event logs')
                .addNumberOption(option =>
                    option
                        .setName('id')
                        .setDescription('ID of the event to view logs for')
                        .setRequired(true)
                )
        ),
    async execute(interaction) {
        const member = await interaction.guild.members.fetch(interaction.user.id);

        const roles = member.roles.cache.filter(role => role.name !== '@everyone');
        const permCheck = await nobloxhandler.groupcheck(interaction.guild.id, interaction.user.id, roles, "canuseevent");
        if (!permCheck) {
            return interaction.reply({
                content: "❌ You do not have permission to use this command.",
                flags: 64, // Ephemeral flag to make the message visible only to the user
            });
        }
        try {
            switch (interaction.options.getSubcommand()) {
                case "create": {

                    const eventTypes = await nobloxhandler.getEventType(interaction.guild.id);

                    if (!eventTypes || Object.keys(eventTypes).length === 0) {
                        return interaction.reply({
                            content: "⚠️ You need to create at least one event type first using `/event-type new`.",
                        });
                    }

                    const roleMentionString = interaction.options.getString('roles');
                    let mentionedRoles = [];

                    if (roleMentionString) {
                        const roleMentions = roleMentionString.match(/<@&(\d+)>/g);
                        if (roleMentions) {
                            mentionedRoles = roleMentions.map(role => role.trim());
                        }
                    }

                    const selectMenu = new ActionRowBuilder().addComponents(
                        new StringSelectMenuBuilder()
                            .setCustomId('event_type_select')
                            .setPlaceholder('Select an event type')
                            .addOptions(
                                Object.entries(eventTypes).map(([name, channelId]) => ({
                                    label: name,
                                    value: channelId,
                                    description: `Channel: #${name}`,
                                }))
                            )
                    );
                    const replyMessage = await interaction.reply({
                        content: "📌 Please choose an event type to continue:",
                        components: [selectMenu],
                        fetchReply: true,       // <<--- this is critical
                        flags: 64               // use flags, not ephemeral:true
                    });

                    // 2) collector on *that* message:
                    const collector = replyMessage.createMessageComponentCollector({
                        componentType: ComponentType.StringSelect,
                        time: 60_000,
                        filter: i => i.user.id === interaction.user.id
                    });

                    collector.on('collect', async (selectInteraction) => {
                        if (selectInteraction.user.id !== interaction.user.id) {
                            return selectInteraction.reply({ content: "❌ This menu isn't for you.", flags: 64 });
                        }

                        const selectedChannelId = selectInteraction.values[0];

                        // Build the modal first
                        const modal = new ModalBuilder()
                            .setCustomId('eventModel')
                            .setTitle('Event Panel')
                            .addComponents(
                                new ActionRowBuilder().addComponents(
                                    new TextInputBuilder()
                                        .setCustomId('EventName')
                                        .setLabel("Event Name")
                                        .setRequired(true)
                                        .setStyle(TextInputStyle.Short)
                                ),
                                new ActionRowBuilder().addComponents(
                                    new TextInputBuilder()
                                        .setCustomId('description')
                                        .setLabel("Requirements")
                                        .setPlaceholder("Enter event requirements (separate by '|' or newline. E.g., 'Req 1 | Req 2')")
                                        .setRequired(true)
                                        .setStyle(TextInputStyle.Paragraph)
                                ),
                                new ActionRowBuilder().addComponents(
                                    new TextInputBuilder()
                                        .setCustomId('gamelink')
                                        .setLabel("Game Link")
                                        .setRequired(true)
                                        .setStyle(TextInputStyle.Short)
                                )
                            );

                        const guildId = interaction.guild.id;
                        const hostId = interaction.user.id;
                        const key = `${hostId}_${guildId}`;

                        const eventData = {
                            mentionedRoles,
                            guildId,
                            hostId,
                            AnnouncementChannelId: selectedChannelId // 🎯
                        };

                        try {
                            await ensureRedisConnected();
                            await client.setEx(key, 3600, JSON.stringify(eventData));

                            // 🛡️ Try/catch around showModal to handle expired interactions
                            await selectInteraction.showModal(modal);
                        } catch (err) {
                            console.error("❌ Failed to show modal:", err);
                            if (!selectInteraction.replied) {
                                await selectInteraction.reply({
                                    content: "❌ This interaction has expired. Please run `/event create` again.",
                                    flags: 64
                                });
                            }
                        }
                    });

                    collector.on('end', () => {
                        interaction.editReply({ components: [] }).catch(() => { });
                    });

                    break;
                }

                case "log":
                    {
                        const eventId = interaction.options.getNumber('id');
                        const attendees = interaction.options.getString('attendees');
                        const passed = interaction.options.getString('passed') || '';
                        const failed = interaction.options.getString('failed') || '';
                        const file = interaction.options.getAttachment('proof');

                        //proof is must be an image, max size 20mb
                        if (!file.contentType?.startsWith('image/')) {
                            return interaction.reply({
                                content: '❌ Only image files are allowed (e.g., JPG, PNG, GIF).',
                                ephemeral: true
                            });
                        }
                        const maxSize = 8 * 1024 * 1024; // 20MB in bytes
                        if (file.size > maxSize) {
                            return interaction.reply({
                                content: `❌ File is too large. Max allowed size is 20MB.`,
                                ephemeral: true
                            });
                        }

                        await mongodbconstuctor.neweventlog(interaction.guild.id, interaction.user.id, {
                            id: eventId,
                            attendees: attendees,
                            passed: passed,
                            failed: failed,
                            proof: file.url,
                        });

                        interaction.reply({
                            content: `✅ Event log created successfully for event ID ${eventId}.`,
                            flags: 64, // Ephemeral flag to make the message visible only to the user
                        });

                        const embed = new EmbedBuilder()
                            .setTitle('Event Log Created')
                            .setColor(0x5865F2)
                            .addFields(
                                { name: 'Event ID', value: eventId.toString(), inline: true },
                                { name: 'Host', value: `<@${interaction.user.id}>`, inline: true },
                                { name: 'Attendees', value: attendees || 'N/A', inline: false },
                                { name: 'Passed', value: passed || 'N/A', inline: true },
                                { name: 'Failed', value: failed || 'N/A', inline: true }
                            )
                            .setTimestamp()
                            .setFooter({ text: 'RoVPPS' });


                        interaction.client.emit('createLog', {
                            guildId: interaction.guild.id,
                            embed: embed.toJSON(),
                            type: "eventsLogsChannel"
                        });

                        break;
                    }
                case "view":
                    const viewEventId = interaction.options.getNumber('id');
                    const eventLog = await mongodbconstuctor.getEventLog(interaction.guild.id, viewEventId);

                    if (!eventLog) {
                        return interaction.reply({
                            content: `❌ No event found with ID ${viewEventId}.`,
                            ephemeral: true
                        });
                    }

                    const {
                        id,
                        host,
                        attendees,
                        passed,
                        failed,
                        proofFileId,
                        createdAt
                    } = eventLog;

                    // Fallback values
                    const safe = (val) => (val && val.trim() !== '' ? val : 'N/A');

                    // Build embed
                    const embed = new EmbedBuilder()
                        .setTitle(`📋 Event Log #${id}`)
                        .addFields(
                            { name: 'Host', value: `<@${host}>`, inline: true },
                            { name: 'Attendees', value: safe(attendees), inline: false },
                            { name: 'Passed', value: safe(passed), inline: true },
                            { name: 'Failed', value: safe(failed), inline: true },
                            { name: 'Created At', value: `<t:${Math.floor(new Date(createdAt).getTime() / 1000)}:F>`, inline: false }
                        )
                        .setColor(0x5865F2);

                    // Step: Fetch proof image from GridFS
                    const db = await mongodbconstuctor.connect();
                    const bucket = new GridFSBucket(db, { bucketName: 'eventproofs' });

                    const fileStream = bucket.openDownloadStream(proofFileId);
                    const chunks = [];
                    fileStream.on('data', (chunk) => chunks.push(chunk));
                    fileStream.on('error', (err) => {
                        console.error('Error downloading image from GridFS:', err);
                    });
                    fileStream.on('end', async () => {
                        const buffer = Buffer.concat(chunks);
                        const attachment = new AttachmentBuilder(buffer, { name: `proof_${id}.png` });

                        embed.setImage(`attachment://proof_${id}.png`);

                        await interaction.reply({
                            embeds: [embed],
                            files: [attachment],
                            ephemeral: false
                        });
                    });

                    break;
                default:
                    break;
            }
        } catch (error) {
            console.error('Error executing event command:', error);
            interaction.reply({
                content: `${error.message} [Support](https://rovpps.xyz.com/dashboard/support) [Dashboard](https://rovpps.xyz.com/dashboard)`,
                flags: 64,
            });
        }
    },
};
