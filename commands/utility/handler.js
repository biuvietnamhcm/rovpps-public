const noblox = require("noblox.js")
const { EmbedBuilder, Collection } = require("discord.js")
const axios = require("axios")
const database = require("../../database/sqlite3dataconstructor")

const { RootNodesUnavailableError } = require("redis")

async function startApp() {
  try {
    console.log(`Logged in as: ${(await noblox.setCookie(process.env.ROBLOX_TOKEN)).name}`)
  } catch (error) {
    console.error("Failed to login to Noblox:", error)
  }
}

function isValidRobloxId(id) {
  return id && (typeof id === "number" || typeof id === "string") && Number(id) > 0
}

async function getupdate(user_id) {
  try {
    const { data } = await axios.post(
      "https://api.rovpps.xyz/getplayerinfo",
      { user_id },
      {
        headers: {
          Authorization: "REMOVED_API_KEY",
          "Content-Type": "application/json",
        },
      },
    )
    return data.success ? data : FontFaceSetLoadEvent
  } catch (error) {
    return error.message
  }
}

async function getusername(name) {
  try {
    return await noblox.getIdFromUsername(name)
  } catch (error) {
    return error.message
    console.log(error)
  }
}

async function groupcheck(guildId, clientId, rolelist = [], type = null) {
  // 1) magic super-user

  if (rolelist instanceof Collection) {
    rolelist = rolelist.map((role) => ({ id: role.id }))
  }
  // 2) fetch your DB config
  let config
  try {
    config = await new Promise((res, rej) =>
      database.getGuildConfig(guildId, (err, result) => (err ? rej(err) : res(result))),
    )
  } catch (err) {
    console.error("groupcheck: failed to load config", err)
    return false
  }

  const WL = config.Whitelist || {}

  // 3) per-user permissions map (userPermissions)
  const userPerm = WL.userPermissions?.[clientId]
  if (userPerm) {
    if (type) {
      if (userPerm[type] === true) return true
      // if explicitly false or undefined, fall through
    } else {
      return true // any permission at all, no specific type requested
    }
  }

  // 4) per-role permissions map (rolePermissions)
  if (WL.rolePermissions && Array.isArray(rolelist)) {
    for (const role of rolelist) {
      const rp = WL.rolePermissions?.[role.id] // assuming rolelist has { id: 'role_id' }
      if (rp) {
        if (type) {
          if (rp[type] === true) return true
        } else {
          return true // role is in the map, no specific type requested
        }
      }
    }
  }

  // 5) fallback to GroupRank (Roblox groups)
  let RovppsData
  try {
    RovppsData = await getupdate(clientId)
  } catch (err) {
    console.error("groupcheck: getupdate failed", err)
    return false
  }
  if (!RovppsData || !RovppsData.getuser) return false

  const userRobloxId = RovppsData.getuser?.roblox_id

  if (!isValidRobloxId(userRobloxId)) {
    console.log("Invalid or missing Roblox ID for user:", clientId)
    return false
  }

  let groups
  try {
    groups = await noblox.getGroups(userRobloxId)
  } catch (err) {
    console.log("groupcheck: getGroups failed", err)
    return false
  }

  // find any group you have in the config
  const myGroupIds = new Set(groups.map((g) => g.Id).filter((id) => WL.GroupRank?.[id]))
  if (myGroupIds.size === 0) {
    return false
  }

  for (const groupId of myGroupIds) {
    const rankMap = WL.GroupRank[groupId]
    const rank = await noblox.getRankInGroup(groupId, userRobloxId)
    const rankData = rankMap?.[rank]
    if (!rankData) continue

    if (type) {
      return rankData[type] === true
    } else {
      return true
    }
  }

  // no checks passed
  return false
}

async function checkowner(clientId, RobloxGroup) {
  try {
    const Data = await getupdate(clientId)
    const group = await noblox.getGroup(RobloxGroup)
    if (!group?.owner?.userId) throw new Error("Could not find group owner data.")
    return Data?.getuser.roblox_id === group.owner.userId || clientId === "870952739100823592"
  } catch (error) {
    console.error("Error in checkowner:", error.message)
    return `${error.message}`
  }
}

