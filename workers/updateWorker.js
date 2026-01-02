const { Worker } = require("worker_threads")
const noblox = require("noblox.js")
const nobloxhandler = require("../commands/utility/handler")
const database = require("../database/sqlite3dataconstructor")
const xpdb = require("../database/xpbindsconstructor")
const workerpool = require("workerpool")

const GROUP_THREAD_COUNT = 2
const RANK_THREAD_COUNT = 2
const DENY_THREAD_COUNT = 1

async function runUpdate({ user, guildId, isJoinEvent = false }) {
  try {
    const [userinfo, binds, denylist, custombind] = await Promise.all([
      nobloxhandler.getupdate(user),
      nobloxhandler.getBinds(guildId),
      nobloxhandler.getDenylist(guildId),
      nobloxhandler.getGuildCustomBinds(guildId),
    ])

    if (!userinfo || !userinfo.getuser || userinfo.getuser.roblox_id == 0) {
      throw new Error("User is not in our database.")
    }

    const robloxId = userinfo.getuser.roblox_id
    const userGroups = await noblox.getGroups(robloxId)

    // Denylist Subworker
    const denylistEntries =
      denylist && Array.isArray(denylist.roblox_user) && Array.isArray(denylist.roblox_group)
        ? [...denylist.roblox_user, ...denylist.roblox_group]
        : []

    if (denylistEntries.length > 0) {
      const chunkSize = Math.ceil(denylistEntries.length / DENY_THREAD_COUNT)
      const denylistChunks = Array.from({ length: DENY_THREAD_COUNT }, (_, i) =>
        denylistEntries.slice(i * chunkSize, (i + 1) * chunkSize),
      ).filter((c) => c.length)

      const denylistPromises = denylistChunks.map(
        (chunk) =>
          new Promise((resolve, reject) => {
            const worker = new Worker(__dirname + "/denylist_subworker.js", {
              workerData: { denylist: chunk, userGroups, robloxId },
            })
            worker.on("message", resolve)
            worker.on("error", reject)
            worker.on(
              "exit",
              (code) => code !== 0 && reject(new Error(`Denylist worker stopped with exit code ${code}`)),
            )
          }),
      )

      const denylistResults = await Promise.allSettled(denylistPromises)

      const denylistEntriesResult = denylistResults.reduce((acc, result) => {
        if (result.status === "fulfilled") {
          acc.push(...result.value.entries)
        }
        return acc
      }, [])

      if (denylistEntriesResult.length > 0) {
        const priority = { ban: 3, kick: 2, none: 1 }
        const best = denylistEntriesResult.reduce((max, e) => {
          return priority[e.action] > priority[max.action] ? e : max
        })
        return {
          success: true,
          action: best.action,
          reason: best.reason,
        }
      }
    }

    const custombindsArray = Object.entries(custombind || {})
      .map(([id, { String: Condition, BindData }]) => ({
        id,
        Condition,
        Roles: BindData.Roles || [],
        RolesToRemove: BindData.RolesToRemove || [],
        Priority: BindData.Priority || 1,
        Template: BindData.Template || "{roblox-username}",
        XpAction: BindData.XpAction || "none",
        XpAmount: BindData.XpAmount || 0,
        DenylistAction: BindData.DenylistAction || "none",
        DenylistReason: BindData.DenylistReason || "",
        EvaluationMode: BindData.EvaluationMode || "always",
      }))
      .filter((bind) => {
        // Filter by evaluation mode
        if (bind.EvaluationMode === "always") return true
        if (bind.EvaluationMode === "on_join" && isJoinEvent) return true
        if (bind.EvaluationMode === "on_update" && !isJoinEvent) return true
        return false
      })

    let custombindsMatches = []
    if (custombindsArray.length) {
      custombindsMatches = await new Promise((resolve, reject) => {
        const w = new Worker(__dirname + "/custombinds_subworker.js", {
          workerData: {
            robloxId,
            userGroups,
            binds: custombindsArray.map((b) => ({
              inputId: b.id,
              Condition: b.Condition,
            })),
          },
        })

        w.on("message", (msg) => {
          if (msg.error) return reject(new Error(msg.error))

          const passedIds = new Set(msg.results.filter((r) => r.result).map((r) => r.inputId))
          resolve(custombindsArray.filter((b) => passedIds.has(b.id)))
        })

        w.on("error", reject)
        w.on("exit", (code) => {
          if (code !== 0) reject(new Error(`CustomBinds worker exited with code ${code}`))
        })
      })
    }

    const custombindDenyActions = custombindsMatches
      .filter((b) => b.DenylistAction && b.DenylistAction !== "none")
      .sort((a, b) => {
        const priority = { ban: 3, kick: 2, none: 1 }
        return priority[b.DenylistAction] - priority[a.DenylistAction]
      })

    if (custombindDenyActions.length > 0) {
      const bestAction = custombindDenyActions[0]
      return {
        success: true,
        action: bestAction.DenylistAction,
        reason: bestAction.DenylistReason || "Matched custombind denylist condition",
      }
    }

    const xpActions = []
    for (const bind of custombindsMatches) {
      if (bind.XpAction && bind.XpAction !== "none" && bind.XpAmount > 0) {
        xpActions.push({
          action: bind.XpAction,
          amount: bind.XpAmount,
          priority: bind.Priority,
        })
      }
    }

    // Execute XP actions (highest priority first)
    xpActions.sort((a, b) => b.priority - a.priority)
    for (const xpAction of xpActions) {
      try {
        if (xpAction.action === "add") {
          await new Promise((res, rej) => {
            xpdb.addXP(guildId, robloxId, xpAction.amount, (err, result) => {
              if (err) rej(err)
              else res(result)
            })
          })
        } else if (xpAction.action === "remove") {
          await new Promise((res, rej) => {
            xpdb.subXP(guildId, robloxId, xpAction.amount, (err, result) => {
              if (err) rej(err)
              else res(result)
            })
          })
        } else if (xpAction.action === "set") {
          await new Promise((res, rej) => {
            xpdb.setXP(guildId, robloxId, xpAction.amount, (err, result) => {
              if (err) rej(err)
              else res(result)
            })
          })
        }
      } catch (xpErr) {
        console.error(`Failed to execute XP action for bind:`, xpErr)
      }
    }

    // Whitelist binds
    const whitelist = { rankBinds: [], groupBinds: [], custombinds: custombindsMatches }

    // Rank Binds Subworkers
    if (binds.rankbinds) {
      const entries = Object.entries(binds.rankbinds)
      if (entries.length) {
        const chunkSize = Math.ceil(entries.length / RANK_THREAD_COUNT)
        const chunks = Array.from({ length: RANK_THREAD_COUNT }, (_, i) =>
          entries.slice(i * chunkSize, (i + 1) * chunkSize),
        ).filter((c) => c.length)

        const promises = chunks.map(
          (chunk) =>
            new Promise((res, rej) => {
              const w = new Worker(__dirname + "/rankbinds_subworker.js", {
                workerData: { rankChunks: chunk, userGroups },
              })
              w.on("message", res)
              w.on("error", rej)
              w.on("exit", (code) => code !== 0 && rej(new Error(`Rank worker exit code ${code}`)))
            }),
        )

        const results = await Promise.allSettled(promises)
        results.forEach((r) => r.status === "fulfilled" && whitelist.rankBinds.push(...r.value))
      }
    }

    // Group Binds Subworkers
    const gEntries = Object.entries(binds.groupbinds || {})
    if (gEntries.length) {
      const chunkSize = Math.ceil(gEntries.length / GROUP_THREAD_COUNT)
      const chunks = Array.from({ length: GROUP_THREAD_COUNT }, (_, i) =>
        gEntries.slice(i * chunkSize, (i + 1) * chunkSize),
      ).filter((c) => c.length)

      const promises = chunks.map(
        (chunk) =>
          new Promise((res, rej) => {
            const w = new Worker(__dirname + "/subworker.js", {
              workerData: { chunk, userGroups },
            })
            w.on("message", res)
            w.on("error", rej)
            w.on("exit", (code) => code !== 0 && rej(new Error(`Group worker exit code ${code}`)))
          }),
      )

      const results = await Promise.allSettled(promises)
      results.forEach((r) => r.status === "fulfilled" && whitelist.groupBinds.push(...r.value))
    }

    // Compute highest priority bind for nickname
    const highestBind = [...whitelist.rankBinds, ...whitelist.groupBinds, ...whitelist.custombinds].reduce(
      (max, b) => (b.Priority > (max?.Priority || 0) ? b : max),
      null,
    )

    let updatedNickname = userinfo.getuser.roblox_username

    if (highestBind && highestBind.Template) {
      const tpl = highestBind.Template

      updatedNickname = tpl
        .replace(/{roblox-username}/g, userinfo.getuser.roblox_username)
        .replace(/{discord-name}/g, userinfo.getuser.discord_name)
        .replace(/{discord-id}/g, userinfo.getuser.discord_id)
        .replace(/{display-name}/g, userinfo.getuser.nickname || userinfo.getuser.roblox_username)
        .replace(/{roblox-id}/g, String(userinfo.getuser.roblox_id))
    }

    const matchedRoles = new Set([
      ...whitelist.rankBinds.flatMap((b) => b.Roles || []),
      ...whitelist.groupBinds.flatMap((b) => b.Roles || []),
      ...whitelist.custombinds.flatMap((b) => b.Roles || []),
    ])

    const custombindRolesToRemove = new Set(whitelist.custombinds.flatMap((b) => b.RolesToRemove || []))

    const allRoles = new Set([
      ...Object.values(binds.rankbinds || {}).flatMap((r) => Object.values(r).flatMap((b) => b.Roles || [])),
      ...Object.values(binds.groupbinds || {}).flatMap((b) => b.Roles || []),
      ...custombindsArray.flatMap((b) => b.Roles || []),
    ])

    // Roles to remove: unmatched bind roles + explicitly removed custombind roles
    const rolesToRemove = [...[...allRoles].filter((r) => !matchedRoles.has(r)), ...custombindRolesToRemove]

    // Guild config
    const config = await new Promise((res, rej) => {
      database.getGuildConfig(guildId, (err, result) => (err ? rej(err) : res(result)))
    })
    const verifiedRoles = Array.isArray(config.VerifiedRole) ? config.VerifiedRole : [config.VerifiedRole]
    const unverifiedRoles = Array.isArray(config.UnverifiedRole) ? config.UnverifiedRole : [config.UnverifiedRole]

    return {
      success: true,
      updatedNickname,
      matchedRoles: Array.from(matchedRoles),
      allBindRoles: Array.from(allRoles),
      verifiedRoles,
      unverifiedRoles,
      rolesToRemove: [...new Set(rolesToRemove)],
      xpActionsExecuted: xpActions.length,
    }
  } catch (err) {
    return { success: false, message: err.message }
  }
}

workerpool.worker({ runUpdate })