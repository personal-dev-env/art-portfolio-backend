// Optional live integration check. Creates and removes one temporary category/image.
import 'dotenv/config';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { connectDatabase } from '../src/database.js';
import { createMediaStore } from '../src/media.js';
import { createApp } from '../src/app.js';

let client, server, token, categoryId, artworkId, base;
const call = (route, options = {}) => fetch(base + route, { ...options, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
try {
  const connected = await connectDatabase();
  client = connected.client;
  server = createApp({ db: connected.db, media: createMediaStore() }).listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await call('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: process.env.ADMIN_USERNAME || 'admin', password: process.env.ADMIN_PASSWORD }) });
  assert.equal(login.status, 200, 'Admin login failed');
  token = (await login.json()).token;
  const category = await call('/api/admin/categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `Storage check ${randomUUID().slice(0, 8)}` }) });
  assert.equal(category.status, 201, 'Temporary category creation failed');
  categoryId = (await category.json()).id;
  const buffer = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#31523f' } }).png().toBuffer();
  const form = new FormData();
  form.set('title', 'Temporary storage integration check'); form.set('medium', 'Integration test'); form.set('categoryId', categoryId);
  form.set('image', new Blob([buffer], { type: 'image/png' }), 'storage-check.png');
  const upload = await call('/api/admin/artworks', { method: 'POST', body: form });
  assert.equal(upload.status, 201, 'Cloudinary upload failed');
  const artwork = await upload.json(); artworkId = artwork.id;
  assert.ok(artwork.image.startsWith('https://res.cloudinary.com/'));
  assert.equal((await fetch(artwork.image)).status, 200, 'Stored image is not accessible');
  const portfolio = await (await call('/api/portfolio')).json();
  assert.ok(portfolio.artworks.some(item => item.id === artworkId), 'Saved artwork is missing from public portfolio');
  assert.equal((await call(`/api/admin/categories/${categoryId}`, { method: 'DELETE' })).status, 409);
  assert.equal((await call(`/api/admin/artworks/${artworkId}`, { method: 'DELETE' })).status, 204, 'Cloudinary image deletion failed'); artworkId = null;
  assert.equal((await call(`/api/admin/categories/${categoryId}`, { method: 'DELETE' })).status, 204); categoryId = null;
  console.log('PASS: admin login, art_db category creation, live Cloudinary upload, public gallery reads, and image/category deletion. Temporary records removed.');
} catch (error) {
  console.error('Storage verification failed:', error instanceof assert.AssertionError ? error.message : error.name);
  process.exitCode = 1;
} finally {
  try {
    if (artworkId) assert.equal((await call(`/api/admin/artworks/${artworkId}`, { method: 'DELETE' })).status, 204);
    if (categoryId) assert.equal((await call(`/api/admin/categories/${categoryId}`, { method: 'DELETE' })).status, 204);
  } catch { console.error('Temporary storage-check records could not be removed. Check the admin gallery for the storage-check category.'); process.exitCode = 1; }
  if (server) await new Promise(resolve => server.close(resolve));
  if (client) await client.close();
}
