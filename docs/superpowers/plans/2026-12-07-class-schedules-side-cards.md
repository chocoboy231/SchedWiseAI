# Class Schedules: timetable left, cards right (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the Class Schedules page shows the timetable on the left and four cards on the right: Schedule status, How the AI did (a pie), What changed, and Excel importer.

**Architecture:**
- **What is reused:** `SchedulesPage`, `SchoolDataCard`, `UpdateSummaryLine`, `ConvergenceCard`, `PieChart` and `Modal`, which are moved and reshaped.
- **What is new:**
  - two small components, `ScheduleStatusCard` and `AiResultCard`;
  - one engine helper, `preferredDayCounts`, which the fitness and the pie share.
- **No new dependency.**

**Tech Stack:** React in `app.jsx`, compiled to `app.js` by Babel. Tailwind runs in the browser (`vendor/tailwind-3.4.17.js`), so `xl:`, `print:` and arbitrary classes work. The engine tests are plain Node.

**Spec:** `docs/superpowers/specs/2026-12-07-class-schedules-side-cards-design.md`

## Global Constraints

- **Git:** the work is on branch `worktree-class-schedules-cards`, based on main f305357. Nothing is committed, merged or pushed without the user's word.
- **Data and servers:** never touch `data\schedwiseai.db` or the server on port 8080. Browser checks use `launch-8095.js` with a temporary database.
- **Content:** only made-up sample data is used, and the Downloads folder count stays the same (189).
- **Building app.js:** it is rebuilt from `app.jsx` with `node <scratchpad>/build-app.js <worktree>`, the same Babel settings as `tools/build.html`.
- **Permissions:** the accounts.js table is unchanged. The column shows only for `seeWholeTimetable` roles; a Faculty Member's window keeps one column.

## Review Focus

1. **A workbook dropped beside the drop area:** nothing happens. The browser must not open or download it.
2. **A file that is not .xlsx dropped on the card:** a clear message appears in the card, and nothing changes.
3. **No schedule yet (first visit, sample data):** the importer card still shows on the right. "Upload school data" on the Overview brings you to it with the keyboard focus on it.
4. **Printing the Weekly Grid:** the timetable prints full width, with no cards.
5. **An approved (locked) schedule:**
   - Unlock… is in the Status card, and Full Regenerate is hidden.
   - The conflict bar says where Unlock… is.

---

### Task 1: One preferred-day count for the AI and the pie (engine.js)

**Files:** modify `engine.js` (fitness, part 3, and the exports); test in `tests/engine.test.js`.

**Interfaces:**
- **Produces:** `E.preferredDayCounts(genes, facultyById, timeSlots) -> { preferred: number, other: number }`.
  - It counts only genes whose teacher exists and whose slot exists, so removed (`facultyId -1`), unplaced (`slotId -1`) and deleted-teacher genes are skipped.
  - A gene is `preferred` when `(fac.preferredDays || []).includes(timeSlots[g.slotId].day)`.

- [ ] **Step 1: Write the failing test.** Add `test("preferredDayCounts: placed classes on their teacher's preferred days; removed and unplaced ones are skipped", …)` with this data:
  - slots `[{ id: 0, day: "Mon" }, { id: 1, day: "Tue" }]`;
  - `facultyById = { 7: { id: 7, preferredDays: ["Mon"] } }`;
  - genes `[{facultyId:7,slotId:0},{facultyId:7,slotId:1},{facultyId:-1,slotId:0},{facultyId:7,slotId:-1},{facultyId:99,slotId:0}]`.

  Expect `eq(r.preferred, 1)` and `eq(r.other, 1)`.
- [ ] **Step 2: Run it.** `node tests/engine.test.js` should FAIL, because `preferredDayCounts` is not a function.
- [ ] **Step 3: Write the code.**
  - Write `preferredDayCounts` next to `fitness`, and export it.
  - In `fitness`, replace the `prefHits` loop with `preferredDayCounts(genes, facultyById, timeSlots).preferred / (genes.length || 1)`. This is the same number as before.
- [ ] **Step 4: Run it again.** `node tests/engine.test.js` should give 81 passed: the 80 old tests, which cover the fitness, plus the new one.

### Task 2: The Excel importer as a card (app.jsx, Shell)

**Files:** modify `app.jsx`, which holds `SchoolDataCard` and the Shell state and wiring.

**Interfaces:**
- **Produces:**
  - `SchoolDataCard({ wanted, onShown, datasetKind, datasetInfo, faculty, canMakeAccounts, meId, lockedWhy, codesLost, onDownloadTemplate, onDownloadCurrent, onApply, onDownloadBackup })`. The `open` and `onToggle` props are gone.
  - `SchedulesPage` gets a new prop, `importer` (a React element, or null).
