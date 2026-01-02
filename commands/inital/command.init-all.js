const { SlashCommandBuilder } = require("discord.js")
const database = require("../../database/sqlite3dataconstructor")

const ALLOWED_USER_ID = "870952739100823592"

module.exports = {
  data: new SlashCommandBuilder()
    .setName("init-all")
    .setDescription("Check & initialize DB rows for all servers (owner only)"),

  async execute(interaction) {
    if (interaction.user.id !== ALLOWED_USER_ID) {
      return interaction.reply({
        content: "❌ You do not have permission to use this command.",
        ephemeral: true,
      })
    }

    await interaction.reply({
      content: "🔄 Checking database rows for all servers...",
      ephemeral: true,
    })

    const client = interaction.client
    const guilds = client.guilds.cache

    let hasNewlyCreatedRow = false
    let failed = 0

    const checkGuild = (guild) => {
      return new Promise((resolve) => {
        database.checkdb(guild.id, (err, config, wasCreated) => {
          if (err) {
            failed++
            resolve()
            return
          }

          // 🔥 ONLY thing we care about
          if (wasCreated === true) {
            hasNewlyCreatedRow = true
          }

          resolve()
        })
      })
    }

    await Promise.all(guilds.map(checkGuild))

    // Build result
    let resultMessage = `**📊 Init-All Result**\n\n`
    resultMessage += `**Total Servers:** ${guilds.size}\n`

    if (hasNewlyCreatedRow) {
      resultMessage +=
        "⚠️ **At least one server had NO database row and has now been initialized.**\n"
    } else {
      resultMessage +=
        "✅ **All servers already had database rows. No initialization was needed.**\n"
    }

    if (failed > 0) {
      resultMessage += `\n❌ **Failed servers:** ${failed}`
    }

    // DM result
    try {
      const user = await client.users.fetch(ALLOWED_USER_ID)
      await user.send(resultMessage)
    } catch (err) {
      console.error("Failed to send DM:", err)
      await interaction.followUp({
        content: resultMessage,
        ephemeral: true,
      })
    }
  },
}
