# AeroRoute — Clean-Air Navigation & 15-Min Pollution Forecasting

AeroRoute is a full-stack clean-air route discovery and pollution forecasting platform for **commuters, cyclists, morning walkers, and casual runners**. Instead of optimizing purely for shortest distance or fastest travel time, AeroRoute evaluates real-time air quality, weather dispersion, and live road traffic to recommend cleaner corridors, scenic **"Long & Clean"** detours, and optimal 15-minute travel windows.

---

## Key Features

- **Activity-Aware Pollution Scoring (`0–100`)**: Combines Open-Meteo Air Quality (`us_aqi`, `pm2_5`, `pm10`, `nitrogen_dioxide`), Open-Meteo Weather (`wind_speed_10m`, `precipitation`, `temperature_2m`), and TomTom Traffic delay ratios with profile-specific weights for **Daily Commute**, **Cyclist**, **Morning Walk**, and **Casual Run**.
- **Long & Clean Detours + Exercise Loops**: Queries OSRM for direct paths and wider low-traffic offset corridors, ranking options by pollution reduction (`% cleaner air • +X km scenic detour`). Also generates 4-direction **2–15 km Clean-Air Loops** around any GPS coordinate or map pin.
- **15-Minute Background Worker & 7-Day History**: A scheduled `node-cron` worker (`*/15 * * * *`) scores all monitored routes on snapped 15-minute boundaries (`96` daily intervals) and auto-backfills 7 days of historical 15-minute intervals when a route is saved.
- **Multi-Day Predictive Forecasts**: Blends Open-Meteo multi-day hourly forecasts (`65%`) with historical same-weekday 15-minute slot averages (`35%`) across Today through `+4` days.
- **Live GPS Travel & Route Simulation**: Interactive Leaflet map with browser `Geolocation.watchPosition()` auto-follow, real-time local AQI telemetry as the user moves, and a route-playback simulator (`1x` / `5x` / `15x`).
- **Automated Clean-Window Email Alerts**: Sends zero-SMTP HTTPS email notifications (via **Resend** or **Brevo** API) when an upcoming low-exposure slot falls within the user's preferred time window and score threshold, backed by a 30-day TTL `NotificationLog`.
- **Real-Time Dashboard Sync (SSE)**: Streams `cycle:completed` events via Server-Sent Events (`/api/events`) so open sessions refresh automatically when the 15-minute worker completes.

---

## System Architecture & Engineering Highlights

```
┌─────────────────────────────────────────────────────────────────────────┐
│  React 19 + Vite Client (Leaflet Map, Recharts, SSE Live Sync)          │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTPS / JWT + SSE
┌────────────────────────────────────▼────────────────────────────────────┐
│  Express 5 API (Helmet, Trust Proxy, Rate Limiting, Zod Validation)     │
│  ├── Routes & Auth (/api/auth/*, /api/discover/*, /api/routes/*)        │
│  ├── SSE Event Bus (/api/events)                                        │
│  └── Scoring Engine + 1km SpatialGridCache (LRU + TTL + Singleflight)   │
└───────────┬────────────────────────┬────────────────────────┬───────────┘
            │                        │                        │
            ▼                        ▼                        ▼
   MongoDB + Mongoose      15-Min Cron Worker Pool     External APIs
   (Users, Routes,         (Bounded Concurrency = 5,   (Open-Meteo AQ/Wx,
    96-Slot Scores, TTL)    Cycle Metrics & Alerts)     TomTom, OSRM, OSM)
```