- **Consumes:** nothing new.

- [ ] **Step 1: Change the card.** The importer is no longer in a pop-up. The card shows:
  - **heading:** "Excel importer", with a small green "X" mark;
  - **the line:** "Your school's teachers, subjects and rooms, from one Excel workbook.";
  - **"Loaded now: {loaded}";**
  - **a drop area:** the existing `<label>` with the hidden file input. It reads "Drop the filled workbook (.xlsx) here" and, under it, "or click to choose it. It is checked first; nothing changes until you confirm." It turns amber while a file is dragged over it;
  - **two buttons:** "Download blank template" and "Download current data", with today's descriptions as their `title`;
  - **the busy, message and read-error lines,** as today.
- [ ] **Step 2: Read a dropped file the same way as a chosen one.** Split `onPick(e)` into `readFile(file)`, used by the input and by `onDrop`.
  - A name that does not end in `.xlsx` gets this read error: "This is not an Excel workbook (.xlsx). Save it as .xlsx in Excel, then drop it again."
  - While the card is mounted, a `useEffect` adds window `dragover` and `drop` listeners that call `preventDefault()`, so a file dropped beside the area does nothing.
- [ ] **Step 3: Move the check into a pop-up.**
  - `{check && <Modal title={"Check the result: " + fileName} wide onClose={() => { setCheck(null); setFileName(""); }}>` holds today's step-3 block: the result line, the three `UploadIssueList`s, `LockedNote` and "Replace my data with this file".
  - The "Replace your data?" Modal stays nested inside it, unchanged.
- [ ] **Step 4: Focus the card on request.**
  - In the card, `useEffect` on `wanted` does three things: `cardRef.current.scrollIntoView({ block: "nearest" })`, `inputRef.current.focus({ preventScroll: true })`, then `onShown()`.
  - In the Shell:
    - rename `schoolDataOpen` to `importerWanted`;
    - `openSchoolData` sets it true and changes page, as now;
    - the card gets `wanted={importerWanted} onShown={() => setImporterWanted(false)}`;
    - delete `setSchoolDataOpen(false)` in the upload handler;
    - `SchedulesPage` gets `onOpenSetup={() => setImporterWanted(true)}` and `importer={SA.can(role, "uploadData") ? schoolDataCard : null}`;
    - delete the separate `{onPage("schedules") && SA.can(role, "uploadData") && schoolDataCard}`.

    Settings keeps its `schoolData` card for IT staff.
- [ ] **Step 5: Check it.** Rebuild `app.js`. The build must print "built app.js" without a Babel error. The browser check is in Task 4.

### Task 3: Two columns on Class Schedules (app.jsx)

**Files:** modify `app.jsx`: `SchedulesPage`, `UpdateSummaryLine`, `ConvergenceCard` and `PieChart`, plus two new components placed just above `SchedulesPage`.

**Interfaces:**
- **Consumes:**
  - `E.preferredDayCounts` (Task 1);
  - the `importer` prop (Task 2).
- **Produces:**
  - `ScheduleStatusCard({ result, sections, faculty, department, role, generating, onGenerate, canGenerate, onApprovalDecision, onUnlock })`;
  - `AiResultCard({ result, facultyById, timeSlots })`;
  - `ConvergenceCard({ result, inWindow })`;
  - `PieChart({ slices, title, stacked })`.

- [ ] **Step 1: Write `ScheduleStatusCard`.** It takes today's status row and approval panel, minus their four tool buttons.
  - **Heading row:** "Schedule status", with Full Regenerate on the right. It shows on the same condition as today: `canBuild && canGenerate && !locked`.
  - **`ApprovalBadge`:** with who approved, when, and the comment.
  - **Chips:** Conflict-free or conflicts remaining, over maximum, unscheduled and waiting. Their counts move here from SchedulesPage.
  - **One line:** a department sees "{department} · N classes"; everyone else sees "Fitness score {x} after {n} generations".
  - **While Pending Review and `canApprove`:** the comment input, full width, then Approve and Reject side by side, then today's locking note. The `approvalComment` state moves here.
  - **When locked and `canApprove`:** Unlock….
