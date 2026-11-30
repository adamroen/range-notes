# Range Notes

A personal golf training app. Log rounds, run scored drills, track club distances, and get a "practice next" plan. Everything is stored on your phone only. No backend, no accounts, no API keys.

Live: https://adamroen.github.io/range-notes/

## Put it on your iPhone (free)
1. Repo Settings -> Pages -> Build and deployment -> Source: Deploy from a branch -> `main` / `(root)` -> Save. Wait a minute or two.
2. Open https://adamroen.github.io/range-notes/ in **Safari** (not Chrome on iPhone).
3. Share -> Add to Home Screen -> Add.
4. Always open it from the home-screen icon. The home-screen app has its own storage, separate from Safari tabs.
5. Settings tab -> Export backup now and then, and save it to iCloud Drive or your PC. Data that lives only on the phone is lost if the app is removed or the phone is wiped.

## Range session import
Practice tab -> Import a range session -> choose screenshots of a range app's per-club summary screen (club, shots, average yards). Include both the Flat Carry and Total Distance views to get both numbers; overlapping rows from scrolled screenshots are merged.
- Read on the phone with Tesseract.js (`vendor/tesseract/`, ~7 MB, downloaded once, then works offline). Screenshots are not stored.
- Always shows an editable review table first, with checks: shot counts vs the screen's total, carry longer than total, conflicting rows, small samples, odd gapping, duplicate imports, and the date.
- Saved as `imports` (per-club session averages). They are kept apart from single-shot distances, so they never feed medians or ranges.
- "Enter a range session by hand" is the fallback.
- Accuracy: on one real session (4 screenshots, both views), all 24 values plus date and shot total were read correctly. That is one session; more are needed before trusting a rate.

## Swing video
Swing (in the ☰ menu) -> pick a video. MediaPipe Pose (`vendor/mediapipe/`, ~24 MB, downloaded once) finds 33 body landmarks per frame on the phone. The video is never uploaded or saved; only the numbers and three stick-figure poses are kept.
- Measures only what body landmarks support: tempo (either angle), head movement (either), hip sway (face-on), spine angle change (down-the-line), lead arm bend at top (face-on, depth estimated, rough). Each says "Can't tell" with a reason when the angle is wrong, the swing isn't found, or confidence is low.
- No club face, path or contact numbers.
- Distances are in % of shoulder-to-hip length; inches shown assume a 19-inch torso, for comparing your own swings only.
- Baselines: mark good swings per club and camera angle. New swings show Usual / Different / Too noisy against them. "Too noisy" = your baseline swings vary more than a change worth acting on.
- Repeatability: "Run twice" analyzes the same video again and shows the differences (CPU, image mode, fixed 1/60 s steps, so they should be zero).
- Multi-swing videos (up to 10 min): a quick pass finds every full swing (hands over the shoulders at the top and finish), then each is measured in detail. Practice swings (downswing slower than 0.45 s) are flagged, duplicates merged. Slow motion is detected (2x/4x/8x) and converted to real time, or set by hand.
- Tempo starts when the hands have clearly left their resting spot (10% of torso length), not the first inch of takeaway, because that moment can't be pinned down from body points (rules gave 1.9-3.0 on the same swing). Ratios therefore read ~1.7-2.2, lower than the usual "3:1". Compare against your own swings.
- Real-session check (Nov 28, 6 videos, 4K 60 fps down-the-line from slightly to the side, 20 full swings): same swing analysed twice gave identical numbers. Swing-to-swing spread (which includes real variation): downswing ±0.01-0.02 s, backswing ±0.02-0.04 s, tempo ratio ±0.02-0.32, head side ±0.1-0.7 in, head height ±0.3-0.8 in, spine change ±1-2 deg. Accuracy against a reference (e.g. a launch monitor or coach's frame-by-frame) is untested.

## Updates
`sw.js` caches the app for offline use at the range. When any app file changes, bump `CACHE` in `sw.js` (e.g. `range-notes-v8`). Change a `VENDOR` cache name only when that `vendor/` library changes. The app loads from the network first (3 s timeout), so a reopen picks up new versions.

## Data compatibility
Saved data and backups use the `rangenotes.v1` format. `sanitize()` must keep accepting every older backup; top-level sections it doesn't know are kept, so an older cached copy of the app never drops newer data.

## Privacy
Never commit screenshots, videos, backups or CSV exports (see `.gitignore`). Tests use made-up data.

## Tests
`node tests/logic.test.js && node tests/import.test.js && node tests/swing.test.js`

## Look

Light theme built for reading outdoors. Sections live in the ☰ menu, which also holds Settings and the backup reminder. Fonts are Barlow and Barlow Semi Condensed (SIL Open Font License, `fonts/OFL.txt`), bundled in `fonts/` so the app works offline and loads nothing from other sites.
