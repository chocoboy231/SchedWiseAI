# Department approval for Class Schedules: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (implement it yourself, in
> order) with superpowers:test-driven-development. Steps use `- [ ]`.

**Goal:** each department's Dean or Program Chair answers Approve or Not yet for its own classes; an
approved department is locked; when all have approved the schedule is "Approved · locked".

**Spec:** `docs/superpowers/specs/2026-12-14-department-approval-design.md` (approved by the user
2026-12-14). Read it first. It wins over this plan.

**Architecture:** answers live on the current schedule (`result.signoffs`, stored by the existing
`extra` column). `departments.js` says who must answer and what is locked; one new server route writes
answers; `server/lock.js` applies today's lock to approved departments; `app.jsx` shows it.

**Tech stack:** Node 24+ with `node:sqlite`, React 18 UMD, `app.js` built from `app.jsx` with the
vendored Babel. No new libraries. No database schema change.

## Global constraints

- Work in a new worktree from **local** `main`. It must contain commit abb0ed0 (GitHub is behind).
- **No commit, merge or push until the user says so.** One commit at the end, authored chocoboy231,
  no Co-Authored-By line. Skip the skills' per-task commit steps.
- Project files are CRLF. Never `sed -i` them; use Edit.
- Never touch `data\schedwiseai.db` or the user's server on port 8080. Tests and browser checks use
  temporary databases. Stop only programs you started.
- Made-up sample data only. Never edit README. Don't start subagents unless the user asks.
- Exact texts (user-visible):
  - `DEPT_LOCKED` = "Some of these classes are approved by their department and locked. Reopen that department first (Class Schedules)."
  - "You can answer only for your own department." / "A Dean or Program Chair answers for that department." / "Only a Super Admin can reopen a department." (403)
  - "Say why it is not okay yet." / "The reason can have at most 200 characters." / "There is no schedule to answer yet." (400)
  - "Your department's classes are approved and final. Ask a Super Admin to reopen them." (403)
  - Notice "Schedule approved: every department agreed." (audience all)
  - Log lines (kind "Schedule"): "<department> approved the schedule", "<department>: Not yet — <reason>", "Reopened <department>"
- Known flaky test: "a locked schedule: a class that is not part of a declared change is refused…"
  fails about 1 run in 5 (random data). Rerun it; do not fix it here.

## Review focus

1. A program written with other capitals or spaces: still in its department, locked with it (Task 1).
2. A department whose head account is deleted or disabled: the Super Admin can answer (Tasks 1, 3).
3. A schedule approved before this change (no answers): stays locked, no list, no errors (Task 1).
4. A Dean presses Approve while a save is pending, or on an old view: nothing is lost, the newest is
   shown (Task 3 stale test, Task 4 browser check).
5. Deleting a subject of an approved department is still allowed, as on a locked schedule (Task 3).

## Task 0: set up

- [ ] Create the worktree. Check `git merge-base --is-ancestor abb0ed0 HEAD` succeeds (else
  `git merge --ff-only main`).
- [ ] Copy the spec and this plan from `C:\Users\User\Desktop\SchedWiseAI Code\docs\superpowers\` into
  the worktree (they are uncommitted in the main folder).
- [ ] Run `node tests/engine.test.js`, `accounts`, `datacheck`, `importer`, `cipher`, `server`.
  Expected: 95, 70, 14, 55, 10, 152 passed, 0 failed.

## Task 1: who must answer, and what is locked (`departments.js`)

**Files:** Modify `departments.js` (add to the `window.SchedDepartments` export). Test: `tests/accounts.test.js`
(it already loads `departments.js` and `ten-departments.js`; `TD.school()` gives `{ data, depts }`).

**Produces** (all pure; program names compared as `departments.js` already does, with `keyOf`):

```js
OTHER === "other"
approvals(data, departments, accounts)
  // -> [{ id, name, programs, hasHead, status: "approved"|"notyet"|null, by, at, comment }]
  // [] without data or a schedule. One per department with >= 1 subject, in the list's order, then
  // { id: "other", name: "Other classes" } for subjects whose program is in no department ("" counts).
  // programs: the programs, as written in the subjects, of that part.
  // hasHead: an account with SA.isScoped(role), this department, not disabled.
  // Answers come from data.result.signoffs.
approvalsFor(list, account)
  // admin: every entry, canAnswer = !hasHead. dean/chair: canAnswer = id === account.department, and
  // by/at/comment removed from every other entry. faculty: [].
lockedSubjects(list, sections)   // -> Set of subject ids in parts whose status is "approved"
keptSignoffs(before, after, departments, kind)   // -> the answers to store, or undefined
  // kind "restore": after.result.signoffs. kind "unlock": {}. No after.result: undefined.
  // Otherwise from before.result.signoffs: "approved" stays; "notyet" stays only if that part's
  // classes are the same (same subject ids, same facultyId/roomId/slotId).
