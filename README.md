# The Art Room — backend

Independent Node.js 22+ / Express API.

```sh
npm install
cp .env.example .env
npm run dev
```

Set `MONGODB_URI` in `.env` before starting the server. On PowerShell use `Copy-Item .env.example .env`. `npm start` runs the server without watch mode; it loads `.env` automatically. `npm test` runs API integration checks with an injected database double, without contacting Atlas.

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/health` | Health check |
| GET | `/api/portfolio` | Classes and artwork |
| GET | `/api/classes` | Class listings |
| GET | `/api/artworks` | Gallery listings |
| POST | `/api/inquiries` | Validate and save an inquiry |

Inquiry JSON: `{ "name": "Student", "email": "student@example.com", "classId": "little-creators", "message": "I would like to learn more." }`. `classId` may be empty or omitted for general inquiries. Successful requests return HTTP 201 and a reference ID.

Classes and artwork are read from MongoDB. Edit the `classes` and `artworks` collections in `art_db` to customize live content. `src/portfolio.js` contains starter records inserted on startup when their IDs are missing; existing database records are preserved. Replace the sample images and student-work labels with real, authorized work before launch.

## Configuration and deployment

- `PORT`: server port, default 4000.
- `FRONTEND_ORIGIN`: exact allowed frontend origin, default `http://localhost:5173`; comma-separated values are supported.
- `MONGODB_URI`: MongoDB connection string, required. Store it only in the ignored backend `.env` file or your host's secret settings. The application explicitly selects `art_db`.

Inquiries are stored in the `art_db.inquiries` MongoDB collection with a UUID reference and BSON creation date. Classes and artwork use `art_db.classes` and `art_db.artworks`. The server connects and creates indexes before accepting requests; startup fails if MongoDB is unavailable. Health checks ping the database and return 503 when unavailable. There is no public inquiry-reading endpoint, email notification, admin interface, authentication or booking confirmation. Inspect inquiries securely through Atlas or a database client. Configure Atlas database user permissions and network access for your server. Use a shared rate-limit store for multiple server instances. Set proxy trust explicitly for your hosting provider if needed. Serve the API over HTTPS in production.

Includes request size limits, Helmet headers, origin configuration, input validation and a per-IP inquiry rate limit. CORS controls browser access and does not authenticate callers.

This folder is ready to be the root of its own repository. It does not depend on files outside this folder.

