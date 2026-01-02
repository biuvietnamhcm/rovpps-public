// denylist-subworker.js
const { parentPort, workerData } = require('worker_threads');

(async () => {
  try {
    const { denylist, userGroups, robloxId } = workerData;

    if (!Array.isArray(denylist)) {
      throw new Error('denylist must be an array of entries');
    }
    if (!Array.isArray(userGroups)) {
      throw new Error('userGroups must be an array');
    }

    const matches = [];
    const userGroupSet = new Set(userGroups.map(g => String(g.Id)));

    for (const entry of denylist) {
      if (
        entry.type === 'roblox_user' &&
        String(entry.value) === String(robloxId)
      ) {
        matches.push({ ...entry, kick: entry.action === 'kick' });
      } else if (
        entry.type === 'roblox_group' &&
        userGroupSet.has(String(entry.value))
      ) {
        matches.push({ ...entry, kick: entry.action === 'kick' });
      }
    }
    const kickMatches = matches.filter(m => m.kick);

    parentPort.postMessage({
      kick: kickMatches.length > 0,
      reasons: kickMatches.map(m => m.reason),
      entries: kickMatches.length > 0 ? kickMatches : matches,
    });
  } catch (err) {
    console.error('❌ Error in denylist subworker:', err);
    parentPort.postMessage({ error: err.message });
  }
})();
