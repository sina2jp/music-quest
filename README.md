# Music Quest

A calm, step-by-step music learning web app for a 9-year-old who takes piano lessons and plays the recorder.

## Version 2.3: one path (Today · Review · Play)
His Home has exactly three big buttons and the same top bar (← · title · ⏱ Today chip · 🎁 tokens · ⚙ grown-ups):
- **Today** (15 min): a short Hyrule story beat (with his next piano lesson and the recital or party countdown from the
  lesson code), then 3 steps: (1) a technique warm-up — the scale from the lesson code, with a click and a timer;
  (2) one chunk of his assigned piece in the Practice Coach (tips → slow with the click → record and listen → 3 clean
  times); (3) one reading or rhythm drill — the next Learn step, up to and including its 4-of-5 check (a fail reteaches it
  another way, as before). Then **Done for today** with the tokens earned today and the family's **Next up** link
  (`FW.mountNextUp`). Today resumes where he stopped; a new local day starts a fresh one.
- **Review**: the reading/rhythm memory checks that are due (1, 3 and 7 days after a unit is learned) and songs that are
  due (his lesson pieces not played for 2 days, and songs under 3 stars not played for 3 days).
- **Play**: graded songs over MIDI or the microphone, with a **Play / Watch** toggle. Watch = the song plays itself with a
  moving cursor; it earns nothing. Play time counts toward tokens only after that day's Today is done.
