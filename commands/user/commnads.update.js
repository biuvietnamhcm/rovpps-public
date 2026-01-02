const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const workerpool = require('workerpool');

// Create a shared pool of workers (optional: configure maxWorkers)
const pool = workerpool.pool(__dirname + '../../../workers/updateWorker.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('update')
    .setDescription('Update with VPPS')
    .addUserOption(option =>
      option.setName('user').setDescription('The user to be updated')
    ),

  async execute(interaction) {
    await interaction.deferReply();

    const targetUserId = interaction.options.getUser('user')?.id || interaction.user.id;
    //emit event to log the update attempt

    try {
      // Execute worker
      const result = await pool.exec('runUpdate', [{ user: targetUserId, guildId: interaction.guild.id }]);

      if (!result.success) {
        return interaction.editReply(result.message);
      }

      // Pre-fetch Discord member and user objects
      const member = await interaction.guild.members.fetch(targetUserId);
      const discordUser = await interaction.client.users.fetch(targetUserId);
      const reason = result.reason || 'No reason provided';

      // Handle denylist actions first
      if (result.action) {
        if (result.action === 'ban') {
          await member.ban({ reason }).catch(() => null);
          // Send DM
          discordUser.send(`🚫 You have been banned from **${interaction.guild.name}**. Reason: ${reason}`).catch(() => null);
          return interaction.editReply(`🚫 <@${targetUserId}> has been banned. Reason: ${reason}`);
        }

        if (result.action === 'kick') {
          await member.kick(reason).catch(() => null);
          // Send DM
          discordUser.send(`You have been kicked from **${interaction.guild.name}**. Reason: ${reason}`).catch(() => null);
          return interaction.editReply(`<@${targetUserId}> has been kicked. Reason: ${reason}`);
        }

        if (result.action === 'none') {
          // Send DM
          discordUser.send(`⚠️ You are on the denylist for **${interaction.guild.name}** and cannot be updated at this time.`).catch(() => null);
          return interaction.editReply(`⚠️ <@${targetUserId}> is on the denylist and cannot be updated.`);
        }
      }

      // Proceed with whitelist updates
      const rolesToAdd = result.matchedRoles.filter(role => !member.roles.cache.has(role));
      const rolesToRemove = result.rolesToRemove.filter(role => member.roles.cache.has(role));
      const addedRoles = [];
      const removedRoles = [];

      // Verified roles
      if (Array.isArray(result.verifiedRoles)) {
        result.verifiedRoles.forEach(role => {
          if (!member.roles.cache.has(role)) rolesToAdd.push(role);
        });
      } else if (result.verifiedRoles && !member.roles.cache.has(result.verifiedRoles)) {
        rolesToAdd.push(result.verifiedRoles);
      }

      // Unverified roles removal
      if (Array.isArray(result.unverifiedRoles)) {
        for (const role of result.unverifiedRoles) {
          if (member.roles.cache.has(role)) {
            await member.roles.remove(role);
            removedRoles.push(`<@&${role}>`);
          }
        }
      } else if (result.unverifiedRoles && member.roles.cache.has(result.unverifiedRoles)) {
        await member.roles.remove(result.unverifiedRoles);
        removedRoles.push(`<@&${result.unverifiedRoles}>`);
      }

      // Apply nickname
      await member.setNickname(result.updatedNickname).catch(() => null);

      // Apply role additions/removals
      if (rolesToAdd.length) {
        await member.roles.add(rolesToAdd);
      }
      if (rolesToRemove.length) {
        await member.roles.remove(rolesToRemove);
      }

      rolesToAdd.forEach(role => addedRoles.push(`<@&${role}>`));
      rolesToRemove.forEach(role => removedRoles.push(`<@&${role}>`));

      // Build summary embed
      const embed = new EmbedBuilder()
        .setTitle('Update')
        .setColor(0x5865F2)
        .addFields(
          { name: 'Nickname', value: result.updatedNickname, inline: false },
          { name: 'Added Roles', value: addedRoles.length ? `• ${addedRoles.join('\n• ')}` : 'None', inline: false },
          { name: 'Removed Roles', value: removedRoles.length ? `• ${removedRoles.join('\n• ')}` : 'None', inline: false }
        )
        .setTimestamp()
        .setFooter({ text: 'RoVPPS' });


      interaction.client.emit('createLog', {
        guildId: interaction.guild.id,
        embed: embed.toJSON(),
        type: 'logsChannel'
      });
      return interaction.editReply({ embeds: [embed] });

    } catch (err) {
      console.error('WorkerPool Error:', err);
      const errorMsg = "There is something wrong with your account/guild settings, please make support ticket via [Support](https://rovpps.xyz/dashboard/support).";
      return interaction.editReply(errorMsg);
    }
  }
};
