// xpManagerMySQL.js
/**
 * XPManager rewritten for MySQL (rovppsdb.xpmanager)
 * — Behaviour identical to the original SQLite version.
 *
 * Table schema (created automatically):
 *   roblox_id   VARCHAR(255)  NOT NULL
 *   guild_id    VARCHAR(255)  NOT NULL
 *   xp          INT           DEFAULT 0
 *   PRIMARY KEY (roblox_id, guild_id)
 */

const mysql = require('mysql2');
const noblox = require('noblox.js');
const { setrank } = require('../commands/utility/handler');
const data = require('./sqlite3dataconstructor'); // unchanged helper

// ---------------------------------------------------------------------------
// MySQL connection pool (same creds as other module)
// ---------------------------------------------------------------------------
const pool = mysql.createPool({
  host: process.env.MYSQL_HOST,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Ensure xpmanager table exists
const createTableSQL = `
CREATE TABLE IF NOT EXISTS xpmanager (
  roblox_id VARCHAR(255) NOT NULL,
  guild_id  VARCHAR(255) NOT NULL,
  xp        INT DEFAULT 0,
  PRIMARY KEY (roblox_id, guild_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;

pool.query(createTableSQL, (err) => {
  if (err) console.error('❌ Failed to create / verify xpmanager table:', err);
  else console.log('✅ xpmanager table ready (MySQL).');
});

// ---------------------------------------------------------------------------
// Helper: Promise‑based query
// ---------------------------------------------------------------------------
function query(sql, params) {
  return pool.promise().execute(sql, params);
}

// ---------------------------------------------------------------------------
// Equivalent XPManager class for MySQL
// ---------------------------------------------------------------------------
class XPManager {
  /**
   * Set XP to an absolute value (non‑negative) and handle promotion.
   */
  async setXP(guildId, robloxId, amount, callback = () => {}) {
    try {
      const cfg = await new Promise((resolve, reject) =>
        data.getGuildConfig(guildId, (e, r) => (e ? reject(e) : resolve(r)))
      );

      const finalXP = Math.max(0, amount);

      // INSERT … ON DUPLICATE KEY UPDATE
      const sql = `INSERT INTO xpmanager (roblox_id, guild_id, xp)
                   VALUES (?, ?, ?)
                   ON DUPLICATE KEY UPDATE xp = VALUES(xp)`;
      await query(sql, [robloxId, guildId, finalXP]);

      // Get current XP just written (safer to re‑query)
      const [[row]] = await query(
        'SELECT xp FROM xpmanager WHERE roblox_id = ? AND guild_id = ?',
        [robloxId, guildId]
      );
      const currentXP = row ? row.xp : 0;

      // Evaluate promotion
      const binds = await new Promise((resolve, reject) =>
        data.getXPBinds(guildId, (e, r) => (e ? reject(e) : resolve(r)))
      );
      const nextRank = binds.filter(b => b.xp <= currentXP).sort((a, b) => b.xp - a.xp)[0];

      if (nextRank) {
        const currentRankId = await noblox.getRankInGroup(cfg.PrimaryGroup, robloxId);
        if (currentXP >= nextRank.xp && currentRankId < nextRank.rankId) {
          await setrank(guildId, robloxId, nextRank.rankId, null, null, true);
          return callback(null, `✅ Set XP and promoted ${robloxId} → rank ${nextRank.rankId}`);
        }
      }
      return callback(null, `✅ Set XP ${robloxId} → ${currentXP}, no promotion.`);
    } catch (err) {
      return callback(err);
    }
  }

  /** Add XP incrementally */
  async addXP(guildId, robloxId, amount, callback = () => {}) {
    try {
      const safeAmount = Math.max(0, amount);
      if (safeAmount === 0) return callback(null, 'No XP added');

      // Atomic increment
      const sql = `INSERT INTO xpmanager (roblox_id, guild_id, xp)
                   VALUES (?, ?, ?)
                   ON DUPLICATE KEY UPDATE xp = xp + VALUES(xp)`;
      await query(sql, [robloxId, guildId, safeAmount]);

      // Fetch new XP
      const [[row]] = await query('SELECT xp FROM xpmanager WHERE roblox_id=? AND guild_id=?', [robloxId, guildId]);
      const newXP = row ? row.xp : 0;

      // Promotion logic
      const cfg = await new Promise((res, rej) =>
        data.getGuildConfig(guildId, (e, r) => (e ? rej(e) : res(r)))
      );
      const binds = await new Promise((res, rej) =>
        data.getXPBinds(guildId, (e, r) => (e ? rej(e) : res(r)))
      );
      const nextRank = binds.filter(b => b.xp <= newXP).sort((a, b) => b.xp - a.xp)[0];

      if (nextRank) {
        const currentRankId = await noblox.getRankInGroup(cfg.PrimaryGroup, robloxId);
        if (newXP >= nextRank.xp && currentRankId < nextRank.rankId) {
          await setrank(guildId, robloxId, nextRank.rankId, null, null, true);
          return callback(null, `🟢 Added XP and promoted ${robloxId} → rank ${nextRank.rankId} (XP: ${newXP})`);
        }
      }
      return callback(null, `🟢 Added ${safeAmount} XP (Total: ${newXP}), no promotion.`);
    } catch (err) {
      return callback(err);
    }
  }

  /** Subtract XP, clamped to 0 */
  async subXP(guildId, robloxId, amount, callback = () => {}) {
    try {
      const [[row]] = await query('SELECT xp FROM xpmanager WHERE roblox_id=? AND guild_id=?', [robloxId, guildId]);
      const currentXP = row ? row.xp : 0;
      const newXP = Math.max(0, currentXP - Math.max(0, amount));

      const sql = `INSERT INTO xpmanager (roblox_id, guild_id, xp)
                   VALUES (?, ?, ?)
                   ON DUPLICATE KEY UPDATE xp = VALUES(xp)`;
      await query(sql, [robloxId, guildId, newXP]);
      return callback(null, `🔴 Removed ${amount} XP (Total: ${newXP})`);
    } catch (err) {
      return callback(err);
    }
  }

  /** Get XP (auto‑create row if missing) */
  async getXP(guildId, robloxId, callback = () => {}) {
    try {
      const [[row]] = await query('SELECT xp FROM xpmanager WHERE roblox_id=? AND guild_id=?', [robloxId, guildId]);
      if (row) {
        return callback(null, { robloxId, guildId, xp: row.xp });
      }
      // Insert 0‑XP row
      await query('INSERT IGNORE INTO xpmanager (roblox_id, guild_id, xp) VALUES (?, ?, 0)', [robloxId, guildId]);
      return callback(null, { robloxId, guildId, xp: 0 });
    } catch (err) {
      return callback(err);
    }
  }
}

module.exports = new XPManager();
