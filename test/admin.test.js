import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createMediaStore } from '../src/media.js';
import { makeDatabase } from './helpers.js';

test('admin auth, category lifecycle, uploads, artist photo, and Cloudinary cleanup', async () => {
  const { db, records } = makeDatabase();
  const uploaded = [], destroyed = [];
  let rejectUpload = false, rejectDeletion = false;
  const media = {
    async upload(buffer) {
      if (rejectUpload) throw Object.assign(new Error('Storage unavailable.'), { status: 502 });
      assert.ok(buffer.length > 0);
      const index = uploaded.length + 1;
      const result = { image: `https://res.cloudinary.com/test/image/upload/${index}.webp`, publicId: `test/${index}` };
      uploaded.push(result); return result;
    },
    async destroy(id) { if (rejectDeletion) throw Object.assign(new Error('Storage unavailable.'), { status: 502 }); if (id) destroyed.push(id); }
  };
  const password = 'a-unique-test-password-2026';
  const server = createApp({ db, media, adminCredentials: { username: 'admin', password } }).listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let token;
  const call = (route, options = {}, authenticated = true) => fetch(base + '/api' + route, { ...options, headers: { ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers } });
  const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const artworkForm = (categoryId, type = 'image/png') => {
    const form = new FormData();
    form.set('title', 'Test landscape'); form.set('medium', 'Oil on canvas'); form.set('categoryId', categoryId);
    form.set('image', new Blob([Buffer.from('test image')], { type }), 'painting.png');
    return form;
  };
  try {
    assert.equal((await call('/admin/content')).status, 401);
    assert.equal((await call('/admin/categories', json({ name: 'Private' }))).status, 401);
    assert.equal((await call('/admin/login', json({ username: 'admin', password: 'wrong' }))).status, 401);
    const session = await call('/admin/login', json({ username: 'admin', password }));
    assert.equal(session.status, 200); token = (await session.json()).token;
    assert.ok(token);
    assert.equal((await call('/admin/content')).status, 200);
    assert.equal((await call('/admin/categories', json({ name: 'All Work' }))).status, 400);
    assert.equal((await call('/admin/categories', json({ name: { $ne: null } }))).status, 400);
    const created = await call('/admin/categories', json({ name: ' Landscapes ' }));
    assert.equal(created.status, 201);
    const category = await created.json();
    assert.equal(category.name, 'Landscapes'); assert.equal(category.nameKey, undefined);
    assert.equal((await call('/admin/categories', json({ name: 'LANDSCAPES' }))).status, 409);
    assert.equal((await call('/admin/artworks', { method: 'POST', body: artworkForm('missing') })).status, 400);
    assert.equal(uploaded.length, 0);
    assert.equal((await call('/admin/artworks', { method: 'POST', body: artworkForm(category.id, 'image/svg+xml') })).status, 415);
    rejectUpload = true;
    assert.equal((await call('/admin/artworks', { method: 'POST', body: artworkForm(category.id) })).status, 502);
    assert.equal(records.artworks.length, 6);
    rejectUpload = false;
    const response = await call('/admin/artworks', { method: 'POST', body: artworkForm(category.id) });
    assert.equal(response.status, 201);
    const artwork = await response.json();
    assert.equal(artwork.category, 'Landscapes'); assert.equal(artwork.publicId, undefined);
    assert.equal(records.artworks.length, 7);
    const publicData = await (await call('/portfolio')).json();
    assert.ok(publicData.categories.some(c => c.id === category.id));
    assert.ok(publicData.artworks.some(a => a.id === artwork.id));
    assert.ok(publicData.artworks.every(a => !a.publicId && !a._id));
    assert.equal((await call(`/admin/categories/${category.id}`, { method: 'DELETE' })).status, 409);
    rejectDeletion = true;
    assert.equal((await call(`/admin/artworks/${artwork.id}`, { method: 'DELETE' })).status, 502);
    assert.equal(records.artworks.length, 7);
    rejectDeletion = false;
    assert.equal((await call(`/admin/artworks/${artwork.id}`, { method: 'DELETE' })).status, 204);
    assert.ok(destroyed.includes('test/1'));
    assert.equal((await call(`/admin/categories/${category.id}`, { method: 'DELETE' })).status, 204);
    const photoForm = () => { const form = new FormData(); form.set('image', new Blob(['test portrait'], { type: 'image/jpeg' }), 'artist.jpg'); return form; };
    assert.equal((await call('/admin/artist-image', { method: 'PUT', body: photoForm() })).status, 200);
    const profile = (await (await call('/portfolio')).json()).profile;
    assert.ok(profile.artistImage.startsWith('https://res.cloudinary.com/'));
    assert.equal((await call('/admin/artist-image', { method: 'PUT', body: photoForm() })).status, 200);
    assert.ok(destroyed.includes('test/2'));
    assert.equal((await call('/admin/artist-image', { method: 'DELETE' })).status, 204);
    assert.equal((await (await call('/portfolio')).json()).profile.artistImage, '');
    assert.ok(destroyed.includes('test/3'));
    assert.equal((await call('/admin/logout', { method: 'POST' })).status, 204);
    assert.equal((await call('/admin/content')).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('image processing rejects invalid binary content before Cloudinary upload', async () => {
  await assert.rejects(() => createMediaStore().upload(Buffer.from('<svg>not a raster image</svg>')), error => error.status === 415);
});

test('unconfigured admin access is disabled', async () => {
  const { db } = makeDatabase();
  const server = createApp({ db, adminCredentials: { password: '' } }).listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  try { assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/admin/content`)).status, 503); }
  finally { await new Promise(resolve => server.close(resolve)); }
});
