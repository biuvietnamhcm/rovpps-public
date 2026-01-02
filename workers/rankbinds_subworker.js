const { parentPort, workerData } = require('worker_threads');

(async () => {
    try {
        const { rankChunks, userGroups } = workerData;

        if (!Array.isArray(userGroups)) {
            throw new Error("Invalid or missing userGroups in workerData");
        }

        const matchedRankBinds = [];


        const userGroupMap = new Map();
        for (const group of userGroups) {
            userGroupMap.set(String(group.Id), group.Rank);
        }


        for (const [groupId, ranks] of rankChunks) {
            const userRank = userGroupMap.get(String(groupId));
            if (!userRank) continue;

            for (const [rankId, rankData] of Object.entries(ranks)) {
                if (userRank === Number(rankId)) {
                    const matched = { groupId, rankId, ...rankData };
                    matchedRankBinds.push(matched);
                }
            }
        }

        parentPort.postMessage(matchedRankBinds);
    } catch (error) {
        console.error("❌ Error in rankbinds subworker:", error);
        parentPort.postMessage({ error: error.message });
    }
})();