function openCloudHeaders(apiKey) {
  return {
    "x-api-key": apiKey,
    "Content-Type": "application/json",
  }
}
function getGroupIdFromGuild(guildId) {
  return new Promise((resolve, reject) => {
    database.getGuildConfig(guildId, (err, config) => {
      if (err) {
        console.error(`Error fetching group ID for guild ${guildId}:`, err)
        return reject(err)
      }
      if (!config || !config.PrimaryGroup) {
        console.warn(`No group ID found for guild ${guildId}`)
        return resolve(null)
      }
      resolve(config.PrimaryGroup)
    })
  })
}
async function fetchGroupJoinRequests(guildId, apiKey, maxPageSize = 100) {
  const groupId = await getGroupIdFromGuild(guildId)
  const joinRequests = []

  async function fetchPage(pageToken) {
    const response = await axios.get(`https://apis.roblox.com/cloud/v2/groups/${groupId}/join-requests`, {
      headers: openCloudHeaders(apiKey),
      params: { maxPageSize, pageToken },
    })

    joinRequests.push(...response.data.groupJoinRequests)

    if (response.data.nextPageToken) {
      return fetchPage(response.data.nextPageToken)
    }
    return joinRequests
  }

  return fetchPage()
}

async function exileUser(guildId, userId, apiKey, tries = 3) {
  const groupId = await getGroupIdFromGuild(guildId)
  const url = `https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships/${userId}:exile`
  const body = {}

  for (let i = 0; i < tries; i++) {
    try {
      return await axios.post(url, body, { headers: openCloudHeaders(apiKey) })
    } catch (err) {
      const status = err.response?.status

      if (status === 403) {
        throw new Error(`Your API key doesn't have permission to exile users from group ${groupId}`)
      }
      if (status === 404) {
        throw new Error(`User not found in group ${groupId}`)
      }
      if (status >= 500 && status < 600 && i < tries - 1) {
        const backoff = 200 * 2 ** i
        console.warn(`Exile failed (${status}). Retrying in ${backoff} ms…`)
        await delay(backoff)
        continue
      }
      throw err
    }
  }
}

async function acceptJoinRequest(guildid, joinRequestId, apiKey, tries = 3) {
  const groupId = await getGroupIdFromGuild(guildid)
  const url = `https://apis.roblox.com/cloud/v2/groups/${groupId}/join-requests/${joinRequestId}:accept`
  const body = {}

  for (let i = 0; i < tries; i++) {
    try {
      return await axios.post(url, body, { headers: openCloudHeaders(apiKey) })
    } catch (err) {
      const status = err.response?.status

      if (status === 403) {
        throw new Error(`Your API key doesn't have permission to accept join requests for group ${groupId}`)
      }
      if (status === 404) {
        throw new Error(`User not pending join request or already in group.`)
      }
      if (status >= 500 && status < 600 && i < tries - 1) {
        const backoff = 200 * 2 ** i
        console.warn(`Accept failed (${status}). Retrying in ${backoff} ms…`)
        await delay(backoff)
        continue
      }
      throw err
    }
  }
}

// --- 3. Decline a join request ---
async function declineJoinRequest(guildId, joinRequestId, apiKey, tries = 3) {
  const groupId = await getGroupIdFromGuild(guildId)
  const url = `https://apis.roblox.com/cloud/v2/groups/${groupId}/join-requests/${joinRequestId}:decline`
  const body = {}

  for (let i = 0; i < tries; i++) {
    try {
      return await axios.post(url, body, { headers: openCloudHeaders(apiKey) })
    } catch (err) {
      const status = err.response?.status

      if (status === 403) {
        throw new Error(`Your API key doesn't have permission to decline join requests for group ${groupId}`)
      }
      if (status === 404) {
        throw new Error(`User not pending join request or already in group.`)
      }
      if (status >= 500 && status < 600 && i < tries - 1) {
        const backoff = 200 * 2 ** i
        console.warn(`Decline failed (${status}). Retrying in ${backoff} ms…`)
        await delay(backoff)
        continue
      }
      throw err
    }
  }
}

