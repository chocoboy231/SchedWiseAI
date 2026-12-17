# Overview "One next step" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the Super Admin, Dean and Program Chair Overviews into proposal A: a next-step card, "At a glance" tiles, one always-open detail card, then quiet rows that open.

**Architecture:** Only `app.jsx` (then the rebuilt `app.js`) and `docs/TESTING_GUIDE.md` change, plus a few lines in `styles.css` for the step bars. The existing data helpers stay as they are. New small components sit next to `Panel` in the Overview part of `app.jsx`.

**Tech Stack:** React in `app.jsx` (Babel-compiled to `app.js`), Tailwind classes, no new dependency.

**Spec:** `docs/superpowers/specs/2026-12-17-overview-one-next-step-design.md`

## Global Constraints

- Keep the app's colours (navy `#0B1D4A`, amber), Inter and its icons. Only the layout and hierarchy change.
- The Faculty Member's Overview does not change.
- The texts and buttons of every `ScheduleCard` stage stay the same.
- No commit, merge or push without the user's word. Commits carry no Co-Authored-By line.
- `app.js` is rebuilt from `app.jsx`, never edited by hand. No top-level `const` may be shared with `engine.js`.
- Browser checks run on a throwaway trial server (port 8095, temp DB), never against `data/`.

## Review Focus

1. Every `ScheduleCard` stage (upload, generate, review, rejected, approved, needs update) still shows its own title, text and buttons in the new card.
2. A Dean or Chair with no department, or a department with no classes, still sees today's notes.
3. The Subject area filter, moved into the Workload card, still filters both the table and *Problems to fix*.
4. "Upload school data" from the Overview still opens the importer, and the sample-data banner still shows.
5. Phone width (375 px): no sideways scrolling, the tiles stack, and the buttons stay usable.

---

### Task 1: Branch and shared pieces

**Files:**
- Modify: `app.jsx` (Overview helpers near `Panel`, about line 5293)
- Modify: `styles.css` (`.ov-path`, about line 104)

**Interfaces:**
- Produces:
  - `SectionLabel({ children })`: the small grey upper-case label ("At a glance", "Also here").
  - `StatTile({ label, icon, tone, value, sub })`, where `tone` is one of `"info" | "ok" | "warn" | "bad"`. The value takes the tone's colour, except for `"info"`, which stays navy.
  - `DetailCard({ icon, title, summary, action, onAction, headerExtra, children })`: header row, thin line, body.
  - `NextStepCard({ eyebrow, steps, icon, title, text, actions, aside })`: the amber-edged hero. `steps` is optional: `[{ name, state: "done"|"now"|"later", when }]`.

- [ ] **Step 1:** create the worktree `.claude/worktrees/overview-next-step` on the new branch `worktree-overview-next-step` from `worktree-calmer-schedules` (f70e8e6). Move this plan and its spec there.
- [ ] **Step 2:** add the four components with the preview's look (`downloads/overview-proposals.html`, proposal A). Replace the `.ov-path` styles with short step bars: green done, amber now, grey later. Keep the class name so the old tests and prints still find it.
- [ ] **Step 3:** run `node tests/engine.test.js`. Expected: all pass (this test also checks for top-level name clashes).
- [ ] **Step 4:** commit "Overview: shared next-step card, tiles and detail card", after the user's word.

### Task 2: Super Admin Overview

**Files:** Modify `app.jsx` (`ScheduleCard`, `WaitingForYou`, `TeachingLoadPanel`, `NotificationsPanel`, `AdminOverview`).

**Interfaces:**
- Consumes: Task 1's components, and `Accordion({ title, icon, summary, defaultOpen })` (Class Schedules).
- Produces: `ScheduleCard` renders through `NextStepCard`, with its stage logic unchanged. `WaitingForYou`, `TeachingLoadPanel` and `NotificationsPanel` get a `bare` prop that leaves out their own box, so the same content works inside `Accordion` or `DetailCard`.

- [ ] **Step 1:** `ScheduleCard` returns a `NextStepCard`, with `steps` built from `TERM_STEPS`, `caption(k)` and `step`.
- [ ] **Step 2:** `AdminOverview` lays out the heading, the banner, the `ScheduleCard`, "At a glance" with three `StatTile`s, the Teaching load `DetailCard`, and "Also here" with two Accordions:
  - Tiles: Classes = `sections.length`, sub "for N teachers in M rooms". Conflicts = `result.violations.total`, or "—" with "no schedule yet". Near or over = `buckets["Overloaded"] + buckets["Near capacity"]`.
  - *Waiting for you* has `defaultOpen` when `issues.length + answers.length > 0`, and the count in its summary. *Notifications* has "n new" in its summary.
- [ ] **Step 3:** run `node tests/engine.test.js`. Expected: all pass.
- [ ] **Step 4:** browser check as `trialadmin`. Use Testing tools to put the schedule in each of the stages that can be reached (generate, review, approved, needs update) and compare each card's text with the old one. "See Faculty", "See answers", "Open departments", "See more…" and "Upload school data" must all still work.

### Task 3: Dean and Program Chair Overview

**Files:** Modify `app.jsx` (`ChairOverview`).

**Interfaces:**
- Consumes: Task 1's components, `Accordion`, and the `ownPart` and `conflicts` values already computed in `ChairOverview`.
- Produces: `chairNextStep({ result, ownPart, department, generating })` → `{ title, text, primary, secondary }`, a plain function that picks the state, in this order: no schedule → needs update → their part waits → they answered Not yet → approved or locked.

- [ ] **Step 1:** write `chairNextStep` with the five states and the wording from the spec.
- [ ] **Step 2:** `ChairOverview` lays out the heading (without the filter), the `NextStepCard`, three `StatTile`s (Classes, Teachers with shared, Problems = `visibleIssues.length`), the Workload `DetailCard` (the Subject area select in `headerExtra`, and Load as bar plus %), and "Also here" with *Problems to fix* (`defaultOpen` when there are problems). The no-classes note stays above the tiles.
- [ ] **Step 3:** run `node tests/engine.test.js`. Expected: all pass.
- [ ] **Step 4:** browser check as the trial Dean (`2026-9002`) and Chair (`2026-9001`): approve, say Not yet, and unlock, and check that the card follows each state. The filter must narrow both the table and the problems.

### Task 4: Guide, build and full check

**Files:** Modify `docs/TESTING_GUIDE.md` (the Overview steps near lines 319, 388–391 and 871), `app.js` (rebuilt).

- [ ] **Step 1:** update the guide for the new boxes, the moved Subject area filter, and "Waiting for you" being a row that opens.
- [ ] **Step 2:** run all six suites (engine, importer, datacheck, accounts, cipher, server). Expected: the same counts as the branch base (115/58/18/80/10/170).
- [ ] **Step 3:** rebuild `app.js` with the same Babel and hash as `tools/build.html`, and check that the build page says it is up to date.
- [ ] **Step 4:** full browser pass: all three roles, phone width 375 px, and no console errors. The teacher's Overview must be unchanged.
- [ ] **Step 5:** update the "Where the work stands" section of `AGENTS.md`, then report to the user. There is no merge or push without their word.
