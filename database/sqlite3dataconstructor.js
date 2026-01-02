const mysql = require("mysql2")

// Create a connection pool
const pool = mysql.createPool({
  connectionLimit: 10,
  host: process.env.MYSQL_HOST,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
})

class Database {
  constructor() {
    this.pool = pool

    this.pool.getConnection((err, connection) => {
      if (err) {
        console.error("Error connecting to MySQL:", err.message)
      } else {
        console.log("Connected to MySQL database via pool.")
        connection.release()
        this._createTable()
      }
    })
  }

  _createTable() {
    const query = `
        CREATE TABLE IF NOT EXISTS guilds (
          guildid TEXT NOT NULL PRIMARY KEY,
          config JSON,
          rankbinds JSON NOT NULL DEFAULT ('{}'),
          groupbinds JSON NOT NULL DEFAULT ('{}'),
          xpbinds JSON NOT NULL DEFAULT ('[]'),
          open_cloud_key TEXT DEFAULT NULL,
          customname TEXT DEFAULT NULL,
          denylist JSON NOT NULL DEFAULT ('{"roblox_user": [], "roblox_group": []}'),
          eventtype JSON NOT NULL DEFAULT ('{}'),
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          custombinds JSON
        );
        `
    this.pool.query(query, (err, results) => {
      if (err) {
        console.error("Error creating table:", err.message)
      } else {
        console.log('Table "guilds" is ready.')
      }
    })
  }