async function fetchGroupRoles(groupId, apiKey) {
  const roles = []
  const maxPageSize = 100

  async function fetchPage(pageToken) {
    const response = await axios.get(`https://apis.roblox.com/cloud/v2/groups/${groupId}/roles`, {
      headers: openCloudHeaders(apiKey),
      params: { maxPageSize, pageToken },
    })

    roles.push(...response.data.groupRoles)

    // if there’s another page, recurse!
    if (response.data.nextPageToken) {
      return fetchPage(response.data.nextPageToken)
    }

    return roles
  }

  return fetchPage()
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
// --- Helper: Set user's role via Open Cloud ---
async function getMembershipId(groupId, userId, apiKey) {
  const res = await axios.get(`https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships`, {
    headers: openCloudHeaders(apiKey),
    params: {
      filter: `user == 'users/${userId}'`,
    },
  })

  const membership = res.data.groupMemberships?.[0]
  if (!membership) throw new Error("Membership not found")

  const pathParts = membership.path.split("/")
  return pathParts[pathParts.length - 1] // Extract membership ID
}
async function updateUserRole(groupId, userId, roleId, apiKey, tries = 3) {
  const membershipId = await getMembershipId(groupId, userId, apiKey)

  const url = `https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships/${membershipId}`
  const body = { role: `groups/${groupId}/roles/${roleId}` }

  for (let i = 0; i < tries; i++) {
    try {
      return await axios.patch(url, body, { headers: openCloudHeaders(apiKey) })
    } catch (err) {
      const status = err.response?.status

      if (status === 403) {
        throw new Error(`Your API key doesn't have valid permission for group ${groupId}`)
      }
      if (status === 400) {
        throw new Error(`Target role is higher than server api key`)
      }
      if (status >= 500 && status < 600 && i < tries - 1) {
        const delay = 200 * 2 ** i // 200ms → 400ms → 800ms
        console.warn(`Patch failed (${status}). Retrying in ${delay} ms…`)
        await new Promise((r) => setTimeout(r, delay))
        continue
      }

      throw err
    }
  }
}

async function getValidIconURL(guildId) {
  const baseURL = `https://rovpps.xyz/asset/${guildId}.png`
  const fallbackURL = `https://rovpps.xyz/asset/default.png`

  try {
    const res = await axios.get(baseURL, { validateStatus: false })
    return res.status === 200 ? baseURL : fallbackURL
  } catch (err) {
    return fallbackURL
  }
}
async function rankAction(action, guildId, targetUserId, executorId, reason, targetRoleId = null, bypass = false) {
  try {
    const iconURL = await getValidIconURL(guildId)
    const apiKey = await new Promise((resolve, reject) =>
      database.getOpenCloudKey(guildId, (err, key) => (err ? reject(err) : resolve(key))),
    )

    const config = await new Promise((resolve, reject) =>
      database.getGuildConfig(guildId, (err, cfg) => (err ? reject(err) : resolve(cfg))),
    )
    const groupId = config.PrimaryGroup
    const executor = await getupdate(executorId).getuser?.roblox_id
    // Get current rank of executor and target
    const executorRank = executorId
      ? await noblox.getRankInGroup(groupId, (await getupdate(executorId)).getuser.roblox_id)
      : null
    const targetRank = await noblox.getRankInGroup(groupId, targetUserId)

    // --- NEW GUARD #1: Prevent self‑rank changes (unless override ID) ---
    if (!bypass && executor == targetUserId && executorId !== "870952739100823592") {
      return new EmbedBuilder()
        .setTitle("Action Forbidden:")
        .setColor("#0099ff")
        .setAuthor({ name: "RoVPPS Management System", iconURL })
        .setFooter({ text: "RoVPPS System", iconURL })
        .setTimestamp(new Date())
        .setDescription(`**Reason:** You cannot change your own rank.`)
    }

    if (!bypass && executorRank !== null && executorRank <= targetRank && executorId !== "870952739100823592") {
      return new EmbedBuilder()
        .setTitle("Lack of Permissions:")
        .setColor("#0099ff")
        .setAuthor({ name: "RoVPPS Management System", iconURL })
        .setFooter({ text: "RoVPPS System", iconURL })
        .setTimestamp(new Date())
        .setDescription(`**Reason:** You cannot ${action} a player of equal or higher rank than yours.`)
    }

    const roles = await fetchGroupRoles(groupId, apiKey)
    roles.sort((a, b) => a.rank - b.rank)
    const currentIndex = roles.findIndex((role) => role.rank === targetRank)
    if (currentIndex < 0) throw new Error("User not in group")

    let newRoleId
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
        const targetRole = roles.find((role) => role.rank === targetRoleId)
        if (!targetRole) {
          throw new Error(`Role with rank ${targetRoleId} not found`)
        }
        if (targetRank == targetRoleId) {
          throw new Error(`Cannot set player to same rank`)
        }
        newRoleId = targetRole.id
        break

      default:
        throw new Error(`Unknown action "${action}"`)
    }

    // --- NEW GUARD #2: Prevent setting to a rank higher than executor's ---
    if (!bypass && action === "setrank" && executorRank !== null) {
      const newRoleRank = roles.find((r) => r.id === newRoleId).rank
      if (newRoleRank > executorRank && executorId !== "870952739100823592") {
        return new EmbedBuilder()
          .setTitle("Lack of Permissions:")
          .setColor("#0099ff")
          .setAuthor({ name: "RoVPPS Management System", iconURL })
          .setFooter({ text: "RoVPPS System", iconURL })
          .setTimestamp(new Date())
          .setDescription(`**Reason:** You cannot set a player to a rank higher than your own.`)
      }
    }

    await delay(500)
    await updateUserRole(groupId, targetUserId, newRoleId, apiKey)
    const xpdb = require("../../database/xpbindsconstructor")

    async function setXP(guildId, roblox_id, amount) {
      return new Promise((resolve, reject) => {
        xpdb.setXP(guildId, roblox_id, amount, (err, res) => {
          if (err) reject(err)
          else resolve(res)
        })
      })
    }
    async function getXp(guildId, roblox_id) {
      return new Promise((resolve, reject) => {
        xpdb.getXP(guildId, roblox_id, (err, res) => {
          if (err) reject(err)
          else resolve(res)
        })
      })
    }

    // Optional: sync XP if needed
    const targetARank = await noblox.getRankInGroup(groupId, targetUserId)
    const xpBinds = await getXPBinds(guildId)
    const match = xpBinds.find((b) => b.rankId === targetARank)
    if (match) {
      const currentXP = await getXp(guildId, targetUserId)
      if (currentXP !== match.xp) {
        await setXP(guildId, targetUserId, match.xp)
      }
    }

    return new EmbedBuilder()
      .setTitle(`Rank ${action}`)
      .addFields(
        { name: "Executor", value: executorId ? `<@${executorId}>` : "Unknown", inline: true },
        { name: "Player", value: await noblox.getUsernameFromId(targetUserId), inline: true },
        { name: "Previous Rank", value: roles[currentIndex].displayName, inline: false },
        { name: "New Rank", value: roles.find((r) => r.id === newRoleId).displayName, inline: true },
        { name: "Reason", value: reason || "N/A" },
      )
      .setAuthor({ name: "RoVPPS Management System", iconURL })
      .setFooter({ text: "RoVPPS System", iconURL })
      .setTimestamp(new Date())
  } catch (err) {
    const status = err.response?.status

    // === NEW: Custom 401 handling ===
    if (status === 401) {
      return new EmbedBuilder()
        .setTitle("API Key Authentication Failed (401)")
        .setColor("Red")
        .setDescription(
          "**Roblox returned:** `401 Unauthorized`\n\n" +
            "**Fix:** Please check your API Key. Roblox Open Cloud may auto-refresh API keys.\n" +
            "→ Re-copy the key from Creator Dashboard and update it in your server.\n" +
            "?> [Support](https://rovpps.xyz.com/dashboard/support)\n" +
            "?> Roblox API Key: https://create.roblox.com/dashboard/credentials",
        )
        .setFooter({ text: "RoVPPS System" })
        .setTimestamp()
    }

    // fallback error
    return new EmbedBuilder().setTitle("Unexpected Error").setColor("Red").setDescription(`\`\`\`${err.message}\`\`\``)
  }
}

