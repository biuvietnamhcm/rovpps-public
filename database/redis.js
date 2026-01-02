const Redis = require("ioredis");
const redis = new Redis({ host: "localhost", port: 6379 });

async function storeUserVerification(state, discordId) {
    await redis.setex(`verify:${state}`, 1800, discordId); // 30 min expiry
}

async function getUserVerification(state) {
    const discordId = await redis.get(`verify:${state}`);
    return discordId ? discordId : null;
}

async function deleteUserVerification(state) {
    await redis.del(`verify:${state}`);
}

module.exports = { storeUserVerification, getUserVerification, deleteUserVerification };