  //event type
  getEventType(guildid, callback) {
    const query = `SELECT eventtype FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving event type:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        let eventType
        try {
          eventType = results[0].eventtype || "{}"
        } catch (e) {
          eventType = {}
        }
        callback(null, eventType)
      } else {
        callback(null, {})
      }
    })
  }
  addEventType(guildid, eventname, channelid, callback) {
    this.getEventType(guildid, (err, eventType) => {
      if (err) return callback(err)

      eventType[eventname] = channelid

      const query = `UPDATE guilds SET eventtype = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(eventType), guildid], (err, results) => {
        if (err) {
          console.error("Error adding or overriding event type:", err.message)
          return callback(err)
        }
        callback(null, { message: `Event type '${eventname}' added/updated successfully.` })
      })
    })
  }
  deleteEventType(guildid, eventname, callback) {
    this.getEventType(guildid, (err, eventType) => {
      if (err) return callback(err)
      if (!eventType[eventname]) {
        return callback(new Error(`Event type '${eventname}' not found.`))
      }
      delete eventType[eventname]
      const query = `UPDATE guilds SET eventtype = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(eventType), guildid], (err, results) => {
        if (err) {
          console.error("Error deleting event type:", err.message)
          return callback(err)
        }
        callback(null, { message: `Event type '${eventname}' deleted successfully.` })
      })
    })
  }
  /**Customs binds */

  // 1) Fetch the array of custom binds for a guild (returns an Array of strings)
  getGuildCustomBinds(guildId, callback) {
    const q = `SELECT custombinds FROM guilds WHERE guildid = ?`
    this.pool.query(q, [guildId], (err, results) => {
      if (err) {
        console.error("Error retrieving CustomBinds:", err.message)
        return callback(err, null)
      }
      if (results.length === 0) {
        // no row → treat as empty object
        return callback(null, {})
      }

      let binds = results[0].custombinds
      // Only parse if we got a string back; if it's already an object, use it directly
      if (typeof binds === "string") {
        try {
          binds = JSON.parse(binds)
        } catch (e) {
          console.error("Failed to JSON.parse custombinds:", e)
          binds = {}
        }
      } else if (binds === null) {
        // null → no binds yet
        binds = {}
      }

      // Ensure we always hand back an object
      if (typeof binds !== "object" || Array.isArray(binds)) {
        binds = {}
      }

      callback(null, binds)
    })
  }

  // 2) Add a new bind (string) to the end of the array
  addGuildCustomBind(guildId, customString, bindData, callback) {
    this.getGuildCustomBinds(guildId, (err, bindsObj) => {
      if (err) return callback(err)

      // 1) Overwrite if String already exists
      for (const [key, entry] of Object.entries(bindsObj)) {
        if (entry.String === customString) {
          entry.BindData = bindData
          const json = JSON.stringify(bindsObj)
          return this.pool.query(
            `UPDATE guilds
             SET custombinds = CAST(? AS JSON)
           WHERE guildid = ?`,
            [json, guildId],
            (err) => (err ? callback(err) : callback(null, bindsObj)),
          )
        }
      }

      // 2) Otherwise append a new numeric key
      const keys = Object.keys(bindsObj)
        .map((k) => Number.parseInt(k, 10))
        .filter((n) => !isNaN(n))
      const next = keys.length ? Math.max(...keys) + 1 : 1

      bindsObj[next] = { String: customString, BindData: bindData }
      const json = JSON.stringify(bindsObj)

      this.pool.query(
        `UPDATE guilds
         SET custombinds = CAST(? AS JSON)
       WHERE guildid = ?`,
        [json, guildId],
        (err) => (err ? callback(err) : callback(null, bindsObj)),
      )
    })
  }
  // 3) Remove a bind by its 1‑based position
  deleteGuildCustomBind(guildId, oneBasedIndex, callback) {
    this.getGuildCustomBinds(guildId, (err, bindsObj) => {
      if (err) return callback(err)

      // 1) Turn object into an array of [key, entry]
      const entries = Object.entries(bindsObj)
      const idx = oneBasedIndex - 1

      // 2) Bounds check
      if (idx < 0 || idx >= entries.length) {
        return callback(new Error(`Index ${oneBasedIndex} out of range.`))
      }

      // 3) Remove the entry at that position
      const [removeKey, removedEntry] = entries[idx]
      delete bindsObj[removeKey]

      // 4) Persist updated object
      const json = JSON.stringify(bindsObj)
      const q = `UPDATE guilds 
                    SET custombinds = CAST(? AS JSON)
                  WHERE guildid = ?`

      this.pool.query(q, [json, guildId], (err) => {
        if (err) {
          console.error("Error deleting CustomBind:", err.message)
          return callback(err)
        }
        // 5) Return the removed entry and the new object
        callback(null, {
          removed: removedEntry,
          remaining: bindsObj,
        })
      })
    })
  }

  getDenylist(guildid, callback) {
    const sql = `SELECT denylist FROM guilds WHERE guildid = ?`
    this.pool.query(sql, [guildid], (err, results) => {
      if (err) return callback(err)
      let list
      try {
        list = results.length ? results[0].denylist : { roblox_user: [], roblox_group: [] }
      } catch {
        list = { roblox_user: [], roblox_group: [] }
      }
      callback(null, list)
    })
  }

  /**
   * Add a new entry to roblox_user or roblox_group.
   * type must be 'roblox_user' or 'roblox_group'.
   * value is the custom ID/string you want to store.
   */
  addDenylist(guildid, type, value, action = null, reason = null, callback) {
    if (!["roblox_user", "roblox_group"].includes(type)) {
      return callback(new Error(`Invalid type '${type}'`), null) // Return error as first argument
    }

    // Ensure the value is treated as a string
    const valueStr = value.toString()

    this.getDenylist(guildid, (err, list) => {
      if (err) return callback(err, null) // Return error via callback if there was an issue fetching denylist

      // Check if the entry already exists in the denylist
      const existingEntry = list[type].find((entry) => entry.value === valueStr)

      if (existingEntry) {
        // If the entry exists, update it
        existingEntry.action = action ?? existingEntry.action
        existingEntry.reason = reason ?? existingEntry.reason

        const upd = `UPDATE guilds SET denylist = ? WHERE guildid = ?`
        this.pool.query(upd, [JSON.stringify(list), guildid], (err) => {
          if (err) return callback(err, null) // Return error if update fails
          callback(null, existingEntry) // Return null error and existingEntry
        })
      } else {
        // If the entry does not exist, create a new one
        const all = list.roblox_user.concat(list.roblox_group)
        const maxId = all.reduce((max, e) => Math.max(max, e.id || 0), 0)
        const nextId = maxId + 1

        const entry = {
          id: nextId,
          value: valueStr, // Store value as a string
          ...(action && { action }),
          ...(reason && { reason }),
          type,
        }

        list[type].push(entry)

        const upd = `UPDATE guilds SET denylist = ? WHERE guildid = ?`
        this.pool.query(upd, [JSON.stringify(list), guildid], (err) => {
          if (err) return callback(err, null) // Return error if update fails
          callback(null, entry) // Return null error and new entry
        })
      }
    })
  }

  /**
   * Remove an entry by its numeric id, from whichever array it lives in.
   */
  removeDenylist(guildid, id, callback) {
    const numericId = Number(id) // ensure it's a number

    this.getDenylist(guildid, (err, list) => {
      if (err) return callback(err)

      const beforeUser = list.roblox_user.length
      const beforeGroup = list.roblox_group.length

      list.roblox_user = list.roblox_user.filter((e) => e.id !== numericId)
      list.roblox_group = list.roblox_group.filter((e) => e.id !== numericId)

      if (list.roblox_user.length === beforeUser && list.roblox_group.length === beforeGroup) {
        return callback(new Error(`ID ${id} not found in denylist.`))
      }

      const upd = `UPDATE guilds SET denylist = ? WHERE guildid = ?`
      this.pool.query(upd, [JSON.stringify(list), guildid], (err) => {
        if (err) return callback(err)
        callback(null, { message: `Removed denylist ID ${id}` })
      })
    })
  }

  getOpenCloudKey(guildid, callback) {
    const query = `SELECT open_cloud_key from guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving Cloud Key:", err.message)
        return callback(err, null)
      }

      if (results.length > 0 && results[0].open_cloud_key !== null) {
        // Return the whole key if it's not null
        return callback(null, results[0].open_cloud_key)
      } else {
        // Handle case when the key is null
        return callback(null, null)
      }
    })
  }

  getXPBinds(guildid, callback) {
    const query = `SELECT xpbinds FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving XP binds:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        let xpbinds
        try {
          xpbinds = JSON.parse(results[0].xpbinds || "[]")
        } catch (e) {
          xpbinds = []
        }
        callback(null, xpbinds)
      } else {
        callback(null, [])
      }
    })
  }

  // Function to add or update XP binds for a guild
  AddXPBinds(guildid, rankId, xp, isLock, callback) {
    this.getXPBinds(guildid, (err, xpbinds) => {
      if (err) return callback(err)

      // Check if the rankId already exists; update it, otherwise add new entry
      const existingBind = xpbinds.find((bind) => bind.rankId === rankId)
      if (existingBind) {
        existingBind.xp = xp
        existingBind.isLock = isLock
      } else {
        xpbinds.push({ rankId, xp, isLock })
      }
      const query = `UPDATE guilds SET xpbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(xpbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error updating XP binds:", err.message)
          return callback(err)
        }
        callback(null, { message: `XP binds updated successfully for rankId ${rankId}.` })
      })
    })
  }

  // Function to delete XP binds for a specific rankId in a guild
  DeleteXPBinds(guildid, rankId, callback) {
    this.getXPBinds(guildid, (err, xpbinds) => {
      if (err) return callback(err)

      // Find the index of the rankId to delete
      const index = xpbinds.findIndex((bind) => bind.rankId === rankId)
      if (index === -1) {
        return callback(new Error(`RankId ${rankId} not found in XP binds.`))
      }
      xpbinds.splice(index, 1)
      const query = `UPDATE guilds SET xpbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(xpbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error deleting XP bind:", err.message)
          return callback(err)
        }
        callback(null, { message: `Deleted XP bind for rankId ${rankId}.` })
      })
    })
  }

  // Function to view all XP binds for a guild
  ViewXPBinds(guildid, callback) {
    this.getXPBinds(guildid, (err, xpbinds) => {
      if (err) return callback(err)
      callback(null, xpbinds)
    })
  }

  getBinds(guildid, callback) {
    const query = `SELECT rankbinds, groupbinds FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving binds:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        const row = results[0]
        let rankbinds, groupbinds
        try {
          rankbinds = JSON.parse(row.rankbinds || "{}")
        } catch (e) {
          rankbinds = {}
        }
        try {
          groupbinds = JSON.parse(row.groupbinds || "{}")
        } catch (e) {
          groupbinds = {}
        }
        callback(null, { rankbinds, groupbinds })
      } else {
        callback(null, { rankbinds: {}, groupbinds: {} })
      }
    })
  }

  getGroupBinds(guildid, callback) {
    const query = `SELECT groupbinds FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving GroupBinds:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        let groupbinds
        try {
          groupbinds = JSON.parse(results[0].groupbinds || "{}")
        } catch (e) {
          groupbinds = {}
        }
        callback(null, groupbinds)
      } else {
        callback(null, {})
      }
    })
  }

  updateGuildGroupBinds(guildid, groupId, newRankBind, callback) {
    this.getGroupBinds(guildid, (err, groupbinds) => {
      if (err) return callback(err)
      groupbinds[groupId] = newRankBind
      const query = `UPDATE guilds SET groupbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(groupbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error updating GroupBinds:", err.message)
          return callback(err)
        }
        callback(null, groupbinds)
      })
    })
  }

  deleteGuildGroupBind(guildid, groupId, callback) {
    this.getGroupBinds(guildid, (err, groupbinds) => {
      if (err) return callback(err)
      const groupIdStr = String(groupId)
      if (!groupbinds[groupIdStr]) {
        console.error(`GroupId ${groupId} not found in groupbinds.`)
        return callback(new Error(`GroupId ${groupId} not found.`))
      }
      delete groupbinds[groupIdStr]
      const query = `UPDATE guilds SET groupbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(groupbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error deleting GroupBind:", err.message)
          return callback(err)
        }
        callback(null, { message: `Deleted GroupId ${groupIdStr} and its bindings.` })
      })
    })
  }

  getGuildRankBinds(guildid, callback) {
    const query = `SELECT rankbinds FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving RankBind:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        let rankbinds
        try {
          rankbinds = JSON.parse(results[0].rankbinds || "{}")
        } catch (e) {
          rankbinds = {}
        }
        callback(null, rankbinds)
      } else {
        callback(null, {})
      }
    })
  }

  updateGuildRankBind(guildid, groupId, newRankBind, callback) {
    this.getGuildRankBinds(guildid, (err, rankbinds) => {
      if (err) return callback(err)
      if (!rankbinds[groupId]) rankbinds[groupId] = {}
      rankbinds[groupId][newRankBind.RankId] = newRankBind
      const query = `UPDATE guilds SET rankbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(rankbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error updating RankBind:", err.message)
          return callback(err)
        }
        callback(null, rankbinds)
      })
    })
  }

  deleteGuildRankBind(guildid, groupId, rankId, callback) {
    this.getGuildRankBinds(guildid, (err, rankbinds) => {
      if (err) return callback(err)
      if (!rankbinds[groupId]) return callback(new Error(`GroupId ${groupId} not found.`))
      if (!rankbinds[groupId][rankId]) return callback(new Error(`RankId ${rankId} not found in GroupId ${groupId}.`))
      delete rankbinds[groupId][rankId]
      if (Object.keys(rankbinds[groupId]).length === 0) {
        delete rankbinds[groupId]
      }
      const query = `UPDATE guilds SET rankbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(rankbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error deleting RankBind:", err.message)
          return callback(err)
        }
        callback(null, { message: `Deleted RankId ${rankId} from GroupId ${groupId}` })
      })
    })
  }

  // Updated: Iterates through all groups to update the field value for the matching RankId
  editGuildRankBindField(guildid, rankId, field, value, callback) {
    this.getGuildRankBinds(guildid, (err, rankbinds) => {
      if (err) return callback(err)
      let found = false
      for (const group in rankbinds) {
        if (rankbinds[group][rankId]) {
          rankbinds[group][rankId][field] = value
          found = true
          break
        }
      }
      if (!found) return callback(new Error(`RankBind with RankId ${rankId} not found.`))
      const query = `UPDATE guilds SET rankbinds = ? WHERE guildid = ?`
      this.pool.query(query, [JSON.stringify(rankbinds), guildid], (err, results) => {
        if (err) {
          console.error("Error editing RankBind field:", err.message)
          return callback(err)
        }
        callback(null, rankbinds)
      })
    })
  }

  createGuild(guildid, config, callback) {
    const query = `INSERT INTO guilds (guildid, config) VALUES (?, ?)`
    this.pool.query(query, [guildid, JSON.stringify(config)], (err, results) => {
      if (err) {
        console.error("Error inserting guild:", err.message)
        return callback(err, null)
      }
      callback(null, { guildid, config })
    })
  }

  getGuildConfig(guildid, callback) {
    const query = `SELECT config FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error retrieving config:", err.message)
        return callback(err, null)
      }
      if (results.length > 0) {
        let config
        try {
          config = results[0].config
        } catch (e) {
          config = null
        }
        callback(null, config)
      } else {
        callback(null, null)
      }
    })
  }

  updateGuildConfig(guildid, newConfig, callback) {
    const query = `UPDATE guilds SET config = ? WHERE guildid = ?`
    this.pool.query(query, [JSON.stringify(newConfig), guildid], (err, results) => {
      if (err) {
        console.error("Error updating config:", err.message)
        return callback(err, null)
      }
      callback(null, { guildid, config: newConfig })
    })
  }

  updateGuildConfigField(guildid, path, value, callback = () => {}) {
    this.getGuildConfig(guildid, (err, currentConfig) => {
      if (err) return callback(err)
      if (!currentConfig) return callback(new Error(`Guild ${guildid} not found.`))
      const keys = path.replace(/\[(\d+)\]/g, ".$1").split(".")
      let obj = currentConfig
      for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i]
        if (!(key in obj)) {
          obj[key] = {}
        }
        obj = obj[key]
      }
      const lastKey = keys[keys.length - 1]
      if (typeof obj[lastKey] === "number" || typeof obj[lastKey] === "string") {
        obj[lastKey] = value
      } else if (!obj[lastKey]) {
        obj[lastKey] = [value]
      } else if (Array.isArray(obj[lastKey])) {
        if (!obj[lastKey].includes(value)) {
          obj[lastKey].push(value)
        }
      } else {
        obj[lastKey] = [obj[lastKey], value]
      }
      this.updateGuildConfig(guildid, currentConfig, callback)
    })
  }

  deleteGuildConfigField(guildid, path, _unused, callback = () => {}) {
    this.getGuildConfig(guildid, (err, currentConfig) => {
      if (err) return callback(err)
      if (!currentConfig) return callback(new Error(`Guild ${guildid} not found.`))
      const keys = path.replace(/\[(\d+)\]/g, ".$1").split(".")
      let obj = currentConfig
      for (let i = 0; i < keys.length - 1; i++) {
        if (!obj[keys[i]]) return callback(null) // Path doesn't exist
        obj = obj[keys[i]]
      }
      delete obj[keys[keys.length - 1]]
      this.updateGuildConfig(guildid, currentConfig, callback)
    })
  }

  deleteGuild(guildid, callback) {
    const query = `DELETE FROM guilds WHERE guildid = ?`
    this.pool.query(query, [guildid], (err, results) => {
      if (err) {
        console.error("Error deleting guild:", err.message)
        return callback(err, null)
      }
      callback(null, { deletedGuildId: guildid })
    })
  }

  checkdb(guildid, callback) {
    const defaultConfig = {
      PrimaryGroup: 0,
      Whitelist: {
        user: [],
        GroupRank: {},
        Role: [],
      },
      VerifiedRole: [],
      UnverifiedRole: [],
      ManagementRole: [],
      Settings: {
        AnnouncementChannelId: 0,
        LogChannelId: 0,
        RankLogChannelId: 0,
        BypassRoleId: 0,
      },
      TrainingLogs: [],
      InitialDate: new Date().toISOString(),
    }
    this.getGuildConfig(guildid, (err, config) => {
      if (err) return callback(err, null)
      if (config) {
        return callback(null, config)
      }
      this.createGuild(guildid, defaultConfig, (err, newGuild) => {
        if (err) return callback(err, null)
        callback(null, newGuild.config)
      })
    })
  }

  close() {
    this.pool.end((err) => {
      if (err) {
        console.error("Error closing pool:", err.message)
      } else {
        console.log("Database pool closed.")
      }
    })
  }
}

module.exports = new Database()
