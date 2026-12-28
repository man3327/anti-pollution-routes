# AeroRoute — Anti-Pollution Route Planner

Most map apps only care about getting you from A to B as fast as possible. **AeroRoute** helps you figure out *which route* has the cleanest air and *what time of day* is best to go—whether you are commuting, cycling, taking a morning walk, or going for a run.

---

## What It Does

- **Compares routes by air quality, not just distance**: When you search a start and destination, AeroRoute pulls multiple paths from OSRM (including wider, quieter detours under **Find long & clean scenic path**) and scores each one from `0` (cleanest) to `100` (worst).
- **Tailored for cyclists, walkers, and runners**: Scores adjust based on your activity—for example, cycling and running weigh roadside exhaust (`NO₂`, traffic congestion) and `PM2.5` more heavily than driving. You can also generate **2–15 km Clean-Air Loops** around any point for morning walks or jogs.
- **Tracks 15-minute intervals & upcoming days**: A background worker runs every 15 minutes (`*/15 * * * *`) to score saved routes using live air quality, weather, and traffic data. Newly saved routes automatically backfill the last 7 days so you immediately get a 96-slot daily breakdown and a 5-day outlook.
- **Live GPS travel & route simulation**: Turn on **Live GPS Travel** to follow your position on the map and fetch local air quality as you move, or test any route ahead of time with **Simulate Route**.
- **Auto-updating dashboard**: Open browser tabs stay in sync via Server-Sent Events (`/api/events`) whenever the 15-minute worker finishes a cycle.

---

## How It Works Under the Hood

```
React + Leaflet Client ──(JWT + SSE)──▶ Express 5 API (Helmet, Rate Limit, Zod)
                                              │
                 ┌────────────────────────────┼────────────────────────────┐
                 ▼                            ▼                            ▼
            MongoDB                   15-Min Worker Pool           External APIs
      (Users, Routes,            (Bounded Concurrency = 5,      (Open-Meteo AQI & Wx,
       96-Slot Scores)            1.1 km SpatialGridCache)       TomTom, OSRM, OSM)
```

- **Pollution Scoring (`server/src/engine/scoring.js`)**: Combines US AQI, PM2.5, PM10, and NO₂ with wind/rain dispersion and road traffic delay ratios (`travelTime / freeFlowTime`).
- **1.1 km Spatial Grid Caching (`server/src/engine/spatialCache.js`)**: Coordinates snap to `0.01°` grid cells (~1.1 km) with an LRU cache, 15-minute TTL (5 minutes for traffic), and singleflight request coalescing so nearby routes reuse cached readings instead of hammering external APIs.
- **Bounded Worker Pool (`server/src/utils/concurrency.js`)**: The 15-minute cron job processes saved routes in bounded concurrent batches (default `5`) with per-route error isolation.
- **Security & Validation**: Passwords are hashed with `bcryptjs`, sessions use signed JWTs, payloads are validated with `zod`, endpoints have tiered `express-rate-limit` rules, and GitHub Actions runs tests + lint + build on every push.

---

## Running Locally

### Prerequisites
- Node.js `>= 20.19`
- A MongoDB connection string (local MongoDB or MongoDB Atlas)

### Setup
1. **Install dependencies**
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```
2. **Create `server/.env`** (copy from `server/.env.example`):
   ```env
   PORT=5000
   NODE_ENV=development
   MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/anti_pollution_routes
   JWT_SECRET=your_random_secret_here
   TOMTOM_KEY=
   TZ_OFFSET_MIN=330
   RUN_ON_BOOT=true
   WORKER_CONCURRENCY=5
   CORS_ORIGIN=http://localhost:5173
   ```
   > `TOMTOM_KEY` is optional—without it, the app falls back cleanly to time-of-day traffic estimates.
3. **Start backend & frontend** (in two terminals):
   ```bash
   npm run dev:server
   npm run dev:client
   ```
4. **Run tests & checks**:
   ```bash
   npm test
   npm run lint
   npm run build
   ```

---

## Deploying to Render

This repo includes a `render.yaml` blueprint that builds the React app into `client/dist` and serves both the frontend and API from one Express service:

1. Push your code to GitHub.
2. Make sure your MongoDB Atlas cluster allows network access (`0.0.0.0/0`) so Render can connect.
3. On [Render](https://render.com), click **New + → Blueprint** and select this repository.
4. Enter `MONGO_URI` (and `TOMTOM_KEY` if you have one) when prompted—`JWT_SECRET` is generated automatically.
5. Click **Apply**. Render will build the client, install server production dependencies, start `npm --prefix server start`, and monitor `/api/health`.

### Docker Option
```bash
docker compose up --build -d
```
Runs MongoDB and the unified app on `http://localhost:5000`.

---

## Main API Endpoints

| Method & Endpoint | Purpose |
|---|---|
| `GET /api/health` | DB connection, scheduler status, and spatial cache stats |
| `POST /api/auth/register` \| `/login` \| `/demo` | Account creation, sign-in, and one-click demo mode |
| `GET` \| `PATCH /api/auth/me` | View or update profile & preferred activity |
| `GET /api/geocode?q=...` | Place search powered by Nominatim (English labels) |
| `GET /api/telemetry?lat=...&lng=...` | Live local AQI & score for GPS travel |
| `POST /api/discover/routes` | Score direct and longer scenic corridors between A and B |
| `POST /api/discover/loops` | Generate & rank 4 directional loops for walking, running, cycling |
| `GET` \| `POST /api/routes` | List saved routes or create one with 7-day history backfill |
| `POST /api/routes/:id/refresh` | Re-score a route on demand |
| `GET /api/routes/:id/slots` | 96-slot 15-minute daily averages + best time windows |
| `GET /api/routes/:id/forecast` \| `/summary` | Multi-day 15-minute forecast (`days=0..4`) |
| `GET /api/events` | Real-time SSE stream for 15-minute worker updates |
