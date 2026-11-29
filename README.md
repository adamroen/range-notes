# Range Notes

A personal golf training app. Log rounds, run scored drills, track club distances, and get a "practice next" plan. Everything is stored on your phone only. No backend, no accounts, no API keys.

Live: https://adamroen.github.io/range-notes/

## Put it on your iPhone (free)
1. Repo Settings -> Pages -> Build and deployment -> Source: Deploy from a branch -> `main` / `(root)` -> Save. Wait a minute or two.
2. Open https://adamroen.github.io/range-notes/ in **Safari** (not Chrome on iPhone).
3. Share -> Add to Home Screen -> Add.
4. Always open it from the home-screen icon. The home-screen app has its own storage, separate from Safari tabs.
5. Settings tab -> Export backup now and then, and save it to iCloud Drive or your PC. Data that lives only on the phone is lost if the app is removed or the phone is wiped.

## Updates
`sw.js` caches the app for offline use at the range. When any app file changes, bump `CACHE` in `sw.js` (e.g. `range-notes-v3`). The app loads from the network first (3 s timeout), so a reopen picks up new versions.

## Data compatibility
Saved data and backups use the `rangenotes.v1` format. `sanitize()` must keep accepting every older backup; top-level sections it doesn't know are kept, so an older cached copy of the app never drops newer data.

## Privacy
Never commit screenshots, videos, backups or CSV exports (see `.gitignore`). Tests use made-up data.

## Tests
`node tests/logic.test.js`
