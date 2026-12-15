import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { mountAdmin, publicRecord } from './admin.js';

export function createApp({ db, media, adminCredentials, origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173' } = {}) {
  if (!db) throw new Error('A connected MongoDB database is required.');
  const getClasses = () => db.collection('classes').find({}, { projection: { _id: 0 } }).toArray();
  const getArtworks = async () => (await db.collection('artworks').find().toArray()).map(publicRecord);
  const getCategories = async () => (await db.collection('categories').find().toArray()).map(publicRecord);
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: origin.split(',').map(s => s.trim()) }));
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/health', async (_req, res) => {
    try { await db.command({ ping: 1 }); res.json({ status: 'ok' }); }
    catch { res.status(503).json({ status: 'unavailable' }); }
  });
  app.get('/api/portfolio', async (_req, res) => {
    const [classes, artworks, categories, artist] = await Promise.all([getClasses(), getArtworks(), getCategories(), db.collection('settings').findOne({ id: 'artist' })]);
    res.json({ classes, artworks, categories, profile: { artistImage: artist?.image || '' } });
  });
  app.get('/api/classes', async (_req, res) => res.json(await getClasses()));
  app.get('/api/artworks', async (_req, res) => res.json(await getArtworks()));
  app.get('/api/categories', async (_req, res) => res.json(await getCategories()));
  mountAdmin(app, { db, media, adminCredentials });
  app.post('/api/inquiries', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many inquiries. Please try again in 15 minutes.' } }), async (req, res, next) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'Please provide your name, email, and message.' });
      const { name, email, message, classId = '' } = body;
      const classes = await getClasses();
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || typeof message !== 'string' || message.trim().length < 10 || message.trim().length > 3000 || typeof classId !== 'string' || (classId !== '' && !classes.some(c => c.id === classId))) {
        return res.status(400).json({ error: 'Enter a name (up to 100 characters), valid email, message (10–3000 characters), and a valid class.' });
      }
      const inquiry = { id: randomUUID(), name: name.trim(), email: email.trim(), message: message.trim(), classId, createdAt: new Date() };
      await db.collection('inquiries').insertOne(inquiry);
      res.status(201).json({ id: inquiry.id, message: 'Inquiry received.' });
    } catch (error) { next(error); }
  });
  app.use((_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Images must be 10 MB or smaller.' });
    if (error.name === 'MulterError') return res.status(400).json({ error: 'Upload one image with valid form fields.' });
    if ([400, 415, 502].includes(error.status)) return res.status(error.status).json({ error: error.message });
    console.error('API request failed:', error.name);
    res.status(500).json({ error: 'Unable to process your request. Please try again.' });
  });
  return app;
}
