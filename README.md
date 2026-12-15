# AeroRoute — Anti-Pollution Routes

Clean-air route planner and 15-minute pollution forecasting platform for **commuters**, **cyclists**, **morning walkers**, and **casual runners**.

## Key Features
- **Activity-Aware Pollution Engine**: Combines Open-Meteo Air Quality (`us_aqi`, `pm2_5`, `pm10`, `nitrogen_dioxide`), Open-Meteo Weather (`wind_speed_10m`, `precipitation`, `temperature_2m`), and TomTom Traffic delay ratios into tailored 0–100 pollution scores (lower = cleaner) for **Daily Commute**, **Cyclist**, **Morning Walk**, and **Casual Run**.
- **15-Minute Background Worker & 7-Day History**: `node-cron` runs every 15 minutes (`*/15 * * * *`) to score all routes, snaps readings to 15-minute intervals, and backfills 7 days of historical 15-min intervals on new routes.
- **Upcoming Days Forecast**: Blends historical same-weekday patterns with Open-Meteo multi-day forecasts (Today through +4 days) and renders both a trend chart and a filterable 15-minute interval schedule list.
- **Interactive Map & Live Travel Mode**: Built with Leaflet + OSRM routing. Supports place search, map pin-picking, real browser GPS tracking (`watchPosition`) that updates the map and fetches live local AQI telemetry as you travel, plus a **Simulate Route** playback mode.
- **Best Routes for Cyclists, Morning Walkers & Runners**: Compares multiple A→B corridors and generates directional **Clean-Air Loops** (2–15 km) around your current location.
- **Automated Clean-Window Email Alerts**: Sends emails via Nodemailer when the cleanest upcoming slot is approaching, with user-configurable score thresholds, preferred alert windows, and in-app notification logs.

## Local Development

1. Configure `server/.env` (see `server/.env.example` for all variables).
2. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```

## Deployment

### Option 1: Docker / Docker Compose (Includes MongoDB)
```bash
docker compose up --build -d
```
The unified app + API will listen on `http://localhost:5000` with healthcheck at `/api/health`.

### Option 2: Render (One-Click Blueprint)
Push this repository to GitHub and connect it via `render.yaml`. Set `MONGO_URI` (e.g., MongoDB Atlas) and optional `TOMTOM_KEY` / SMTP credentials in Render's environment dashboard. Express automatically serves the built React app from `client/dist`.

### Option 3: Split Frontend + Backend (Vercel + Render/Railway)
- Deploy `server/` with `npm start` and set `CORS_ORIGIN` to your frontend URL.
- Deploy `client/` with `npm run build` and set `VITE_API_URL=https://<your-api-host>/api`.
