# A new look: the Weekly Grid and the Overview — design

Date: 2026-12-03 · Branch: `worktree-feature+new-look` · Status: approved (the mock-ups, see below)

## Why

The user asked for a visual pass ("/frontend-design", then "start the proposal"). After the first mock-up their notes were: "on the weekly grid, class cards stand out a bit too much. lets tone that down. overall, i want the system to look user-friendly because most of my target users are not not IT professional". The second mock-up's grid was approved ("weekly grid looks good. use that, and make another front-end proposal for overview page"), and then the Overview proposal ("everything looks great! proceed with the front-end changes"). Both mock-ups are in `downloads\new-look-mockup\` (not in the repository): `index.html` (the look) and `overview\index.html` (the Overview).

## Decisions the user approved

| Part | What |
|---|---|
| Text | One size larger (14 px → 15 px, 12 px → 13 px); light grey text dark enough for 4.5 : 1; buttons and fields a little taller |
| Class cards | A soft tint, a 1 px border and a 4 px coloured edge on the left (yellow: laboratory, blue: online); the time in the edge's colour; the class code never broken; MOVED stays an orange outline plus the orange word |
| Grid | Light day row; a darker line where a period starts |
| Overview | Each person's Overview opens with the one thing they came to do, as a sentence with one button; number tiles become sentences; the blue banner becomes a plain heading with the date; all of today's information and buttons stay |
| Super Admin | "This term's schedule": four steps (School data, Generate, Review and approve, Keep it up to date); its yellow button is always the next step (Upload school data / Generate Schedule / Review the schedule, with Generate again beside it / none when approved / Update affected classes); a rejected schedule offers Generate again. Then "Waiting for you" (requests, problems found), Teaching load in words, Recent notifications |
| Teacher | The next class first, as a large grid card with its codes and Copy; "This week" in words (2 of 2, not 100%); "My week" in grid cards (today marked, finished classes faded; on a phone the free days fold into one line); My requests; My details |
| Dean/Program Head | The requests waiting for their decision first, with Approve and Deny; then their department's schedule, Workload by Subject Area and issues, with the subject area filter |
| IT staff | Data Health first, in a sentence; then the last AI engine run and recent activity; School data and Accounts buttons at the top |
| History window | The Restore links in view without a sideways scroll |

## Goals

1. **Readability everywhere**, from one place: `tailwind.config` in `index.html` remaps `text-sm` to 15/22 px, `text-xs` to 13/18 px, `slate-400` to #636E87 and `slate-500` to #5B6680. Text on the dark sidebar (and any other dark background) gets its own light colours, so it does not get darker.
2. **The Weekly Grid's cards** as approved, on screen and on paper, with the legend to match.
3. **The four Overviews** as approved, at laptop and phone sizes.
4. **The Schedule history window** shows Restore without a sideways scroll at 1366 px.

## Non-goals

- What each role may do, the data, the server and the scheduling engine do not change.
- The other pages keep their layout; they only get the larger and darker text and the new class cards.
- The Word video script's pictures are retaken after the user's next function changes, so they are taken once. `docs/VIDEO_SCRIPT.md` is not updated here.

## Anti-goals (a failure even if it works)

- Anything the Overview shows or does today is gone without a place to find it.
- Text on the dark sidebar, a dark button or the toast becomes harder to read.
- A class code is broken over two lines, or a card spills out of its day.
- Printing changes for the worse.

## Approaches

1. **Remap Tailwind's sizes and greys in its config, and change the grid cards and the Overview components** (chosen). One place for the whole app; the Play CDN reads `tailwind.config`; the few dark backgrounds are fixed by hand.
2. Change every class by hand: 600-odd edits, easy to miss one, the same result.
3. A stylesheet that overrides Tailwind's classes with `!important`: fights Tailwind, hard to read later.

## How

- The Overview's decisions that are not drawing go in `engine.js` (it already holds the shared text helpers), so they are tested in Node and in `tests/run.html`: `scheduleStage({ canGenerate, result })`, `dayText(when, now)` / `shortWhen(when, now)`, `loadSentence(buckets, total)`, `andList(items)`, `requestAsk(type)`.
- The class cards get classes in `styles.css` (`class-card`, `lab`, `online`, `moved`), used by the screen grid, the printed grid and the teacher's Overview.
- The Overview components are rewritten in `app.jsx`; `OverviewHero` and the number tiles go.

## Checked

On 2026-12-03, on throwaway servers with temporary databases and a headless browser (never `data\schedwiseai.db`):

- **Tests:** `node tests/engine.test.js` 76 passed (5 new, for the Overview's helpers, seen failing first), importer 45, datacheck 12, accounts 59, cipher 10, server 132: 334 passed, 0 failed. `tests/run.html`: the five browser files pass (76, 45, 12, 59, 10), no JavaScript errors; `tools/build.html`: `app.js` is up to date with `app.jsx`.
- **Readability:** every page and tab of the four roles at 1366 × 820 (37 pages, 5,151 texts): no text below 4.5 : 1 (3 : 1 large), nothing wider than its box. Before this change the same check found 198 texts too light.
- **Weekly Grid:** 48 cards on the Expanded sample: none spills out of its day or is shorter than its period, no class code on two lines, edges 4 px, colours as approved at 1366 and 390 px; a class moved by a real update has the orange outline; on paper all 48 cards keep their tints and edges.
- **Overviews:** the Super Admin's six stages reached for real (upload, generate, review, rejected, approved, update) and their buttons; the teacher at moments of a week (before a class, during it, after the week's last class, on Sunday), with no schedule, with no classes, and no longer linked; the next class on a phone's first screen; Copy says "Copied"; the Dean/Program Head's requests (Approve, then Update affected classes), the subject area filter, a department without programs; IT's Data health, last run and buttons. All at 1366 × 820 and 390 × 844, with the contrast and box checks.
- **Schedule history:** 20 versions with the widest texts: the table fits the window at 1366 and 1920 px, and all 19 Restore links are in view.
