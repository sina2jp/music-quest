# Music Quest

A calm, step-by-step music learning web app for a 9-year-old: note reading, rhythm, ear training,
keyboard, recorder belts, and a local-only "My Piano Lessons" practice track.

- Static site, no server, no tracking. Works from GitHub Pages, from a local folder (file://), and offline (service worker on http/https).
- Progress, lesson data and recordings stay in the browser on that device.
- Shared family rewards come from `family-wallet.js` (the same file in every family app).
- Input: on-screen piano, Mac keyboard (A W S E D F T G Y H U J K, Z/X = octave), Web MIDI pianos (Chrome), optional microphone pitch check.
- Songs are public-domain folk/classical melodies and original tunes. No game melodies are included.

Fan art inspired by The Legend of Zelda: Ocarina of Time. Not affiliated with or endorsed by Nintendo.
A switchable original look ("Starlit Grove") uses no game names.

## Parent corner
Gear > Grown-ups (PIN). Paste a lesson code (`MQ1:` + base64 JSON, schema `music-quest/lessons@1`) to load the
current pieces; the app builds a daily practice quest for each piece.

## Family Sync (optional)
`family-sync.js` (shared, unchanged in every family app) lets a grown-up set things up once in the Family Hub on their own
laptop: lesson data (`musicQuest.myLessons.v1`), the family PIN, rewards and the look. His laptop connects once (the family
link, or the 6-character code in Parent corner > Family sync) and then sends his progress (`musicQuest.v1`) and a small
weekly summary. Recordings never leave the laptop. Not connected = no network calls and no sync keys, exactly as before.
The progress key is kept small (recent 60 days in detail, older days as monthly totals, older songs in a local archive).

## Develop
`node tools/build.mjs` builds `dist/` and a single-file `preview/index.html`. Tests live in `tests/`.

## Tests (headless Chromium via playwright-core + @sparticuz/chromium)
- `node tests/unit.mjs` — YIN pitch detection on synthesized tones (±cents), rhythm tap scoring, lesson code → practice quest.
- `node tests/e2e.mjs both` — full walk of the path at 1440×900 and 390×844, checking the calm-screen rules on every kid screen
  (≤4 controls besides back/gear, text ≥20 px, targets ≥48 px, ≤2 short sentences, no broken images) and the wallet hooks.
- `node tests/rhythm.mjs` (simulated taps at known offsets), `tests/drills.mjs` (note-reading answers match the drawing),
  `tests/midi.mjs` (Web MIDI mock), `tests/mic.mjs` (fake microphone capture), `tests/wallet.mjs` (+ `vendor/family-wallet.test.cjs`),
  `tests/sw.mjs` (service worker, offline, update, /music-quest/ subpath), `tests/grove.mjs` (Starlit Grove has no game names),
  `tests/preview.mjs` (single-file preview in a sandboxed iframe), `tests/scrub.mjs` (packaging scrub), `tests/smoke.mjs` (file://),
  `tests/reload.mjs` (saved progress reloads), `tests/size.mjs` (six months of daily use stays under 200 KB),
  `tests/sync.mjs` (Family Sync with the real backend code on a local mock: grown-up + kid + never-connected profiles),
  `vendor/family-sync/tests/unit.mjs` (the shared module's own tests).