```

- [ ] Write these tests, run `node tests/accounts.test.js`, see them fail (not a function):
  - "approvals: one part per department that has subjects, then Other classes; a disabled account is no head":
    ids equal `depts.map(d => d.id).concat("other")`; with one chair account for `depts[0]` and a
    disabled dean for `depts[1]`, `hasHead` is true, false; every status null; `[]` when `result` is null.
  - "approvalsFor: the Super Admin answers parts without a head, a chair sees only its own reasons, a teacher nothing": admin gets `canAnswer === !hasHead` and comments; a chair of `depts[1]` sees
    `depts[0]`'s status "notyet" with no `by`, `at`, `comment`; a faculty account gets `[]`.
  - "lockedSubjects: the subjects of approved parts, whatever the capitals and spaces": approving `depts[0]` locks exactly its
    subjects, also one whose program you rewrote as `"  bsit "`; approving "other" locks the NONE and
    the no-program subjects.
  - "keptSignoffs: approved stays, Not yet goes when its own classes change": approved survives a moved class; "notyet" survives a move in another part and
    is dropped by one in its own; "unlock" gives `{}`; "restore" gives `after`'s.
  - "a schedule approved before department answers has none and locks no department":
    `approvalStatus: "Approved"`, no `signoffs` → `lockedSubjects(...).size === 0`.
- [ ] Implement, run again. Expected: 75 passed, 0 failed.

## Task 2: damaged answers are refused (`datacheck.js`)

**Files:** Modify `datacheck.js` (the `schedule` check). Test: `tests/datacheck.test.js`.

- [ ] Test "department answers are checked": `signoffs` `{ it: { status: "approved", by: "A", at: "2026-12-14T00:00:00.000Z", comment: "" } }`
  and no `signoffs` at all give `null`; `[]`, `"x"`, `{ it: "approved" }`, `{ it: { status: "maybe" } }`,
  `{ it: { status: "approved", comment: 5 } }` are refused. See it fail.
- [ ] Implement: optional object; each value an object with `status` "approved" or "notyet" and optional
  string `by`, `at`, `comment`. Run. Expected: 15 passed, 0 failed.

## Task 3: the server

**Files:** Modify `server/lock.js`, `server/api-data.js`. Test: `tests/server.test.js` (reuse
`schoolServer()`: ten departments, a chair signed in for each, schedule "Pending Review").

**Consumes:** Tasks 1 and 2. **Produces:**

- `GET /api/data` (and `/api/live`) answer `{ data, version, approvals }`, `approvals` =
  `approvalsFor(approvals(wholeData, departmentsOf(db), DB.listAccounts(db)), account)`.
  Teacher copies lose `result.signoffs` (in `scheduleFor`); chair copies already leave it out
  (`SCHEDULE_FIELDS` in `departments.js`).
- `POST /api/signoff { department, answer: "approved"|"notyet"|"reopen", comment, version }` -> `{ version }`.
  Signed in; dean/chair or admin; `version` current (else the 409 `STALE` as for a save); a schedule
  exists; who may answer as in `approvalsFor`; while the schedule is Approved only `reopen` (admin);
  "notyet" needs a trimmed comment of at most 200. In one `DB.transaction`: set the answer (or delete
  it on reopen); if every part is "approved" set `approvalStatus: "Approved"`, `approvedAt`, `approvedBy:
  "All departments"` and add the notice (newest first, max 100); on reopen set "Pending Review" and drop
  `approvedAt`/`approvedBy`; save with `DB.saveSchoolData` (raises the version); `A.logEvent`.
- `PUT /api/data`:
  - load `before` once; `held = lockedSubjects(approvals(before, …), before.sections)` (empty without it);
  - call `checkLock(before, data, b.lock, role, held)` when the data is or was Approved **or** `held.size`;
  - then set `data.result.signoffs = keptSignoffs(before, data, departments, kind)` (remove the field when
    empty). `kind` is `b.lock.kind` only if the role may: "unlock" needs `approveSchedule`, "restore"
    needs `backup`; otherwise null.
  - answer `refresh: true` also when `approvals(...)` before and after differ, or (not a chair) the
    stored answers differ from the sent ones.
- `lock.js`, exporting `DEPT_LOCKED`:

```js
function checkLock(before, after, lock, role, held = new Set()) {   // held: subjects of approved departments
  const kind = lock && typeof lock === "object" ? lock.kind : null;
  const approver = SA.can(role, "approveSchedule"), editor = SA.can(role, "editSchedule");
  if (kind === "restore" && SA.can(role, "backup")) return null;
  const whole = !!before && E.isLocked(before.result);
  if (!whole && E.isLocked(after.result) && !approver) return NOT_APPROVER;
  if (!whole && !held.size) return null;
  if (kind === "unlock" && approver) return null;
  if (whole && !E.isLocked(after.result)) return LOCKED;
  if (!after.result) return DEPT_LOCKED;
  const changed = changedSubjects(before, after).filter(id => whole || held.has(id));
  if (!changed.length) return null;
  const declared = new Set(kind === "change" && editor && Array.isArray(lock.subjects) ? lock.subjects : []);
  if (!changed.every(id => declared.has(id))) return whole ? LOCKED : DEPT_LOCKED;
  return takenFromTeacher(before, after).some(id => whole || held.has(id)) ? NEW_TEACHER : null;
}
```

- [ ] Write these tests (helper: `answer(client, department, answer, comment)` posting with `w.version()`),
  run `node tests/server.test.js`, see them fail (404). Each name starts with "department approval: ":
  - "a chair answers its own, the Super Admin only a part without a head": it→it
    200; it→nursing 403; admin→it 403; admin→other 200; a faculty account 403.
  - "a reason for Not yet, at most 200; an old version is refused" (400, 400, 409).
  - "Approved and locked only when every part approved; Reopen brings one back": all chairs + admin
    for "other" → status "Approved", `approvedBy` "All departments", the notice; then it "notyet" → 403
    final; admin reopen it → "Pending Review", `signoffs.it` gone, others kept; chair reopen → 403.
  - "an approved department's classes cannot be moved by a save, another's can": after it approves,
    admin moving an it class (slot + 1) → 403 `DEPT_LOCKED` with `scheduleLocked: true`; its own chair
    too; a nursing class → 200; the it move declared `{ kind: "change", subjects: [id] }` → 200.
  - "the schedule cannot be removed; deleting one subject can": `result: null, scheduleHistory: []`
    → 403; deleting one it subject with its gene → 200.
  - "a save cannot make answers, and a chair's unlock does not clear them": admin sends
    `signoffs.nursing` approved → stored has none; after it approves, the nursing chair saves with
    `lock: { kind: "unlock" }` → `signoffs.it` still approved.
  - "Not yet clears when its department's classes change": nursing says notyet, the Super Admin moves a
    nursing class, `signoffs.nursing` is gone.
  - "another department's reason and name are not sent; a teacher gets no list": the it chair's GET
    has nursing "notyet" without `comment`/`by` and no `data.result.signoffs`; a teacher gets `[]`.
  - "a department whose head account is deleted is answered by the Super Admin"
    (`DB.deleteAccount`, then admin → 200).
- [ ] Implement, run `node tests/server.test.js`. Expected: 161 passed, 0 failed. Run accounts,
  datacheck, engine again: 0 failed.

## Task 4: the screens (`app.jsx`, rebuild `app.js`)

**Consumes:** `approvals` from the server, `POST /api/signoff`, `DEP.lockedSubjects`.

- [ ] Guard test in `tests/engine.test.js` (no engine change, passes at once): on
  `E.generateSyntheticData(20, 48, 12, 1)`, `runGA` with `generations: 140, popSize: 50`; then again with
  `mutableIndices` = the odd positions and `seedGenes` = the first result: the even positions are
  unchanged and `violations.total` is not higher.
- [ ] Data: keep `approvals` in state (`dataFromServer` returns `answer.approvals || []`; `applyData`
  sets it). `lockedIds = DEP.lockedSubjects(approvals, sections)`, `anyApproved = !locked && lockedIds.size > 0`,
  `dataLockedWhy = lockedWhy || (anyApproved ? "Some departments have approved their classes. Reopen or unlock first (Class Schedules)." : "")`.
- [ ] Use `dataLockedWhy` (not `lockedWhy`) for `handleApplySchoolData`, `resetDemoData`,
  `handleRestoreHistory`, `handleCreateTestConflict` and the props of `SchoolDataCard`, `SettingsPage`,
  `restoreLockedWhy`. Backup restore stays allowed. `DashboardPage` keeps `lockedWhy`.
- [ ] Hand edits: `handleEditAssignment`, `handleDeleteAssignment` and the Weekly Grid (`SchedulesPage`,
  `canEditClass`) refuse a class in `lockedIds`: "<department> approved this class. Reopen it first (Class Schedules)."
- [ ] `handleGenerate` with `anyApproved`: confirm "Departments that approved keep their classes. The
  others are built again. Continue?", then `runGA` with `mutableIndices` = positions not in `lockedIds`
  and `seedGenes` = `result.genes`, padded to `sections.length` with
  `{ facultyId: -1, roomId: -1, slotId: -1, isNew: true }`.
- [ ] `handleUpdateSchedule`: `keepOthers: locked || anyApproved`; show the changes first also when one
  touches `lockedIds`; `commitChange` declares them (`wantLock`) when `locked || anyApproved`.
  `openGive`: `{ locked: locked || anyApproved }`.
- [ ] `ScheduleStatusCard`: remove Approve, Reject, the comment box, `handleApprovalDecision` and
  `onApprovalDecision`. Show "N of M departments approved" and one row per part (name; "Approved · by,
  date", "Not yet: reason" or "Waiting"); [Approve] [Not yet] (reason box) where `canAnswer`; [Reopen]
  on approved rows for the Super Admin. No list when there are no answers and the schedule is Approved.
  `Unlock…` stays.
- [ ] `handleSignoff(department, answer, comment)`: while `dirtyRef.current || savingRef.current`, toast
  "Your last change is still being saved. Try again in a moment."; before "approved", confirm when the
  part has conflicting or waiting classes ("<n> classes of <department> still have conflicts or wait for a place.
  Approve anyway?"); `api.send("POST", "/api/signoff", { department, answer, comment, version })`
  with `versionRef.current`; then `applyData(await api.get("/api/data"))`; on an error toast
  `e.message` (on 409 reload too).
- [ ] Overview: Super Admin "Waiting for you" lists each "Not yet" with its reason and each part with
  `canAnswer` still waiting; a Dean or Program Chair's "Problems to fix" says their answer is wanted
  while their part is not approved; `ScheduleCard` text no longer says the Super Admin approves.
- [ ] Build `app.js` (write this to your scratchpad as `build-app.js`, run `node build-app.js <worktree>`):

```js
const fs = require("fs"), path = require("path"), vm = require("vm");
const dir = process.argv[2], ctx = { window: {}, document: { getElementById: () => null }, console };
ctx.self = ctx.window; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ["vendor/babel.min.js", "loader.js"]) vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx);
const Babel = ctx.Babel || ctx.window.Babel, hash = ctx.window.SchedWiseSourceHash;
const source = fs.readFileSync(path.join(dir, "app.jsx"), "utf8");
const code = Babel.transform(source, { presets: ["react"], compact: false }).code;
fs.writeFileSync(path.join(dir, "app.js"), "/* SchedWiseAI build. DO NOT EDIT: this file is app.jsx compiled by tools/build.html.\n   Built "
  + new Date().toISOString() + " with Babel " + Babel.version + ". source-hash: " + hash(source) + " */\n" + code + "\n");
