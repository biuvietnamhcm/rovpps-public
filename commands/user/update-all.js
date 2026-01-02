// commands/updateAll.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const workerpool = require('workerpool');
const redis = require('redis');

const redisClient = redis.createClient({
  socket: { host: '127.0.0.1', port: 6379 },
});
redisClient.connect();

const COOLDOWN_TIME = 60 * 60 * 1000;   // 1 h
const ALLOWED_USER_ID = '870952739100823592';
const BATCH_SIZE = 15;
const DELAY_BETWEEN_BATCHES = 30 * 1000;        // 30 s between batches


const pool = workerpool.pool(__dirname + '/../../workers/updateWorker.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('update-all')
    .setDescription('Update every member in the server with VPPS')
    .addBooleanOption(opt =>
      opt.setName('remove-on-fail')
        .setDescription('Remove all roles from users if the update fails')
        .setRequired(false)
    ),

  async execute(interaction) {
    const guild = interaction.guild;
    const guildId = guild.id;
    const invokerId = interaction.user.id;
    const removeOnFail = interaction.options.getBoolean('remove-on-fail') ?? false;
    async function logUserAction(userId, actionText, reason, guild, interaction) {
      const embed = new EmbedBuilder()
        .setTitle('⚠️ User Action')
        .setColor(0x5865F2)
        .setDescription(`<@${userId}> has been **${actionText}** from **${guild.name}**\nReason: ${reason}`)
        .setTimestamp()
        .setFooter({ text: 'RoVPPS' });

      interaction.client.emit('createLog', {
        guildId: guild.id,
        embed: embed.toJSON(),
        type: 'logsChannel'
      });
    }

    if (guild.ownerId !== invokerId && invokerId !== ALLOWED_USER_ID) {
      return interaction.reply({ content: '⚠️ You don’t have permission!', ephemeral: true });
    }

    await interaction.deferReply();

    const lastRun = Number(await redisClient.get(`update-all:${guildId}`) || 0);
    if (Date.now() - lastRun < COOLDOWN_TIME) {
      const mins = Math.ceil((COOLDOWN_TIME - (Date.now() - lastRun)) / 60_000);
      return interaction.editReply(`⚠️ Please wait **${mins} minute(s)** before running this again.`);
    }
    await redisClient.set(`update-all:${guildId}`, Date.now());
    const embed = new EmbedBuilder()
      .setTitle('Update')
      .setColor(0x5865F2)
      .setDescription(`🔄 **Update-All** started by <@${invokerId}> in **${guild.name}**`)
      .setTimestamp()
      .setFooter({ text: 'RoVPPS' });


    interaction.client.emit('createLog', {
      guildId: interaction.guild.id,
      embed: embed.toJSON(),
      type: 'logsChannel'
    });
    try {
      const members = await guild.members.fetch();
      const allIds = Array.from(members.keys());
      const total = allIds.length;

      let success = 0;
      let rolesAdded = 0;
      let rolesRemoved = 0;
      let denyCount = 0;      

      await interaction.editReply(
        `🔄 Starting update for **${total}** with remove roles on fail ${removeOnFail} user(s)…\n` +
        'The final summary will be dms to your chat once everything is done.'
      );

      /* Helper wrappers that silently swallow Discord REST errors so one bad
         request never stops the batch */
      const safeAddRoles = (m, r) => m.roles.add(r).catch(() => null);
      const safeRemoveRoles = (m, r) => m.roles.remove(r).catch(() => null);


      for (let i = 0; i < allIds.length; i += BATCH_SIZE) {
        const batch = allIds.slice(i, i + BATCH_SIZE);

        const results = await Promise.all(
          batch.map(uid =>
            pool
              .exec('runUpdate', [{ user: uid, guildId }])
              .catch(err => ({ error: true, message: err.message }))
          )
        );

        for (let b = 0; b < batch.length; b++) {
          const userId = batch[b];
          const res = results[b];
          const member = await guild.members.fetch(userId).catch(() => null);
          if (!member) continue;                     


          if (res.action) {
            denyCount++;                             
            const userObj = member.user;
            const reason = res.reason || 'No reason provided';

            switch (res.action) {
              case 'ban':
                await member.ban({ reason }).catch(() => null);
                userObj?.send(`🚫 You have been **banned** from **${guild.name}**.\nReason: ${reason}`).catch(() => null);
                logUserAction(userId, 'banned', reason, guild, interaction);
                break;

              case 'kick':
                await member.kick(reason).catch(() => null);
                userObj?.send(`You have been **kicked** from **${guild.name}**.\nReason: ${reason}`).catch(() => null);
                logUserAction(userId, 'kicked', reason, guild, interaction);
                break;

              case 'none':
              default:
                userObj?.send(`⚠️ You are on the deny-list for **${guild.name}** and cannot be updated right now.`).catch(() => null);
                logUserAction(userId, 'denied', reason, guild, interaction);
                break;
            }
            continue;
          }


          // Abort early on worker error / explicit failure
          if (res.error || !res.success) {
            if (removeOnFail) {
              const toClear = member.roles.cache
                .filter(r => r.name !== '@everyone')
                .keys();
              await safeRemoveRoles(member, Array.from(toClear));
            }
            continue;
          }


          const toAdd = (res.matchedRoles || []).filter(r => !member.roles.cache.has(r));
          const toRem = (res.rolesToRemove || []).filter(r => member.roles.cache.has(r));

          if (res.verifiedRole && !member.roles.cache.has(res.verifiedRole))
            toAdd.push(res.verifiedRole);
          if (res.unverifiedRole && member.roles.cache.has(res.unverifiedRole))
            toRem.push(res.unverifiedRole);

          if (toAdd.length) {
            await safeAddRoles(member, toAdd);
            rolesAdded += toAdd.length;
          }
          if (toRem.length) {
            await safeRemoveRoles(member, toRem);
            rolesRemoved += toRem.length;
          }


          if (res.updatedNickname)
            await member.setNickname(res.updatedNickname).catch(() => null);
          const embed = new EmbedBuilder()
            .setTitle('Update-All')
            .setColor(0x5865F2)
            .setDescription(`✅ <@${userId}> has been updated by update-all successfully!`)
            .setTimestamp()
            .setFooter({ text: 'RoVPPS' });


          interaction.client.emit('createLog', {
            guildId: interaction.guild.id,
            embed: embed.toJSON(),
            type: 'logsChannel'
          });
          success++;
        }

        if (i + BATCH_SIZE < allIds.length)
          await new Promise(r => setTimeout(r, DELAY_BETWEEN_BATCHES));
      }


      const summary = [
        '✅ **Update-All completed**',
        `• Successful updates: ${success}/${total}`,
        `• Roles added: ${rolesAdded}`,
        `• Roles removed: ${rolesRemoved}`,
        `• Deny-list users: ${denyCount}`
      ].join('\n');

      try {
        await interaction.user.send(summary);
      } catch {
        console.warn(`Could not DM summary to ${interaction.user.tag}`);
      }

    } catch (err) {
      console.error('Error in /update-all:', err);
      await interaction.editReply('⚠️ Something went wrong while updating members.');
    }
  }
};