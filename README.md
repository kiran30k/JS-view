# JS VIEW — Professional Church Presentation & Live Streaming Desktop Application

**Official Branding:** Jehovah Shammah House of Worship, Anantapuram  
**Scripture Motto:** *"THEY SAW NO MAN, SAVE JESUS ONLY." — MATTHEW 17:8*

---

## 1. Overview

**JS VIEW** is a Windows 10/11 offline-first desktop presentation and live-streaming application built with **Electron, React, TypeScript, Vite, Node.js, SQLite (`sql.js`), Tailwind CSS, and OBS WebSocket v5**.

### Three Logical Presentation Outputs
1. **Projector 1** — Main church projector (extended desktop fullscreen).
2. **Projector 2** — Second church projector (extended desktop fullscreen).
3. **OBS View** — Dedicated transparent HTML/CSS Browser Source overlay (`http://127.0.0.1:3948/overlay/obs`, configurable port).

*(The Operator Dashboard runs on the operator's primary monitor and never counts as one of the three outputs.)*

### Synchronization Modes
- **Independent Mode:** All 3 outputs can display completely different content.
- **Projector Sync Mode:** Projector 1 and Projector 2 show identical content; OBS View remains independent.
- **Full Sync Mode:** All 3 outputs show the same slide, while OBS View retains its transparent overlay styling.

---

## 2. Setup & Development Instructions

### Prerequisites
- Node.js 20+ (tested on Node v24.19.0)
- Windows 10 or Windows 11

### Install & Run
```powershell
npm install
npm run build
npm start
```

### Development Mode (Hot Reload)
```powershell
npm run dev
```

### Build Windows Installer (`.exe` NSIS)
```powershell
npm run package:win
```
The installer will be generated in `installer-out/JS-VIEW-Setup-1.0.0.exe`.

---

## 3. User Guide

### Hebron Songs of Zion
- Collections are kept strictly separate (4 seeded songbooks):
  1. *Telugu Worship Songs (తెలుగు ఆరాధన పాటలు)*
  2. *English Worship Songs*
  3. *Youth Worship Songs*
  4. *Choir & Special Songs*
- **Authorized Data Acquisition:** JS VIEW does **not** bundle fabricated or unauthorized lyrics. To request official songbook exports (JSON/CSV/Excel), contact:
  - **Hebron World:** `https://www.hebronworld.com/songs` (Contact page on `hebronworld.com`)
  - **Songs of Zion Telugu App Publisher:** Conquerors Technologies (`info@conquerorstech.net` / `info@conquerorstech.com`)
- **Import & OCR:** Use **Hebron Songs → Import & OCR** to import `.csv`, `.xlsx`, `.json`, `.txt`, `.pdf`, or scanned page images (`.png`/`.jpg` with Tesseract English+Telugu OCR). Unclear OCR items are automatically flagged as `Awaiting OCR Review`.
- **Completeness Report:** View imported counts, duplicates, missing titles, incomplete lyrics, and OCR review queues in **Hebron Songs → Completeness Report**.

### Bible Module (Telugu & English KJV)
- All 66 Old and New Testament books are pre-seeded with both English and Telugu book names.
- Note: The upstream `te_ov.json` dataset contains one Hindi (Devanagari) verse at **Amos 7:1** (`root[29].chapters[6][0]`); `Nirmala UI` / `Mangal` Devanagari fallbacks are included in the font stack rather than altering Bible text silently.
- Click **Import JSON** in the Bible module to load your authorized KJV or Telugu Bible JSON dataset into SQLite.
- Search by reference (e.g., `Matthew 17:8`) or keyword, select single or multiple verses, and customize per-output styling.

### OBS Studio Integration
1. In OBS Studio, enable **Tools → WebSocket Server Settings** (default port `4455`).
2. In JS VIEW → **OBS Settings**, enter Host (`127.0.0.1`), Port (`4455`), and Password, then click **Save & Connect**.
3. Copy the overlay URL (`http://127.0.0.1:3948/overlay/obs`) and add it in OBS as a **Browser Source** (`1920×1080`). No custom CSS is needed—background transparency is automatic.

### Web Overlay Sync (`obs-sync`)
When running the web build on Vercel, `/api/obs-sync` requires:
1. **Upstash Redis** (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` / `KV_REST_API_TOKEN`) configured in Vercel.
2. **`OBS_SYNC_TOKEN` environment variable** set in Vercel Project Settings (all `POST` requests without `Authorization: Bearer <OBS_SYNC_TOKEN>` are rejected, and bodies are limited to 64 KB of valid JSON). Never put the token in the OBS browser-source URL—`GET` requests do not require a token.
3. **Explicit Room Name (16+ characters, `[a-zA-Z0-9_-]`)**: there is no default room, and room IDs shorter than 16 characters are rejected with `400` on both `GET` and `POST`. In **OBS Settings**, click **Generate random room ID** (creates a 24-character ID) and enter the matching **Sync Token**, then use the generated `/overlay/obs?room=<room-id>` URL in OBS. If migrating from an older short room name, generate a new 24-character ID and update the `?room=` parameter in your OBS Browser Source URL (see [DEPLOY.md](DEPLOY.md)).

### Keyboard Shortcuts
- `Space` / `Right Arrow`: Next slide
- `Left Arrow`: Previous slide
- `B`: Toggle Black screen
- `Esc`: Exit fullscreen on active projector
- `Ctrl + F`: Jump to Song Search

### Backup & Restore
- Go to **Settings → Database Backup & Restore** to export or restore a full `.zip` archive of `jsview.sqlite`.
- **Automatic Backups (Desktop):** Enabled by default; creates daily and on-quit `.zip` snapshots under `<userData>/backups/` and rotates to keep the newest 7 valid backups. Use **Open Backups Folder** or click **Restore** next to any listed backup.

### Logging & Diagnostics (Desktop)
- Rotating application logs are stored under `<userData>/logs/jsview.log` (1 MB max per file, 3 rotated backups) with automatic redaction of tokens, passwords, and OBS room IDs.
- Click **Settings → Export Diagnostics** to save a `.zip` containing redacted logs and system/display metadata (never includes `jsview.sqlite` or songs).

### Display Resilience & Session Recovery
- **Monitor Change Resilience:** Disconnecting an assigned projector monitor safely moves the live window to the primary display with an in-app notice, and automatically restores it when the monitor reconnects. Use **Three-Screen Management → Identify Displays** and **Send Test Pattern** to verify screen assignments before a service.
- **Offline Bundled Fonts:** `Inter` and `Noto Sans Telugu` (SIL Open Font License 1.1) are bundled locally under `public/assets/fonts/` so the desktop app and OBS overlay require zero external font requests.
- **Session Recovery:** Active slides and queues are saved with debouncing; on restart, JS VIEW offers a non-intrusive **Restore Last Session** banner without auto-projecting onto projectors.

### Animations & Transitions
- Go to **Settings → Animations (యానిమేషన్లు)** to configure:
  - **Reduce Animations**: disables all dashboard, projector, and overlay animations (also respects the OS `prefers-reduced-motion` setting).
  - **Projector Slide Transition**: `None (Instant Cut)`, `Fade (Default)`, `Slide Up`, or `Zoom-In (Subtle)`.
  - **Transition Duration**: `100–800 ms` (applies to Projector 1, Projector 2, and the in-app preview across all sync modes; Black/Clear fades over `200 ms`, and `Esc` cuts immediately).
  - **OBS Overlay Animations**: enables or disables the slide/fade enter (`350 ms`) and fade exit (`250 ms`) transitions on the transparent OBS Browser Source overlay.
  - **Live Preview**: test the configured transition on English and Telugu sample slides before saving.

### Songbook Import & OCR Language
- In **Songs → Import & OCR** (Desktop app for PDF/OCR), choose **OCR Language**:
  - `English + Telugu` (default) for mixed-language songbooks.
  - `Telugu only` for pure Telugu songbook scans (higher accuracy on Telugu conjuncts).
- OCR-imported songs are flagged as `Awaiting OCR Review` and must be proofread before saving or projecting.

### Release Notes
- **`v1.0.0-rc7`**:
  - **Visible Save-Failure Notice:** Shows a dismissible, rate-limited (1/min) operator warning with a `Settings → Export Diagnostics` hint if database persistence fails after retries (never shown on projectors/OBS); clears automatically on the next successful save.
  - **Startup Temp Cleanup & No Production Test Hooks:** Cleans stale `jsview.sqlite*.tmp` and `last-session.json.tmp` files on startup; removed runtime `JSVIEW_ENABLE_TEST_HOOKS` from shipped builds.
- **`v1.0.0-rc6`**:
  - **Database Transaction & Backup Concurrency Fix:** Fixes a startup race where saving a song or presentation while an automatic backup was running could wedge SQLite transactions (`cannot rollback - no transaction is active`). **Affected versions:** `v1.0.0-rc4` and `v1.0.0-rc5` (and any build with automatic backups). **Action for existing users:** Back up your database first (**Settings → Export Backup** or copy `%APPDATA%\js-view\backups`), then install `v1.0.0-rc6`.
  - **Non-Blocking Retries & Snapshot Validation:** Async non-blocking rename retries, pre-snapshot delayed-write flushing, `PRAGMA integrity_check` before zipping, and startup cleanup of stale `.tmp` files.
  - **Windows Sleep/Wake Recovery & UI:** Added `powerMonitor` `resume` display topology recovery, a `Settings → Export Diagnostics` hint on display recovery notices, and a `PAUSED` badge on paused output tabs in the bottom toolbar.
- **`v1.0.0-rc5`**: Reliability & hardening release:
  - **Automatic Backups:** Daily and on-quit `.zip` backups keeping 1 newest backup per calendar day for the last 7 days plus up to 2 recent backups from the last 24 hours; async streaming compression avoids live-service stutter and scheduled backups skip when a projector or OBS overlay is live.
  - **Diagnostics Export & Logs:** Rotating redacted logs (`%APPDATA%\js-view\logs\jsview.log`) and **Export Diagnostics** `.zip` (never includes `jsview.sqlite` or songs).
  - **Display Resilience:** Hot-unplugging a projector monitor moves the window safely to the primary display and restores it automatically on reconnect; includes **Identify Displays** and **Send Test Pattern**.
  - **Bundled Offline Fonts:** Local `Inter` and `Noto Sans Telugu` (SIL OFL 1.1) with zero external font requests, plus `Nirmala UI` / `Mangal` Devanagari fallbacks for the upstream Hindi verse at **Amos 7:1** (`root[29].chapters[6][0]`) in `te_ov.json`.
  - **Session Recovery:** Atomic `<userData>/last-session.json` persistence with a non-intrusive **Restore Last Session** prompt on restart (projectors never auto-open).
  - **User Data Location:** Stored in `%APPDATA%\js-view` (copy `%APPDATA%\js-view\backups` to a USB drive regularly).
- **`v1.0.0-rc3`**: First good build of the `rc2`/`rc3` line; includes the OBS overlay script fix (`be40570`), animation tokens/runtime tests, and the Telugu-only OCR language option.
- **`v1.0.0-rc2` (superseded)**: Desktop OBS overlay at `http://127.0.0.1:3948/overlay/obs` was broken due to a template-literal regex escaping bug introduced in `d4aefd6` and fixed in `be40570`. Use `v1.0.0-rc5`.