console.log("built, source-hash", hash(source));
```

- [ ] Browser check on a throwaway server (scratchpad script, run through `.claude/launch.json`, port
  8095, never `data\`):

```js
const { spawn } = require("child_process"), path = require("path"), fs = require("fs"), crypto = require("crypto");
const [root, scratch] = process.argv.slice(2), dir = path.join(scratch, "ui-check");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const pass = "ui-" + crypto.randomBytes(9).toString("hex");
const child = spawn(process.execPath, [path.join(root, "server", "server.js"), "--port", "8095", "--db", path.join(dir, "t.db")], { cwd: root, stdio: ["pipe", "inherit", "inherit"] });
child.stdin.write(pass + "\n" + pass + "\n");
child.on("exit", code => process.exit(code || 0));
```

  Check, with `window.confirm = () => true`: set up the Super Admin, load the standard sample, generate,
  make one Program Chair account for Information Technology (Accounts). The chair sees every part,
  answers only theirs. After they approve: the Super Admin cannot edit an IT class, Full Regenerate
  leaves IT unmoved, Reopen works; the Super Admin approves the parts without a head → "Approved ·
  locked"; a teacher sees the final notice and no list. No console errors.
- [ ] Run all six test files. Expected: 0 failed.

## Task 5: testing guide (`docs/TESTING_GUIDE.md`)

- [ ] Update the tests that press Approve, Reject or Unlock: A5, B5, B6, B12, B13, B14, B15, B17, B18,
  B19, C8, F10, F12, I1, O7, O10, S1, S2, S5 (read each; many need only "approve" to mean every part).
  B6 (Reject) becomes "Not yet with a reason". Add tests for: a chair's Approve and Not yet; the lock on
  an approved department; Reopen.
- [ ] Update the results table's counts and total, and M1's expected numbers.
- [ ] Expected: `grep -n "Reject" docs/TESTING_GUIDE.md` finds no step that presses Reject.

## Finish

- [ ] Report what changed, the test numbers and the browser check. Ask before committing, merging into
  main and updating the online copy. Remind the user to restart the laptop server window after a merge.
