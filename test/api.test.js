import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { portfolio } from '../src/portfolio.js';

test('portfolio and inquiry API validate and persist submissions', async () => {
  const records = { ...structuredClone(portfolio), inquiries: [] };
  const db = { command: async () => ({ ok: 1 }), collection: name => ({
    find: () => ({ toArray: async () => records[name] }),
    insertOne: async record => { records[name].push(record); return { acknowledged: true }; }
  }) };
  const server = createApp({ db }).listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const portfolio = await (await fetch(`${url}/api/portfolio`)).json();
    assert.equal(portfolio.classes.length, 3);
    const post = body => fetch(`${url}/api/inquiries`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await post({ name: 'Test' })).status, 400);
    assert.equal((await post({ name: 'Test', email: 'test@example.com', message: 'I would like to join a class.', classId: 'invalid' })).status, 400);
    const response = await post({ name: ' Test ', email: 'test@example.com', message: 'I would like to join a class.', classId: 'little-creators' });
    assert.equal(response.status, 201);
    const saved = records.inquiries[0];
    assert.equal(records.inquiries.length, 1);
    assert.ok(saved.createdAt instanceof Date);
    assert.equal(saved.name, 'Test');
    assert.equal(saved.classId, 'little-creators');
    assert.equal((await fetch(`${url}/api/missing`)).status, 404);
    const malformed = await fetch(`${url}/api/inquiries`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
    assert.equal(malformed.status, 400);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
