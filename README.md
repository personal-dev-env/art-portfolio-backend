# Saman Srikantha — portfolio API

Independent Node.js 22+ / Express backend with MongoDB and Cloudinary.

```sh
npm install
cp .env.example .env
npm run dev
```

On PowerShell use `Copy-Item .env.example .env`. Fill in the backend environment settings before starting. `npm start` loads `.env` and runs without watch mode. Existing local `.env` configuration is already set up; do not overwrite it when updating the project.

## Configuration

| Variable | Purpose |
| --- | --- |
| `PORT` | API port, default `4000` |
| `MONGODB_URI` | MongoDB connection string; the application explicitly selects `art_db` |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_SECRET` | Cloudinary API secret |
| `ADMIN_USERNAME` | Admin username, default `admin` |
| `ADMIN_PASSWORD` | Admin password, 8–256 characters; a unique 16+ character password is recommended |

Keep credentials in the ignored backend `.env` or your deployment host's secret settings. Never add them to frontend `VITE_` variables. Admin access returns 503 until a valid password is configured. Sign in at your frontend's `/admin` path using these backend credentials.

## Public endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | MongoDB health check; 503 if unavailable |
| GET | `/api/portfolio` | Classes, artworks, dynamic categories, and artist photo |
| GET | `/api/classes` | Class listings |
| GET | `/api/artworks` | Gallery listings |
| GET | `/api/categories` | Gallery categories |
| POST | `/api/inquiries` | Validate and save an inquiry |

Inquiry JSON: `{ "name": "Student", "email": "student@example.com", "classId": "little-creators", "message": "I would like to learn more." }`. Omit `classId` or use an empty string for general inquiries. Success returns HTTP 201 and a reference ID. Inquiries are stored in `art_db.inquiries`; there is no public endpoint to read them. No email notification or booking confirmation is configured.

## Admin endpoints

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/admin/login` | JSON username/password; returns a session token and expiration |
| POST | `/api/admin/logout` | Revoke the current session |
| GET | `/api/admin/content` | Read gallery content and artist photo |
| POST | `/api/admin/categories` | JSON `{ "name": "Landscapes" }` |
| DELETE | `/api/admin/categories/:id` | Delete an empty category; 409 if images remain |
| POST | `/api/admin/artworks` | Multipart `image`, `title`, `medium`, `categoryId` |
| DELETE | `/api/admin/artworks/:id` | Delete the artwork and its Cloudinary asset |
| PUT | `/api/admin/artist-image` | Multipart `image`; replace the artist portrait |
| DELETE | `/api/admin/artist-image` | Remove the portrait and Cloudinary asset |

All admin endpoints except login require `Authorization: Bearer <token>`. Tokens expire after eight hours and are revoked on sign-out. Login is rate limited. Passwords are compared using scrypt and constant-time comparisons. The frontend saves the token and expiration in local storage, keeping `/admin` signed in across refreshes until expiry or sign-out. Hashed session tokens are stored in `art_db.adminSessions` with an expiration index, so sessions work across Vercel instances and restarts. Changing the admin username/password invalidates previous sessions.

Category names are unique ignoring case. The `All work` filter is reserved. Delete all images in a category before deleting the category. Public responses omit Cloudinary public IDs and MongoDB IDs. Existing illustrative Unsplash assets can be removed from the gallery; only app-uploaded Cloudinary assets are deleted from storage.

## Images and persistence

Uploads accept one JPEG, PNG, or WebP image at a time, up to 10 MB and 25 megapixels. The backend checks the file signature, decodes and re-encodes the image with Sharp, corrects orientation, strips metadata, and limits the longest edge to 2400 pixels before uploading WebP to Cloudinary's `saman-srikantha` folder. Cloudinary credentials stay server-side. Uploads are limited to 30 per admin IP per 15 minutes.

MongoDB collections: `classes`, `artworks`, `categories`, `settings`, `inquiries`, and `adminSessions`. `settings` stores the artist photo and bootstrap markers. Class and artwork starters are inserted only once into an empty collection; deleting artwork in admin does not cause it to return on restart. Existing gallery data is migrated to category records without replacing content. Manage classes directly in MongoDB or edit the starter source for a fresh database.

Replacing a portrait publishes the new image before cleaning up the old one. If old-image cleanup fails, the UI reports a warning so it can be removed in Cloudinary. Artwork deletion removes the Cloudinary asset before deleting its MongoDB record; a storage failure preserves the record for retry. Cloudinary CDN caches can take time to invalidate. MongoDB and Cloudinary are separate services, so failures use compensating cleanup rather than a cross-service transaction.

## Verification and deployment

`npm test` runs API integration tests using database/storage doubles, including authentication, category rules, upload errors, portrait replacement, and storage cleanup.

`npm run verify:storage` is an optional **live** integration check using `.env`. It creates a temporary category and image in MongoDB/Cloudinary, reads them through the public API, then deletes both. It does not alter the artist photo or submit an inquiry.

Admin sessions are shared through MongoDB. Rate limits and the media-write queue remain per instance; for strict global limits or concurrent media administration across replicas, use a shared rate-limit store and database transactions or distributed locking. Serve over HTTPS and configure Atlas network/user access. CORS allows all origins (`Access-Control-Allow-Origin: *`); admin routes still require bearer authentication. Set Express proxy trust explicitly for your provider if needed. The local server connects to MongoDB before listening. The Vercel entry initializes on the first request and reuses its application and MongoDB pool for warm requests. Manage credentials, backups and Cloudinary account limits through the respective providers.

This folder is the root of its own repository and does not depend on frontend files.



## Vercel deployment

Deploy this folder as the Vercel project root (use `.` if this repository contains only the backend; use `backend` if deploying the full workspace). `vercel.json` selects the Express framework and `app.js` default-exports the Express application. `src/server.js` remains the local `npm start` / `npm run dev` entry point. No frontend build or `dist` output directory belongs in the backend project settings.

In **Vercel → backend project → Settings → Environment Variables**, configure:

- `MONGODB_URI` (required even for public gallery requests).
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_SECRET` (for image uploads/deletion).
- `ADMIN_USERNAME`, `ADMIN_PASSWORD` (for admin login).

Apply them to Production (and Preview if using preview deployments) and **redeploy**. The local `.env` is ignored by Git and is not sent to Vercel. Use Node.js 22.x or a compatible supported version. Atlas Network Access must allow connections from the Vercel deployment; local connectivity alone does not prove this.

After deployment, check `/api/health` and `/api/portfolio`. Missing `MONGODB_URI` returns a JSON 503 with `MONGODB_URI_MISSING`; other startup failures return `API_INITIALIZATION_FAILED` and log the error type/code without credentials. Failed initialization can retry on the next request. An HTML/text `FUNCTION_INVOCATION_FAILED` response means Vercel failed before the application handled the request: check that deployment's Runtime Logs and project entry/root settings.

Vercel's default function request payload cap is 4.5 MB, including multipart overhead, so use images below about 4 MB on that configuration. The application's 10 MB upload allowance does not override the hosting limit. For the optional larger-body beta, consult Vercel's current plan/runtime requirements before enabling it: https://vercel.com/docs/errors/function_payload_too_large

Express deployment reference: https://vercel.com/docs/frameworks/backend/express
