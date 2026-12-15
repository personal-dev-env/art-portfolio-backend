import cors from 'cors';
import helmet from 'helmet';

async function initializeApplication() {
  if (!process.env.MONGODB_URI?.trim()) {
    throw Object.assign(new Error('Missing database configuration'), { code: 'MONGODB_URI_MISSING' });
  }
  // Initialize on the first request, not while Vercel loads the module.
  const { connectDatabase } = await import('./database.js');
  const { client, db } = await connectDatabase();
  try {
    const { createApp } = await import('./app.js');
    let media;
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_SECRET) {
      const { createMediaStore } = await import('./media.js');
      media = createMediaStore();
    }
    return createApp({ db, media });
  } catch (error) { await client.close(); throw error; }
}

export function mountRuntime(app, { initialize = initializeApplication } = {}) {
  let applicationPromise;
  app.disable('x-powered-by');
  app.use(cors());
  app.use(helmet());
  app.use(async (req, res, next) => {
    let application;
    try {
      // Concurrent requests share initialization and the MongoDB connection pool.
      applicationPromise ??= Promise.resolve().then(initialize).catch(error => {
        applicationPromise = undefined;
        throw error;
      });
      application = await applicationPromise;
    } catch (error) {
      console.error('API initialization failed:', { name: error.name, code: error.code });
      res.set('Cache-Control', 'no-store');
      const missingUri = error.code === 'MONGODB_URI_MISSING';
      return res.status(503).json({
        error: missingUri ? 'Set MONGODB_URI in the backend Vercel project environment variables, then redeploy.' : 'Database initialization is unavailable. Check the backend Vercel logs, environment variables, and Atlas network access.',
        code: missingUri ? 'MONGODB_URI_MISSING' : 'API_INITIALIZATION_FAILED'
      });
    }
    return application(req, res, next);
  });
  return app;
}
