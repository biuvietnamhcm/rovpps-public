// MongoConnector.js
require('dotenv').config();
const { resolveColor } = require('discord.js');
const { MongoClient, GridFSBucket } = require('mongodb');
const { default: fetch } = require('node-fetch');

class MongoConnector {
    constructor() {
        const uri = process.env.MONGODB_URI;
        const dbName = process.env.MONGODB_DBNAME;

        if (!uri || !dbName) {
            throw new Error("MongoDB URI and DB Name must be set in .env file");
        }

        this.uri = uri;
        this.dbName = dbName;
        this.client = new MongoClient(this.uri, {
            maxPoolSize: 10
        });
        this.db = null;
    }

    async connect() {
        if (this.db) return this.db; // reuse existing connection
        try {
            await this.client.connect();
            this.db = this.client.db(this.dbName);
            console.log(`[✅] Connected to MongoDB: ${this.dbName}`);
            return this.db;
        } catch (err) {
            console.error(`[❌] MongoDB connection error:`, err);
            throw err;
        }
    }

    getDB() {
        if (!this.db) throw new Error("Call connect() before accessing the DB.");
        return this.db;
    }

    async disconnect() {
        await this.client.close();
        console.log(`[🔌] Disconnected from MongoDB`);
    }

    async createevent(guildId, eventData) {
        const db = await this.connect();
        const collection = db.collection('events');

        const nextId = await this.getNextEventId(guildId);

        const result = await collection.insertOne({
            guildId,
            Id: nextId,
            ...eventData,
            createdAt: new Date(),
        });

        return result;
    }

    async getNextEventId(guildId) {
        const db = await this.connect();
        const counterCollection = db.collection('eventcounters');
        await counterCollection.updateOne(
            { guildId },
            { $setOnInsert: { lastId: 0, createdAt: new Date() } },
            { upsert: true }
        );

        const result = await counterCollection.findOneAndUpdate(
            { guildId },
            { $inc: { lastId: 1 } },
            { returnDocument: 'after' }
        );
        if (!result.value.lastId || typeof result.value.lastId !== 'number') {
            throw new Error(`Failed to retrieve updated event ID for guild: ${guildId}`);
        }
        return result.value.lastId;
    }
    async peekNextEventId(guildId) {
        const db = await this.connect();
        const counterCollection = db.collection('eventcounters');

        const counter = await counterCollection.findOne({ guildId });

        if (!counter) {
            return 1; // or null, depending on your preference
        }

        return counter.lastId+1 || 1;
    }
    async neweventlog(guildId, senderid, eventData) {
        const db = await this.connect();
        const collection = db.collection('eventlogs');
        const eventsCollection = db.collection('events');


        const event = await eventsCollection.findOne({
            guildId,
            Host: senderid,
            Id: eventData.id
        });
        if (!event) {
            throw new Error(`No event found with id ${eventData.id} hosted by <@${senderid}>`);
        }
        const existedevent = await collection.findOne({
            guildId,
            id: eventData.id
        });
        if (existedevent) {
            throw new Error(`Event log with id ${eventData.id} already exists for guild ${guildId}`);
        }
        const bucket = new GridFSBucket(db, { bucketName: 'eventproofs' });

        const response = await fetch(eventData.proof);
        if (!response.ok) {
            throw new Error(`Failed to download the proof image: ${response.statusText}`);
        }

        const filename = `proof_${guildId}_${eventData.id}.png`; // Or infer extension from content-type
        const uploadStream = bucket.openUploadStream(filename);

        await new Promise((resolve, reject) => {
            response.body.pipe(uploadStream)
                .on('finish', resolve)
                .on('error', reject);
        });
        const fileId = uploadStream.id;

        const result = await collection.insertOne({
            guildId,
            ...eventData,
            host: senderid,
            proofFileId: fileId, // save reference to GridFS file
            createdAt: new Date(),
        });
        return result;
    }
    async getEventLog(guildId, eventId) {
        const db = await this.connect();
        const collection = db.collection('eventlogs');

        const eventLog = await collection.findOne({
            guildId,
            id: eventId
        });

        if (!eventLog) {
            throw new Error(`No event log found for ID ${eventId} in guild ${guildId}`);
        }

        return {
            id: eventLog.id,
            host: eventLog.host,
            attendees: eventLog.attendees,
            passed: eventLog.passed,
            failed: eventLog.failed,
            proofFileId: eventLog.proofFileId,
            createdAt: eventLog.createdAt
        };
    }

}

module.exports = new MongoConnector();
