const { parentPort, workerData } = require('worker_threads');

if (!workerData || !workerData.chunk || !workerData.userGroups) {
    parentPort.postMessage([]);
    process.exit(0);
}

const processGroups = (chunk, userGroups) => {
    const groupSet = new Set((userGroups || []).map(group => String(group.Id)));

    return chunk
        .filter(([groupId]) => groupSet.has(String(groupId)))
        .map(([groupId, groupData]) => ({ groupId, ...groupData }));
};

parentPort.postMessage(processGroups(workerData.chunk, workerData.userGroups));
