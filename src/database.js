import { MongoClient } from 'mongodb';
import { portfolio } from './portfolio.js';
import { randomUUID } from 'node:crypto';

export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error('MONGODB_URI is required in backend/.env.');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10, minPoolSize: 0, maxIdleTimeMS: 60000 });
  try {
    await client.connect();
    const db = client.db('art_db');
    await db.command({ ping: 1 });
    await db.collection('settings').createIndex({ id: 1 }, { unique: true });
    for (const name of ['classes', 'artworks']) {
      const collection = db.collection(name);
      await collection.createIndex({ id: 1 }, { unique: true });
      // Seed a new database once. Deleted gallery items must stay deleted after restart.
      const migrationId = `seed-${name}-v1`;
      if (!await db.collection('settings').findOne({ id: migrationId })) {
        if (await collection.countDocuments({}) === 0) await collection.insertMany(portfolio[name]);
        await db.collection('settings').updateOne({ id: migrationId }, { $setOnInsert: { completedAt: new Date() } }, { upsert: true });
      }
    }
    await db.collection('categories').createIndex({ id: 1 }, { unique: true });
    await db.collection('categories').createIndex({ nameKey: 1 }, { unique: true });
    for (const name of await db.collection('artworks').distinct('category')) {
      if (typeof name !== 'string' || !name.trim()) continue;
      const nameKey = name.trim().toLowerCase();
      await db.collection('categories').updateOne({ nameKey }, { $setOnInsert: { id: randomUUID(), name: name.trim(), createdAt: new Date() } }, { upsert: true });
      const category = await db.collection('categories').findOne({ nameKey });
      await db.collection('artworks').updateMany({ category: name, categoryId: { $exists: false } }, { $set: { categoryId: category.id } });
    }
    await db.collection('artworks').createIndex({ categoryId: 1 });
    await db.collection('inquiries').createIndex({ id: 1 }, { unique: true });
    await db.collection('inquiries').createIndex({ createdAt: -1 });
    await db.collection('adminSessions').createIndex({ id: 1 }, { unique: true });
    await db.collection('adminSessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    return { client, db };
  } catch (error) { await client.close(); throw error; }
}
