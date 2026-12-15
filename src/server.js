import 'dotenv/config';
import { createApp } from './app.js';
import { connectDatabase } from './database.js';
import { createMediaStore } from './media.js';
const port = Number(process.env.PORT || 4000);
try {
  const { client, db } = await connectDatabase();
  const media = createMediaStore();
  const server = createApp({ db, media }).listen(port, () => console.log(`Art Room API listening on http://localhost:${port} (MongoDB: art_db)`));
  server.on('error', async () => { console.error('Server failed to listen.'); await client.close(); process.exitCode = 1; });
  let closing = false;
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
    if (closing) return;
    closing = true;
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => { await client.close(); clearTimeout(timeout); process.exit(0); });
  });
} catch {
  console.error('MongoDB startup failed. Check MONGODB_URI, database access, and Atlas network access.');
  process.exitCode = 1;
}
