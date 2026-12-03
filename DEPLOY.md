# JS VIEW — Vercel Deployment Guide

## 1. Add Upstash Redis (Persistent Overlay Sync Store)
`/api/obs-sync` stores each room's live overlay state in Upstash Redis (`obs-sync:<room>`, 24-hour TTL refreshed on every write). If Redis credentials are not set in production, `/api/obs-sync` returns `503 {"error":"storage not configured"}`.

1. Open your Vercel project (**js-view**) → **Storage** (or **Integrations → Marketplace**) and add **Upstash Redis** (or Vercel KV / Upstash Redis integration).
2. Connect it to the **Production** and **Preview** environments. This automatically provisions either:
   - `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, **or**
   - `KV_REST_API_URL` + `KV_REST_API_TOKEN` (both pairs are supported).

## 2. Set `OBS_SYNC_TOKEN` (and Optional Allowed Origin)
Every `POST /api/obs-sync` request requires `Authorization: Bearer <OBS_SYNC_TOKEN>` (max 64 KB JSON body). If `OBS_SYNC_TOKEN` is missing, `POST` fails with `503`.

1. Generate a strong random token:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. In Vercel **Project Settings → Environment Variables**, set:
   1. `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` and `KV_REST_API_TOKEN` from step 1)
   2. `OBS_SYNC_TOKEN` (the generated token, **Sensitive**, for Production & Preview)
   3. *(Optional)* `OBS_SYNC_ALLOWED_ORIGIN` (e.g. `https://js-view.vercel.app`; defaults to same-origin when omitted)
3. Redeploy so the serverless function picks up the variables.

## 3. Choose a Long, Random Room Name (16+ Characters)
There is no default room name. Room names must be **at least 16 characters** using only `[a-zA-Z0-9_-]` (shorter or empty room names are rejected with `400` on both `GET` and `POST`). Generate an unguessable room ID using the **Generate random room ID** button in **OBS Settings**, or run:
```bash
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

> **Migrating an existing short room name:** If you previously used a room name shorter than 16 characters, open **OBS Settings**, click **Generate random room ID** (creates a 24-character ID), and update the `?room=<room>` query parameter in your OBS Studio Browser Source URL.

> **Important security note:** `GET /api/obs-sync?room=<room>` is unauthenticated so OBS Browser Sources can poll without embedding secrets. The **room name itself is the only protection for read access** — always use a long, random room name and never put `OBS_SYNC_TOKEN` in the OBS browser-source URL.

## 4. Configure JS VIEW & OBS Studio
1. Open your Vercel site → **OBS Settings**.
2. Enter your **Room Name**, **Sync Token** (matching `OBS_SYNC_TOKEN`), and **Sync Endpoint URL** (default `/api/obs-sync` in web mode).
3. Copy the generated `/overlay/obs?room=<room>` URL into OBS Studio as a **Browser Source** (`1920×1080`). Add `&status=0` to hide the idle status indicator in production.
