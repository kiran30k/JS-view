# Changelog

## [1.0.0-rc7] - 2026-12-04

### Important Upgrade Warnings
- **Data-loss warning for `v1.0.0-rc4` and `v1.0.0-rc5`:** Songs or presentations saved right after launching while an automatic startup backup was running could be lost due to a SQLite transaction rollback race (`cannot rollback - no transaction is active`). **Action required:** Back up your database (**Settings → Export Backup** or copy `%APPDATA%\js-view\backups`) and install `v1.0.0-rc7`.
- **OBS overlay warning for `v1.0.0-rc2`:** The desktop OBS overlay (`http://127.0.0.1:3948/overlay/obs`) was broken in `v1.0.0-rc2` due to a template-literal regex escaping bug (introduced in `d4aefd6`, fixed in `be40570` / `v1.0.0-rc3`). Do not use `v1.0.0-rc2`.

### Added / Changed in `1.0.0-rc7`
- **Visible save-failure warning:** If database persistence fails after retries, JS VIEW now displays a dismissible, rate-limited (max once per minute) warning banner in the main operator window with a `Settings → Export Diagnostics` hint. It never appears on projector outputs or the OBS overlay, and clears automatically on the next successful save.
- **Test hooks removed from shipped builds:** Removed `JSVIEW_ENABLE_TEST_HOOKS` and `test:emitPowerResume` from `electron/main.ts` and `electron/preload.ts`.
- **Stale temp-file cleanup:** On startup, JS VIEW cleans up stray `jsview.sqlite.tmp` / `jsview.sqlite.<pid>.<seq>.tmp` files in `<userData>/data/` and `last-session.json.tmp` in `<userData>/` without touching the live database or backups.
- **Concurrent write safety (`writeEpoch`):** Tracked write epochs in `DbWrapper` so an in-flight async atomic write never clears `dirty` if a newer mutation occurs while disk I/O is yielding.
- **Installer folder cleanup:** Moved superseded installers (`1.0.0`, `rc3`, `rc4`, `rc5`, `rc6`) to `installer-old-DO-NOT-INSTALL/` (gitignored), keeping only `JS-VIEW-Setup-1.0.0-rc7.exe` in `installer-out/`.

### Known Follow-Ups for `1.0.1`
- Real-hardware testing for Windows sleep/wake display recovery and physical HDMI hot-plug/unplug with live projectors.
- *(Silent uninstall note: `Uninstall JS VIEW.exe /S` delegates cleanup to NSIS `%TEMP%\Au_.exe` asynchronously and removes all install files and shortcuts within ~16 seconds while preserving user data.)*

---

## [1.0.0-rc6] - 2026-12-03
- Fixed the SQLite transaction rollback race during concurrent startup saves and automatic backups.
- Made atomic rename retries non-blocking (`async`), added pre-snapshot delayed-write flushing, and added worker-thread `PRAGMA integrity_check` validation on backup archives.
- Added `powerMonitor` `resume` display recovery and a `PAUSED` badge on paused output tabs.

## [1.0.0-rc5] - 2026-12-02
- Reliability and hardening release: daily + on-quit automatic `.zip` backups, rotating redacted logs and diagnostics export, display disconnect/reconnect recovery, bundled offline `Inter` and `Noto Sans Telugu` fonts, and atomic `last-session.json` recovery.

## [1.0.0-rc3]
- Fixed OBS overlay script escaping (`be40570`), added animation tokens/runtime tests, and added Telugu-only OCR language mode.
