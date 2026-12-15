import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mountRuntime } from '../src/runtime.js';
import { createApp } from '../src/app.js';
import { makeDatabase } from './helpers.js';

async function start(app) {
  const server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(resolve => server.close(resolve)) };
}

test('serverless entry initializes lazily, shares concurrent startup, and reuses the application', async () => {
  const { db } = makeDatabase();
  let initialized = 0;
  const runtime = mountRuntime(express(), { initialize: async () => { initialized++; return createApp({ db }); } });
  assert.equal(initialized, 0);
  const server = await start(runtime);
  try {
    const preflight = await fetch(`${server.url}/api/portfolio`, { method: 'OPTIONS', headers: { Origin: 'https://portfolio.example', 'Access-Control-Request-Method': 'GET' } });
    assert.equal(preflight.status, 204); assert.equal(initialized, 0);
    const responses = await Promise.all(['/api/portfolio', '/api/classes', '/api/health'].map(route => fetch(server.url + route)));
    assert.ok(responses.every(response => response.status === 200));
    assert.equal(initialized, 1);
    const portfolio = await responses[0].json();
    assert.equal(portfolio.classes.length, 3);
    assert.equal((await fetch(`${server.url}/api/portfolio`)).status, 200);
    assert.equal(initialized, 1);
  } finally { await server.close(); }
});

test('serverless startup errors return JSON with CORS and allow a later retry', async () => {
  const { db } = makeDatabase();
  let attempts = 0;
  const server = await start(mountRuntime(express(), { initialize: async () => {
    if (++attempts === 1) throw Object.assign(new Error('private configuration value'), { code: 'MONGODB_URI_MISSING' });
    return createApp({ db });
  } }));
  try {
    const failed = await fetch(`${server.url}/api/portfolio`, { headers: { Origin: 'https://portfolio.example' } });
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('access-control-allow-origin'), '*');
    const body = await failed.json();
    assert.equal(body.code, 'MONGODB_URI_MISSING');
    assert.ok(!JSON.stringify(body).includes('private configuration value'));
    assert.equal((await fetch(`${server.url}/api/portfolio`)).status, 200);
    assert.equal(attempts, 2);
  } finally { await server.close(); }
});

test('admin sessions work across serverless instances and logout revokes them everywhere', async () => {
  const { db, records } = makeDatabase();
  const credentials = { username: 'admin', password: 'test-shared-session-password' };
  const first = await start(createApp({ db, adminCredentials: credentials }));
  const second = await start(createApp({ db, adminCredentials: credentials }));
  try {
    const login = await fetch(`${first.url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const headers = { Authorization: `Bearer ${token}` };
    assert.equal(records.adminSessions.length, 1);
    assert.ok(!JSON.stringify(records.adminSessions).includes(token));
    assert.equal((await fetch(`${second.url}/api/admin/content`, { headers })).status, 200);
    assert.equal((await fetch(`${second.url}/api/admin/logout`, { method: 'POST', headers })).status, 204);
    assert.equal((await fetch(`${first.url}/api/admin/content`, { headers })).status, 401);
  } finally { await Promise.all([first.close(), second.close()]); }
});

test('expired database sessions are rejected without waiting for TTL cleanup', async () => {
  const { db, records } = makeDatabase();
  const credentials = { username: 'admin', password: 'test-expiring-session-password' };
  const server = await start(createApp({ db, adminCredentials: credentials }));
  try {
    const login = await fetch(`${server.url}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
    const { token } = await login.json();
    records.adminSessions[0].expiresAt = new Date(Date.now() - 1);
    assert.equal((await fetch(`${server.url}/api/admin/content`, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
    assert.equal(records.adminSessions.length, 0);
  } finally { await server.close(); }
});