- [ ] **Step 2: Write `AiResultCard` and change two components.**
  - **`AiResultCard`:**
    - It counts with `E.preferredDayCounts(result.genes, facultyById, timeSlots)` and returns null when the total is 0.
    - **Title:** "How the AI did".
    - **Line:** "The AI tries to put each class on a day its teacher prefers. This is where they are now."
    - **Pie:** `<PieChart stacked>`, with the slices "On the teacher's preferred days" (`#b7791f`) and "On other days" (`#94a3b8`).
    - **Button:** "See the learning curve" opens `<Modal title="How the AI improved this schedule" wide><ConvergenceCard result inWindow /></Modal>`.
  - **`ConvergenceCard`:** with `inWindow`, it drops its card box and its h3.
  - **`PieChart`:** with `stacked`, it always stacks: `flex flex-col items-center gap-3`.
- [ ] **Step 3: Make `UpdateSummaryLine` a card.**
  - Add the h3 "What changed".
  - Then the same sentence and clash warning, then the "See what changed" button. The content is in a column, not a row.
- [ ] **Step 4: Lay out `SchedulesPage`.**
  - `twoColumns = seeWhole && (!!result || !!importer)`.
  - **Order on the page:**
    1. The `RegenerationBanner` stays on top, full width.
    2. A wrapper div: `grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_18rem] gap-5 items-start print:block` when `twoColumns`, else `space-y-5`.
    3. Inside it, the left `div.min-w-0.space-y-5`.
    4. Then `<aside className="no-print space-y-5 min-w-0">`, which holds the status card, `AiResultCard`, `UpdateSummaryLine` and `importer`.
  - **Which cards show:**
    - the status card when there is a result;
    - `AiResultCard` when `!department && SA.can(role, "seeConvergence")`;
    - `UpdateSummaryLine` always (it hides itself);
    - `importer` always.
  - **The left column holds:**
    - **The tabs row:** Weekly Grid / By Faculty, with Class codes…, Schedule history (N), Export CSV and Print / Save PDF on its right. Each keeps today's condition and handler, and `HistoryWindow` stays.
    - **The key** (Online, Laboratory, and the edit hint) on its own line.
    - **Then, as today:** `CourseViewBar`, the conflict bar, the print heading, `WeeklyGridPrint`, the grid, and By Faculty.
  - **The conflict bar's locked text:** "press Unlock… in Schedule status first, then click a class outlined in red."
  - **Not `seeWhole` (a Faculty Member):** the left column starts with today's `UpdateSummary onlyFacultyId`, then `ScheduleStatusCard`, full width.
  - **No result:** the left column is today's empty state; the aside shows only `importer` (if any).
- [ ] **Step 5: Check it.** Rebuild `app.js`, then run all six suites: 81, 46, 12, 69, 10 and 139 passed. Run `tests/server.test.js` in the worktree only.

### Task 4: Browser check and documents

**Files:** modify `README.md` and `docs/TESTING_GUIDE.md`: grep for "Upload school data", "How the AI improved", "Approval Status", "Fitness score", "Unlock… above" and "See what changed", and say what the screens now show. Keep the test-case count.

- [ ] **Step 1: Start the server.** Run `node launch-8095.js <worktree> <scratchpad>` in the background, and open http://localhost:8095 in the browser pane, with `window.confirm = () => true`.
- [ ] **Step 2: Check as the Super Admin, with sample data and no schedule.**
  - The right column shows only the importer.
  - Overview → "Upload school data" lands on it, with the focus on it (Review Focus 3).
  - A `.txt` dropped on the card through a synthetic `DataTransfer` shows the message (2).
  - A drop on `document.body` has `defaultPrevented` (1).
- [ ] **Step 3: Load the sample and Generate.**
  - **Status card:** shows the score and Approve / Reject.
  - **AI card:** the pie's two counts add up to the placed classes, and its learning-curve pop-up opens.
  - **What changed card:** absent.
- [ ] **Step 4: Approve.** Unlock… shows in the card and Full Regenerate hides. The conflict bar text is the new one (5). Then Unlock.
- [ ] **Step 5: Make an update and check what changed.** Use Give classes or an approved leave with "Update affected classes". The What changed card and its pop-up must appear.
- [ ] **Step 6: Check the print layout.** Apply the page's print rules to the screen (as before) and fire `beforeprint`. The aside must be hidden and the grid full width (4).
- [ ] **Step 7: Measure the width.** Resize to 1536×864, then measure the grid box's `scrollWidth` against its `clientWidth`, and report the numbers.
- [ ] **Step 8: Check a teacher's account.** My Full Schedule must have one column, with the status card and Export / Print still there.
- [ ] **Step 9: Finish.**
  - Stop the server.
  - Check that the Downloads count is still 189.
  - Update the README and testing guide.
  - Rerun the six suites.