const promote = (guildId, roblox_id, Executor, reason) => rankAction("promote", guildId, roblox_id, Executor, reason)
const demote = (guildId, roblox_id, Executor, reason) => rankAction("demote", guildId, roblox_id, Executor, reason)
const setrank = (guildId, roblox_id, rankid, Executor, reason, isBypass) =>
  rankAction("setrank", guildId, roblox_id, Executor, reason, rankid, isBypass)

async function addrankbinds(guildId, group_id, rank) {
  return new Promise((resolve, reject) => {
    database.updateGuildRankBind(guildId, group_id, rank, (err, updatedBinds) => {
      if (err) reject(err)
      else resolve(updatedBinds)
    })
  })
}
async function getRankBinds(guildId) {
  return new Promise((resolve, reject) => {
    database.getGuildRankBinds(guildId, (err, updatedBinds) => {
      if (err) reject(err)
      else resolve(updatedBinds)
    })
  })
}
async function removeRankBinds(guildId, group_id, rank_id) {
  return new Promise((resolve, reject) => {
    database.deleteGuildRankBind(guildId, group_id, rank_id, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}

async function addGroupBind(guildId, group_id, role) {
  return new Promise((resolve, reject) => {
    database.updateGuildGroupBinds(guildId, group_id, role, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function getGroupBind(guildId) {
  return new Promise((resolve, reject) => {
    database.getGroupBinds(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function removeGroupBind(guildId, group_id) {
  return new Promise((resolve, reject) => {
    database.deleteGuildGroupBind(guildId, group_id, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function getBinds(guildId) {
  return new Promise((resolve, reject) => {
    database.getBinds(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}

async function addXPBinds(guildId, rank_id, xp, isLocked) {
  return new Promise((resolve, reject) => {
    database.AddXPBinds(guildId, rank_id, xp, isLocked, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function getXPBinds(guildId) {
  return new Promise((resolve, reject) => {
    database.getXPBinds(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function removeXPsbinds(guildId, rank_id) {
  return new Promise((resolve, reject) => {
    database.DeleteXPBinds(guildId, rank_id, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}

async function getDenylist(guildId) {
  return new Promise((resolve, reject) => {
    database.getDenylist(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function addDenylist(guildId, type, id, action, reason) {
  return new Promise((resolve, reject) => {
    database.addDenylist(guildId, type, id, action, reason, (err, result) => {
      if (err) {
        console.error("Error adding denylist:", err)
        reject(err) // Reject promise on error
      } else {
        resolve(result) // Resolve promise with result
      }
    })
  })
}
async function removeDenylist(guildId, id) {
  return new Promise((resolve, reject) => {
    database.removeDenylist(guildId, id, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function getGuildCustomBinds(guildId) {
  return new Promise((resolve, reject) => {
    database.getGuildCustomBinds(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function addGuildCustomBinds(guildId, bindName, bindValue) {
  return new Promise((resolve, reject) => {
    database.addGuildCustomBind(guildId, bindName, bindValue, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function removeGuildCustomBinds(guildId, index) {
  return new Promise((resolve, reject) => {
    database.deleteGuildCustomBind(guildId, index, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function getEventType(guildId) {
  return new Promise((resolve, reject) => {
    database.getEventType(guildId, (err, result) => {
      if (err) reject(err)
      else resolve(result)
    })
  })
}
async function addEventType(guildId, eventName, channelId) {
  return new Promise((resolve, reject) => {
    database.addEventType(guildId, eventName, channelId, (err, result) => {
      if (err) {
        console.error("Error adding event type:", err)
        reject(err)
      } else {
        resolve(result)
      }
    })
  })
}
async function removeEventType(guildId, eventName) {
  return new Promise((resolve, reject) => {
    database.deleteEventType(guildId, eventName, (err, result) => {
      if (err) {
        console.error("Error removing event type:", err)
        reject(err)
      } else {
        resolve(result)
      }
    })
  })
}
startApp()

module.exports = {
  getGuildCustomBinds,
  addGuildCustomBinds,
  removeGuildCustomBinds,
  addDenylist,
  getDenylist,
  removeDenylist,
  getBinds,
  promote,
  demote,
  setrank,
  checkowner,
  groupcheck,
  getusername,
  getupdate,
  addrankbinds,
  getRankBinds,
  removeRankBinds,
  getGroupBind,
  removeGroupBind,
  addGroupBind,
  getXPBinds,
  removeXPsbinds,
  addXPBinds,
  fetchGroupJoinRequests,
  acceptJoinRequest,
  declineJoinRequest,
  addEventType,
  removeEventType,
  getEventType,
}