- **Tokens are the only reward** (`family-wallet.js` 1.5.0, tokens only; the app's `TOKENS_ONLY` flag): no shards,
  rupees, Triforce, Market, cosmetics, Secret Treasures or Gold Skulltulas on his screens. Tokens come from learning time
  (1 per 10 minutes, up to 6 a day). The 🎁 counter opens his tokens: today's plan, a reward from the parent's list, his
  tickets. His saved shard/rupee balances and tickets are never touched (wallet 1.5 converts them once).
- **Grown-ups corner** (⚙ + PIN): Who's playing, the lesson code, the Learn units table (mastery), rewards, family sync,
  progress & privacy, and **Settings**: USB piano and microphone, sound and note names, the look (Hyrule / Starlit Grove),
  and **Recorder (school)** (off by default; when on, recorder belts and recorder songs appear in Play).
- **Archived** (unreachable from his screens; code kept behind `MQ.flags.KID_EXTRAS`, data untouched): ukulele, ocarina,
  composer, My songs, free play, the classic v1 path, bosses, practice quest and classic home, the Learn list, My Lessons
  and the 5-step practice plan screens, More, Treasure room and Market. A direct link to one of them opens Home.
- Nothing he earned or learned is lost: the same keys (`musicQuest.v1`, the lesson code, recordings); today's state is one new
  field inside his save (`todayPath`). The Grown-up player is unchanged and sees the same simplified app, everything open.

## Before v2.3
Version 2.2 added the **Grown-up player** (below) and the family modules 1.4 (`family-wallet.js` 1.4.1, `family-sync.js`
1.3.3). Version 2.1 ("Simple & clear") followed the family UI rules shared by all the family apps:

- **Home:** one big **Continue** (today's next step: Today's Practice Plan from the lesson code, then the next Learn
  step), three doors (**Learn: Read & Count**, **Play Songs**, **My Lessons**) and **More**.
- **One top bar everywhere:** ← Back · title · ⏱ Today chip (family wallet: today's learning minutes and tokens; tap for
  "My time today") · wallet · ⚙ grown-ups (PIN).
- **Every screen:** one main button, at most 5 tappable things besides the top bar, instructions of 12 words or fewer,
  icons with words, text ≥20 px, buttons ≥48 px. Lists (songs, units, pieces, More) are one uniform list in labelled groups.
- **More** holds everything else: recorder belts, free play, my songs, composer, ocarina, ukulele, the classic v1 path and
  practice quest, Check my level, USB piano/microphone setup, sound and look, My time today, Treasure and Market.
- Nothing was removed: every feature opens in at most 2 taps from Home, and every old screen name still works, also as a
  link (`index.html#more`, `#songs2`, `#recorder`, …). Progress keys and the lesson-code schema @2 are unchanged.

- **Learn: Read & Count** — short units in the order and words of the Faber Piano Adventures method (staff, clefs,
  grand staff, Guide notes, intervals, ledger lines, sharps/flats/naturals, half and whole steps, the major scale pattern,
  key signatures, his scales, dynamics, staccato/legato, ties and slurs, tempo words, fingering and thumb crossings,
  octaves, I–IV–V7) and a **Count** lane (steady beat, note and rest values, 3/4, 2/4, eighths, dotted quarter, eighth rests,
  ties). Each unit: quick check → Learn (short, visual, with sound) → Try with me → **Check** (5 clear questions, 4 to pass,
  one "why" question; a miss shows the reason) → memory checks after 1, 3 and 7 days → Mastered → a grown-up confirms (PIN).
  The Count lane uses one big tap pad (Space, a tap, or a clap into the mic): see the measure → hear it → count aloud with the
  beat lit up ("1 + 2 +") → tap → early / on time / late under each note → "Which rhythm did you hear?".
- **Play Songs (graded)** — clean sheet music engraved by the app (grand staff, beams, ties, finger numbers). Listen once,
  a count-in, then he plays his real piano or recorder. A USB piano (Web MIDI, Chrome) is graded precisely, hands together;
  otherwise the microphone hears one line (YIN pitch + onsets; for hands-together songs it grades the melody). Feedback is
  specific and kind (at most 3 points, e.g. "Measure 3: you played E — it's F (a step up)", "You rushed the rest in measure 5:
  count 3-4 before playing", "Steady beat 88% — great!"), with a colored replay strip and 1–3 stars. Steps: right hand slow →
  left hand slow → hands together slow → full tempo; Wait mode; loop a measure (3 clean in a row). A Piano/Recorder toggle shows
  the recorder songs; the recorder belt tests are graded recorder songs. Songs are public-domain melodies in original
  late-elementary arrangements (see `src/38-songs2.js`). Pieces from his lesson books are never shown as notes: they get the
  **Practice Coach** (teacher's notes as a checklist, tempo slider + click with the count, a timer, record and listen locally,
  "I played it 3 times cleanly").
- **My Lessons** — this week from the lesson code: pieces, goals, countdowns to the next lesson and the party, the teacher's tips
  ("<first name>'s tip: …"), and **Today's Practice Plan**: 5 short steps (about 15–20 minutes), each with a timer, a click,
  a done check and a self-rating.
- Every version 1 activity still works under Grown-ups → **Extras** ("Classic activities").

Learning time earns tokens through the shared `family-wallet.js` 1.3 (every 10 minutes of real learning in any family app = 1 🪙, up to 6 a day; the numbers come from the wallet's settings): Learn, rhythm, Play Songs, the practice plan, the Coach and the More activities count; Home, menus, Market and the Parent corner do not; MIDI notes and microphone activity count as input. Other rewards follow the "no farming" rule: a Learn unit pays once when it is passed (then it is graduated and
locked; a grown-up can unlock review, which pays nothing), each due memory check pays once, song stars pay only when his best
improves, a finished practice plan pays once a day, and practice minutes earn time shards by the family rule.

- Static site, no server, no tracking. Works from GitHub Pages, from a local folder (file://), and offline (service worker on http/https).
- Progress, lesson data and recordings stay in the browser (and, if connected, in the family's own Family Sync).
- No game melodies are included. Fan art inspired by The Legend of Zelda: Ocarina of Time. Not affiliated with or endorsed by Nintendo.
  A switchable original look ("Starlit Grove") uses no game names.

## Grown-up player (v2.2)
A grown-up can play every part of Music Quest as their own run, completely apart from his.
- **Who's playing?** sits at the top of the Parent corner (⚙ + PIN). On his laptop, switching to the Grown-up needs the
  family PIN (the app's own PIN when no family PIN is set); back to him is one tap. The PIN typed to open the corner
  counts for the switch for 2 minutes (held in memory only, never stored), so it is asked once; after that the
  module's PIN sheet asks again. After 30 idle minutes his laptop goes
  back to him by itself. While the Grown-up plays, the top bar shows "👤 Grown-up" and the Grown-up's own minutes.
- On a grown-up device (Family Sync role grownup) the app opens as the Grown-up; his run can be viewed there, read-only
  ("Viewing …'s run · view only"; nothing is saved).
- The Grown-up's progress is saved on this device only: `musicQuest.v1@gp`, `musicQuest.songArchive.v1@gp` and the
  IndexedDB database `musicQuest@gp`. His keys are never renamed, migrated or written by the Grown-up. Shared and unchanged:
  `musicQuest.myLessons.v1` (the lesson setup), every `familyApps.*` key, the PIN and the look.
- Grown-up play earns no shards, rupees or tokens, never counts toward his minutes, tokens, mastery, graduation, finds,
  Market or the Hub's weekly summary. Instead it has its own stats (minutes today, lessons done, units learned).
- The Grown-up starts with a placement choice (from the beginning, skip to the middle or advanced units, or Check my level);
  every Learn unit, recorder belt and song stays open for it.
- All app storage goes through one wrapper (`MQ.who` + `MQ.store` in `src/00-core.js`, built on `FamilyWallet.player`);
  the screens and rules live in `src/18-who.js`.

## Parent corner
Gear > Grown-ups (PIN). Tabs: My Lessons data, Learn units (confirm mastered units, unlock review), Rewards, Family sync,
Progress & privacy, Extras (classic activities).

### Lesson code (schema `music-quest/lessons@2`, backward compatible with `@1`)
Paste `MQ1:` + base64 of a JSON object, or the JSON itself. Everything below the pieces is optional; unknown fields are ignored.
Invented example:

```json
{
  "schema": "music-quest/lessons@2",
  "teacher": "Quill",
  "method": "Piano Adventures 3B",
  "lessonDay": "Saturday", "lessonTime": "10:15",
  "nextLessons": ["2031-03-01", "2031-03-08"],
  "partyPiece": { "title": "Carol of the Bells", "date": "2031-03-09", "name": "Spring party" },
  "teacherNotes": "Count every rest out loud.",
  "weeklyGoals": ["Crisp staccato", "Count the rests"],
  "technique": [{ "name": "D major scale", "type": "scale", "key": "D major", "targetTempo": 66, "notes": "Thumb under after finger 3." }],
  "pieces": [
    { "id": "z1", "title": "Moonlit Canoe", "key": "F major", "timeSignature": "3/4", "targetTempo": 92, "status": "learning",
      "pieceNotes": ["Lift at the commas.", "Left hand soft."], "spots": [[5, 8]] },
    { "id": "z3", "title": "Carol of the Bells", "key": "G minor", "timeSignature": "3/4", "status": "learning", "songId": "carol_bells" }
  ]
}
```

| field | v | meaning |
|---|---|---|
| `teacher` | 2 | first name only; shown as "<name>'s tip". Never stored in the app's code. |
| `method` | 2 | e.g. "Piano Adventures 3B" (shown on My Lessons) |
| `nextLessons` | 2 | lesson dates (YYYY-MM-DD); the first one today or later drives the countdown (else `lessonDay`) |
| `partyPiece` | 2 | a title or piece id (string), or `{title, pieceId, songId, date, name}`; shown first in Play Songs and as plan step 5 |
| `pieces[].pieceNotes` | 2 | the teacher's notes for that piece (≤8 short strings): tips and the Practice Coach checklist |
| `pieces[].spots` | 2 | tricky measures `[[from, to], …]` (same as `focusChunks`) |
| `pieces[].songId` | 2 | a song in the app's library (graded play); otherwise the Practice Coach is used |
| everything else | 1 | as in version 1: `lessonDay`, `lessonTime`, `teacherNotes`, `weeklyGoals`, `recital`, `technique[]`, `pieces[]` (`title`, `key`, `timeSignature`, `targetTempo`, `startTempo`, `measures`, `chunks`, `focusChunks`, `hands`, `skills`, `status`, `dueDate`, `memorize`, `teacherNotes`) |

## Family Sync (optional)
`family-sync.js` (shared, unchanged in every family app) lets a grown-up set things up once in the Family Hub on their own
laptop: lesson data (`musicQuest.myLessons.v1`), the family PIN, rewards and the look. His laptops connect once (the family
link, or the 6-character code in Parent corner > Family sync) and then share his progress (`musicQuest.v1`) and a small
weekly summary. When newer progress arrives from another laptop, the app reloads at a calm moment and never saves its cached
copy over it. Recordings never leave the laptop. Not connected = no network calls and no sync keys.
The progress key is kept small (recent 60 days in detail, older days as monthly totals, older songs in a local archive).

## Develop
`node tools/build.mjs` builds `dist/` and a single-file `preview/index.html` (plain parser-inserted inline scripts, the two
family modules minified for the preview only, no eval). Its inputs that are not in this zip (the shared kit, the extra art,
fonts and preview-sized images) can be restored from a published dist and preview with
`node tools/restore-inputs.mjs <distDir> [previewHtml] [outDir]`; then `MQ_KIT=… MQ_ART_DIR=… MQ_FONTS=… MQ_VERSION=<stamp>
node tools/build.mjs` rebuilds the dist byte-for-byte. Tests live in `tests/` (`bash tests/run-all.sh`).

## Tests (headless Chromium via playwright-core + @sparticuz/chromium)
- `node tests/path.mjs` — v2.3 at 1440×900 and 390×844: Home is exactly Today · Review · Play with the same top bar; Today end
  to end (story → warm-up → Practice Coach chunk → drill → 4-of-5 check → Done with tokens; resume after a reload; a new local
  day resets); Review (the +1 memory check appears the next local day, then back to Review; songs due); Play / Watch (Watch
  never counts; Play counts only after Today); tokens only (a pass leaves shards, rupees, the wallet key and tickets
  untouched; no Secret Treasures); every archived screen lands on Home; Recorder (school) off/on; a crawl of every control on
  every kid screen (no control reaches an archived feature; no reward or archived words) and the controls table
  (`MQ_CONTROLS_OUT`, ≤5 per screen).
- `MQ_LIVE_DIST=<v2.2 dist> node tests/migrate23.mjs` — migration from storage made by the live v2.2 (units, classic path,
  plan, minutes, a secret, shards/rupees, a pending ticket, a Grown-up copy): every old value survives, the only new field is
  `todayPath`, wallet keys and tickets are byte-identical, and the memory check that came due shows in Review.
- `MQ_DIST_BEFORE=<v2.2 dist> node tests/shots23.mjs` — before/after gallery of Home and every remaining kid screen.
- v2.3 changes to older suites (archived features only): `home21` retired (the v2.1 Home was replaced; `path.mjs` covers the new
  one); `reach` now lists the v2.3 features; `reload`, `midi`, `size`, `migrate`, `v2`, `v2mic`, `e2e` and `grownup-sync` open
  the archived classic path / free play / My songs through the test-only switch `testExtras(page)` (never reachable by him);
  `mic` turns on Recorder (school); `time13` counts MIDI minutes on the Today warm-up; `wallet`, `v2`, `midi`, `mic` and `sync` expect
  tokens only (no shards, rupees or Gold Skulltula finds; the parent's adjust request adds tokens; a reward is claimed with tokens);
  `sync` also checks that the Hub's lesson code feeds Today; `grownup` follows the archived Treasure/classic screens, tokens only
  and wallet 1.5's single View-only pill. The family modules' older suites (wallet 1.2–1.4 behaviour) run on the legacy 1.4.1
  copy (`tools/legacy-module-tests.sh`); wallet 1.5.0 is covered by its owner's suites in `vendor/family-sync/tests15`.
- `node tests/grownup.mjs` — the Grown-up player at 1440×900 and 390×844: his keys, wallet, minutes and tokens stay
  byte-identical while the Grown-up plays a unit through the normal earning path; both runs survive switching; the PIN gate
  (a wrong PIN is refused) and one tap back; placement; every unit and belt open; no rewards shown; a grown-up device opens
  as the Grown-up and his run is view-only there; the 30-minute return never saves the Grown-up's state into his keys.
- `node tests/grownup-sync.mjs` — Family Sync on the local mock of the real backend: no `@gp` key reaches the backend or the
  grown-up laptop's mirror, his cloud progress is unchanged by the Grown-up's play, and his newer progress from a second
  laptop arrives while the Grown-up keeps playing (its `@gp` copy untouched).
- `node tests/home21.mjs` — v2.1 Home (Continue + 3 doors + More), the shared top bar, Continue with and without a lesson
  code, each door, the ⚙ PIN, the ⏱ chip, and deep links / old screen names, at 1440×900 and 390×844.
- `node tests/reach.mjs` — every feature opens in at most 2 real taps from Home (both sizes).
- `node tests/topbar.mjs` — the shared top bar (← · ⏱ chip · wallet chip · ⚙) fits one row at 390 and 1440 with the busiest
  chip text: in order, no overlap, taps ≥44 px, chip text ≥16 px; the chips open Treasure and "My time today".
- `node tests/time13.mjs` — the wallet's Today chip and "My time today"; MIDI notes alone (no keyboard or mouse) keep the
  minutes counting on a learning screen, and a menu does not count.
- `MQ_DIST=<dist> node tests/screens.mjs <label>` — screenshots + controls/words metrics of every main screen (used for the
  before/after table, `tools/compare-screens.mjs`, `tools/sheets.py`).
- `node tests/v2.mjs both` — v2 at 1440×900 and 390×844: Home (Continue + 3 doors), a full Learn unit with its Check (pays once,
  then locked; a repeat pays 0), the rhythm lane (early/late per note), a graded song through a Web MIDI mock with a wrong note
  and a late note (feedback names the measure and the note), My Lessons + the 5-step plan, pieces, Practice Coach, Extras; the
  calm-screen rules on every kid screen (≤4 controls besides back/gear, text ≥20 px, targets ≥48 px, ≤2 short sentences).
- `node tests/v2mic.mjs` — microphone grading with synthetic piano audio (wrong note + late note) and a recorder song.
- `node tests/migrate.mjs` — v1.1 progress → v2 (nothing written at load; belts, songs, minutes kept; classic screens open).
- `node tests/unit.mjs` — YIN pitch on synthesized tones (±cents), rhythm tap scoring, lesson code → practice quest.
- `node tests/e2e.mjs both` — the classic path walk (Extras) with the calm-screen rules.
- `tests/rhythm.mjs`, `tests/drills.mjs`, `tests/midi.mjs`, `tests/mic.mjs`, `tests/wallet.mjs` (wallet 1.2 rules + the module's
  own tests), `tests/sw.mjs` (service worker, offline, update, /music-quest/ subpath), `tests/grove.mjs` (Starlit Grove has no game
  names), `tests/preview.mjs` (preview in a sandboxed iframe under a strict CSP), `tests/scrub.mjs` (packaging scrub),
  `tests/smoke.mjs` (file://), `tests/reload.mjs`, `tests/size.mjs` (six months of daily use incl. v2 data stays under 200 KB),
  `tests/sync.mjs` (Family Sync on a local mock of the real backend: grown-up + two kid laptops + never-connected; a Learn unit
  pays once across two laptops), `vendor/family-sync/tests/unit.mjs` and `wallet12.mjs` (the shared modules' own tests).
