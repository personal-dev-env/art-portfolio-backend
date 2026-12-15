import { createHash, createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import rateLimit from 'express-rate-limit';

const deriveKey = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
export function createAdminAuth({ db, username = process.env.ADMIN_USERNAME || 'admin', password = process.env.ADMIN_PASSWORD } = {}) {
  const sessions = db.collection('adminSessions');
  const salt = randomBytes(16);
  const enabled = typeof password === 'string' && password.length >= 8 && password.length <= 256 && username.length <= 100;
  const passwordKey = enabled ? scryptSync(password, salt, 64) : null;
  const usernameKey = digest(username);
  const credentialTag = token => createHmac('sha256', password).update(token).update('\0').update(username).digest('hex');
  const tokenFrom = req => /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.get('authorization') || '')?.[1];
  const requireAdmin = async (req, res, next) => {
    if (!enabled) return res.status(503).json({ error: 'Admin access has not been configured.' });
    const token = tokenFrom(req);
    const key = token ? digest(token) : '';
    const session = key ? await sessions.findOne({ id: key }) : null;
    const expiresAt = session ? new Date(session.expiresAt).getTime() : NaN;
    if (!session || !Number.isFinite(expiresAt) || expiresAt <= Date.now() || session.credentialTag !== credentialTag(token)) {
      if (session) await sessions.deleteOne({ id: key });
      return res.status(401).json({ error: 'Please sign in to manage the studio.' });
    }
    req.adminSessionKey = key;
    next();
  };
  return {
    requireAdmin,
    mount(app) {
      app.post('/api/admin/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please try again in 15 minutes.' } }), async (req, res) => {
        res.set('Cache-Control', 'no-store');
        if (!enabled) return res.status(503).json({ error: 'Admin access has not been configured.' });
        const { username: suppliedUsername, password: suppliedPassword } = req.body || {};
        if (typeof suppliedUsername !== 'string' || suppliedUsername.length > 100 || typeof suppliedPassword !== 'string' || suppliedPassword.length > 256) return res.status(401).json({ error: 'Incorrect username or password.' });
        const key = await deriveKey(suppliedPassword, salt, 64);
        if (!timingSafeEqual(key, passwordKey) || !timingSafeEqual(Buffer.from(digest(suppliedUsername)), Buffer.from(usernameKey))) return res.status(401).json({ error: 'Incorrect username or password.' });
        const token = randomBytes(32).toString('base64url');
        const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
        await sessions.insertOne({ id: digest(token), expiresAt: new Date(expiresAt), credentialTag: credentialTag(token) });
        res.json({ token, expiresAt });
      });
      app.post('/api/admin/logout', requireAdmin, async (req, res) => { await sessions.deleteOne({ id: req.adminSessionKey }); res.status(204).end(); });
    }
  };
}
