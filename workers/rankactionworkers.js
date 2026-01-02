const { parentPort, workerData } = require("worker_threads")
const noblox = require("noblox.js")
const { getXP, setXP } = require("../database/xpbindsconstructor")
const { request } = require("http")
const axios = require("axios")
const handler = require("../commands/utility/handler")
async function processRankAction({ action, groupId, targetUserId, executorId, targetRoleId, reason }) {
  try {
    if (!targetUserId || (typeof targetUserId !== "number" && typeof targetUserId !== "string")) {
      throw new Error("Invalid target user ID provided.")
    }

    if (Number(targetUserId) <= 0) {
      throw new Error("Target user ID must be a positive number.")
    }

    // Fetch roles (this is an expensive operation)
    const roles = await handler.fetchGroupRoles(groupId, workerData.apiKey)

    let targetRank
    try {
      targetRank = await noblox.getRankInGroup(groupId, targetUserId)
    } catch (err) {
      console.error("[v0] Failed to get rank for user:", targetUserId, err.message)
      throw new Error(`User may not be in group or Roblox API error: ${err.message}`)
    }

    const currentIndex = roles.findIndex((role) => role.rank === targetRank)
    let newRoleId

    if (currentIndex < 0) throw new Error("User not in group")

    switch (action) {
      case "promote":
        if (currentIndex + 1 >= roles.length) throw new Error("Already at highest rank")
        newRoleId = roles[currentIndex + 1].id
        break
      case "demote":
        if (currentIndex - 1 < 0) throw new Error("Already at lowest rank")
        newRoleId = roles[currentIndex - 1].id
        break
      case "setrank":
        if (!targetRoleId) throw new Error("targetRoleId is required for setrank")
        newRoleId = targetRoleId
        break
      default:
        throw new Error(`Unknown action "${action}"`)
    }

    await handler.updateUserRole(groupId, targetUserId, newRoleId, workerData.apiKey)

    // Optionally sync XP
    const xpBinds = await handler.getXPBinds(workerData.guildId)
    const match = xpBinds.find((b) => b.rankId === newRoleId)
    if (match) {
      const currentXP = (await getXP(workerData.guildId, targetUserId)).xp
      if (currentXP !== match.xp) {
        await setXP(workerData.guildId, targetUserId, match.xp)
      }
    }

    // Send result back to the main thread
    parentPort.postMessage({ status: "success", newRoleId, roles, reason })
  } catch (error) {
    console.error("[v0] processRankAction error:", error.message, "| Action:", action, "| User:", targetUserId)
    parentPort.postMessage({ status: "error", message: error.message })
  }
}

processRankAction(workerData) // Start processing based on received data
