import { randomUUID } from 'node:crypto';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { createAdminAuth } from './auth.js';

const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const publicRecord = record => { if (!record) return null; const { _id, publicId, nameKey, ...result } = record; return result; };
export { publicRecord };

export function mountAdmin(app, { db, media, adminCredentials }) {
  const auth = createAdminAuth({ ...adminCredentials, db });
  auth.mount(app);
  app.use('/api/admin', auth.requireAdmin, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 5, fieldSize: 1000 }, fileFilter: (_req, file, callback) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return callback(Object.assign(new Error('Only JPEG, PNG, and WebP images are supported.'), { status: 415 }));
    callback(null, true);
  } }).single('image');
  const uploadLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Upload limit reached. Please try again in 15 minutes.' } });
  // Serialize media writes in this server so category deletion cannot race an upload.
  let pending = Promise.resolve();
  const mutate = handler => (req, res, next) => {
    const task = pending.then(() => handler(req, res));
    pending = task.catch(() => {});
    task.catch(next);
  };
  const requiredImage = (req, res, next) => req.file ? next() : res.status(400).json({ error: 'Choose an image to upload.' });
  const requireMedia = (_req, res, next) => media ? next() : res.status(503).json({ error: 'Image storage has not been configured.' });

  app.get('/api/admin/content', async (_req, res) => {
    const [categories, artworks, profile] = await Promise.all([
      db.collection('categories').find().toArray(), db.collection('artworks').find().toArray(), db.collection('settings').findOne({ id: 'artist' })
    ]);
    res.json({ categories: categories.map(publicRecord), artworks: artworks.map(publicRecord), profile: { artistImage: profile?.image || '' } });
  });
  app.post('/api/admin/categories', mutate(async (req, res) => {
    if (!text(req.body?.name, 60)) return res.status(400).json({ error: 'Enter a category name of 1–60 characters.' });
    const name = req.body.name.trim().replace(/\s+/g, ' ');
    if (name.toLowerCase() === 'all work') return res.status(400).json({ error: 'Choose a different category name; All work is reserved.' });
    const category = { id: randomUUID(), name, nameKey: name.toLowerCase(), createdAt: new Date() };
    try { await db.collection('categories').insertOne(category); }
    catch (error) { if (error.code === 11000) return res.status(409).json({ error: 'A category with this name already exists.' }); throw error; }
    res.status(201).json(publicRecord(category));
  }));
  app.delete('/api/admin/categories/:id', mutate(async (req, res) => {
    const category = await db.collection('categories').findOne({ id: req.params.id });
    if (!category) return res.status(404).json({ error: 'Category not found.' });
    const count = await db.collection('artworks').countDocuments({ $or: [{ categoryId: category.id }, { category: category.name }] });
    if (count) return res.status(409).json({ error: 'Delete the images in this category before deleting the category.' });
    await db.collection('categories').deleteOne({ id: category.id });
    res.status(204).end();
  }));
  app.post('/api/admin/artworks', uploadLimit, requireMedia, upload, requiredImage, mutate(async (req, res) => {
    if (!text(req.body.title, 150) || !text(req.body.medium, 100) || !text(req.body.categoryId, 64)) return res.status(400).json({ error: 'Provide a title, medium, and category.' });
    const category = await db.collection('categories').findOne({ id: req.body.categoryId });
    if (!category) return res.status(400).json({ error: 'Choose an existing category.' });
    const stored = await media.upload(req.file.buffer);
    const artwork = { id: randomUUID(), title: req.body.title.trim(), medium: req.body.medium.trim(), category: category.name, categoryId: category.id, ...stored, createdAt: new Date() };
    try { await db.collection('artworks').insertOne(artwork); }
    catch (error) { await media.destroy(stored.publicId).catch(() => {}); throw error; }
    res.status(201).json(publicRecord(artwork));
  }));
  app.delete('/api/admin/artworks/:id', requireMedia, mutate(async (req, res) => {
    const artwork = await db.collection('artworks').findOne({ id: req.params.id });
    if (!artwork) return res.status(404).json({ error: 'Artwork not found.' });
    await media.destroy(artwork.publicId);
    await db.collection('artworks').deleteOne({ id: artwork.id });
    res.status(204).end();
  }));
  app.put('/api/admin/artist-image', uploadLimit, requireMedia, upload, requiredImage, mutate(async (req, res) => {
    const previous = await db.collection('settings').findOne({ id: 'artist' });
    const stored = await media.upload(req.file.buffer);
    try { await db.collection('settings').updateOne({ id: 'artist' }, { $set: { ...stored, updatedAt: new Date() } }, { upsert: true }); }
    catch (error) { await media.destroy(stored.publicId).catch(() => {}); throw error; }
    // The new photo is already live; old-asset cleanup must not undo a successful replacement.
    let cleanupPending = false;
    if (previous?.publicId) try { await media.destroy(previous.publicId); } catch { cleanupPending = true; }
    res.json({ artistImage: stored.image, ...(cleanupPending ? { warning: 'Photo updated. The previous image could not be removed from Cloudinary; remove it from your Cloudinary dashboard.' } : {}) });
  }));
  app.delete('/api/admin/artist-image', requireMedia, mutate(async (_req, res) => {
    const previous = await db.collection('settings').findOne({ id: 'artist' });
    await media.destroy(previous?.publicId);
    await db.collection('settings').deleteOne({ id: 'artist' });
    res.status(204).end();
  }));
}
