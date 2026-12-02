# JS VIEW — Web & Netlify Deployment Guide

## 1. Set `OBS_SYNC_TOKEN` in Netlify
The Netlify Function `netlify/functions/obs-sync.ts` requires a secret bearer token on every `POST` request. If `OBS_SYNC_TOKEN` is not set, all `POST` requests fail with `503`.

1. Generate a strong random token:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. In your Netlify dashboard, open **Site configuration → Environment variables** and add:
   - **Key:** `OBS_SYNC_TOKEN`
   - **Value:** the generated token
3. Trigger a redeploy so the function picks up the variable.

## 2. Choose a Long, Random Room Name
There is no default room name. Generate an unguessable room ID (alphanumeric, `-`, `_`):
```bash
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

> **Important security note:** `GET /api/obs-sync?room=<room>` does **not** require `OBS_SYNC_TOKEN`, so the **room name itself is the only thing protecting read access** to your live overlay state. Always use a long, random room name and treat the overlay URL as a secret.

## 3. Configure JS VIEW (Web Mode)
1. Open the deployed web app and go to **OBS Settings**.
2. Enter your generated **OBS Sync Room ID** and the **OBS Sync Token** (matching `OBS_SYNC_TOKEN` in Netlify).
3. Copy the generated overlay URL (`https://<your-site>/#/overlay/obs?room=<your-room-id>`) and paste it into OBS Studio as a **Browser Source** (`1920×1080`).