- **~1.1 km Spatial Grid Caching + Singleflight Coalescing**: Coordinates snap to `0.01°` grid cells in [spatialCache.js](server/src/engine/spatialCache.js) with bounded LRU eviction (`2000` entries), `15 min` AQI/weather TTL (`5 min` traffic TTL), concurrent request coalescing (preventing cache stampedes), exponential-backoff retries, and stale-if-error fallback. Live hit/coalesce savings are exposed at `GET /api/health`.
- **Bounded Worker Pool**: [concurrency.js](server/src/utils/concurrency.js) processes batch route scoring in [scheduler.js](server/src/workers/scheduler.js) with configurable `WORKER_CONCURRENCY` (`5` default) and per-route error isolation.
- **Hardened API Layer**: Schema validation via **Zod** ([validate.js](server/src/middleware/validate.js)), tiered IP rate limiting via **express-rate-limit** ([rateLimit.js](server/src/middleware/rateLimit.js)), security headers via **Helmet**, JWT + `bcryptjs` authentication, and **GitHub Actions CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

---

## Tech Stack

- **Frontend**: React 19, Vite, Leaflet, Recharts, Lucide Icons, Axios
- **Backend**: Node.js 22, Express 5, Mongoose 9, Zod, Helmet, express-rate-limit, node-cron, Resend/Brevo HTTPS Email API, JWT + bcryptjs
- **Database**: MongoDB (indexed time-series `Score` collection + 30-day TTL `NotificationLog`)
- **External APIs**: Open-Meteo Air Quality & Weather, TomTom Traffic Routing, OSRM, Nominatim Geocoding
- **Deployment & CI**: Render (`render.yaml`), Docker & Docker Compose, GitHub Actions

---

## API Overview

| Method & Path | Description |
|---|---|
| `GET /api/health` | Database, scheduler, spatial cache metrics, and email API status |
| `POST /api/auth/register` \| `/login` \| `/demo` | JWT auth and one-click demo explorer |
| `GET` \| `PATCH /api/auth/me` | Read/update user profile, alert threshold, and time window |
| `GET /api/geocode?q=...` | English-localized Nominatim place search |
| `GET /api/telemetry?lat=...&lng=...` | Live single-point air quality & activity score for GPS travel |
| `POST /api/discover/routes` | Compare direct and scenic "Long & Clean" corridors (`A → B`) |
| `POST /api/discover/loops` | Generate & rank 4 directional loops for walkers, runners, cyclists |
| `GET` \| `POST /api/routes` | List user routes or create a route with automatic 7-day backfill |
| `POST /api/routes/:id/refresh` | Score live conditions immediately |
| `GET /api/routes/:id/slots` | 96-slot 15-minute historical average & best time windows |
| `GET /api/routes/:id/forecast` \| `/summary` | Multi-day 15-minute forecast (`days=0..4`) & 5-day outlook |
| `GET /api/events` | SSE stream pushing `cycle:completed` updates to open clients |

---

## Local Setup

1. **Install dependencies**
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```
2. **Configure environment variables**
   Copy `server/.env.example` to `server/.env` and set:
   - `MONGO_URI` (local MongoDB or MongoDB Atlas connection string)
   - `JWT_SECRET` (strong random secret)
   - Optional: `TOMTOM_KEY`, `RESEND_API_KEY` (or `BREVO_API_KEY`), `EMAIL_FROM`
3. **Run in development**
   ```bash
   npm run dev:server
   npm run dev:client
   ```
4. **Run tests, lint & build**
   ```bash
   npm --prefix server test
   npm --prefix client run lint
   npm --prefix client run build
   ```

---

## Deploying to Render

This repository includes a production-ready [render.yaml](render.yaml) blueprint where Express serves the compiled React app from `client/dist`:

1. Push the repository to GitHub.
2. In Render, choose **New + → Blueprint** and select your repository.
3. Fill in the prompted environment variables:
   - `MONGO_URI` — your MongoDB Atlas connection string
   - `TOMTOM_KEY` *(optional)* — live road traffic delay ratios (falls back cleanly if omitted)
   - `RESEND_API_KEY` *(optional)* — single API key from [Resend](https://resend.com) for zero-SMTP HTTPS email alerts (or set `BREVO_API_KEY`)
4. Render builds the client + server (`buildCommand`), starts `npm --prefix server start`, and monitors `/api/health`.

### Docker Alternative
```bash
docker compose up --build -d
```
Runs MongoDB + the unified app on `http://localhost:5000`.
