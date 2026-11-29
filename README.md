# SchedWiseAI

**An Intelligent Faculty Workload Optimization and Academic Scheduling System Using Genetic Algorithm and Constraint-Based Optimization**

SchedWiseAI is a web-based prototype that builds conflict-free class schedules for a college and balances faculty teaching loads automatically. It was developed as a capstone project for **World Citi Colleges – Quezon City Campus** (BSIT).

Instead of scheduling by hand, an administrator presses **Generate Schedule**. A hybrid *constraint-based seeding + Genetic Algorithm* engine then produces a weekly timetable that respects teacher qualifications, teacher availability, room types and capacity, never gives one section (the same students) two classes at the same time, and spreads classes over the week. When something changes later, for example a teacher's leave is approved, the system can **update only the affected classes** instead of rebuilding everything.

> **Status:** working prototype for research and respondent testing. It runs entirely in the browser, with sample data or with a school's own teachers, subjects and rooms uploaded from an Excel workbook. See [Limitations](#limitations-and-known-issues).

---

## Contents

- [Try it](#try-it)
- [Features](#features)
- [User roles](#user-roles)
- [Getting started](#getting-started)
- [How the AI works](#how-the-ai-works)
- [Project structure](#project-structure)
- [Function reference](#function-reference)
- [Testing](#testing)
- [Data and privacy](#data-and-privacy)
- [Limitations and known issues](#limitations-and-known-issues)
- [Technology](#technology)
- [Authors](#authors)
- [License](#license)

---

## Try it

Once this repository is published with **GitHub Pages** (see [Getting started](#getting-started)), the app is available at:

```
https://<your-username>.github.io/<repository-name>/
```

The first time it opens, SchedWiseAI asks you to create the first **Administrator account** (full name, username and password). After that everyone signs in with their own account, and Administrators and IT staff create accounts for the others on the **Accounts** page. The first visit loads randomly generated sample data (9 faculty, 18 subjects, 6 laboratory rooms) so you can look around. A schedule is generated only from data someone put in: the school's uploaded workbook (see [Set up with your school's data](#features)), or a sample an Administrator or IT staff member loads on purpose in **Settings → Testing tools** (or with **Reset Demo Data**).

---

## Features

| Module | What it does |
|---|---|
| **AI Schedule Generation** | Builds a full Monday–Saturday timetable (9 periods of 1.5 hours a day, 7:00 AM to 8:30 PM, no classes on Sunday; classes are spread over the whole day, evening included) using constraint-based seeding and a Genetic Algorithm. The weekly grid shows the day in 30-minute rows (7:00 AM, 7:30 AM, 8:00 AM … 8:00 PM), and each class covers the three rows of its period. Times are shown on a 12-hour clock everywhere, for example "Mon 11:30 AM-1:00 PM". Shows a convergence chart for every run: the best and average score per generation, each on its own labelled scale, with a plain-language caption. |
| **Course and section schedules** (Class Schedules → Weekly Grid, Administrator and Chair) | The college has **one** timetable, because teachers and labs are shared between courses (a General Education teacher teaches IT and Nursing classes; two courses can use the same lab), so the AI schedules every course together and no two courses can book the same teacher or room at once. Above the Weekly Grid, **Course** (BSIT, BSN, …: each class's Program) and **Section** (BSN-1A, BSN-2A, … in natural order) show one course's or one section's classes, with "Showing N of M classes". **Export CSV** and **Print / Save PDF** follow the choice (`timetable-BSN-1A.csv`; the print is headed by the course or section, semester and school year). **Print section timetables** prints one page per section of the course for students: Monday to Saturday across, the nine periods down, and subject, room and teacher in each class. The choice is remembered for each account in this browser, so a Nursing chair's Class Schedules opens on Nursing. |
| **Set up with your school's data** (top of Class Schedules, Admin and IT) | Press **Upload school data** at the top of the Class Schedules page. Download a blank Excel template (an *Instructions* sheet and *Faculty*, *Subjects* and *Rooms* sheets with example rows), fill it in with Excel (or another spreadsheet program that saves `.xlsx`), and upload it. On the Faculty sheet, **Teaching time** says when each teacher teaches: Morning (7:00–11:30 AM), Afternoon or Noon (11:30 AM–4:00 PM), Evening (4:00–8:30 PM), several of them, Daytime (Morning and Afternoon), or empty for any time; the schedule never puts a teacher outside it. A workbook made before this column existed still uploads (its teachers can teach at any time). The file is checked before anything changes. **Errors** (a missing required cell, a number out of range, an unknown day or class type, a duplicate teacher) are listed by sheet, row and column and block the upload. **Warnings** (a subject area no teacher has, a lab class bigger than every lab, more units than the teachers can take, subjects from both semesters or from more than one school year) explain what will go wrong but do not block it. **Replace my data with this file** asks first and offers a backup, then replaces the faculty, subjects and rooms and clears the old schedule, its versions and the requests. **Download current data** gives everything in the same layout, to edit and upload again. Subject areas, programs, employment statuses and ranks in the forms then come from the school's data. While sample data is loaded, the Administrator and IT overviews say so and link to this card. **Generate Schedule waits for this card:** on the sample a first visit starts with, Class Schedules, Conflict Detection and the overviews show "Upload your school's workbook first" and an **Upload school data** button instead (a Department Chair is told that an Administrator or IT staff member needs to upload it). A sample loaded on purpose in Settings → Testing tools, or with Reset Demo Data, can be scheduled too, for demonstrations and the testing guide. The workbook uses the app's current time model (Monday–Saturday, nine 1.5-hour periods from 7:00 AM to 8:30 PM, one meeting per subject section). |
| **Incremental Update** | After an approved availability change or leave, a new or edited subject, or an import, **Update affected classes** moves only the classes that now break a rule. Everything else stays exactly where it was, and a "What changed" panel lists each move. *Full Regenerate* is still available. |
| **Faculty Management** | Add, edit and delete faculty with subject areas (the school's own areas, taken from the data; a new one can be added in the form), preferred days, teaching time (Morning, Afternoon and/or Evening; none ticked means any time), maximum units, employment status and academic rank (the built-in choices plus any the data already uses). Profile view, current load and workload status per person. The Faculty List has summary cards (teachers by employment status, by teaching time, overloaded, without classes) whose numbers filter the list, a search box (name or subject area), filters for subject area, teaching time, employment status and load status, and sorting by name or load; **Export CSV** exports the teachers shown. Forms say what is wrong (missing name, a number out of range, a duplicate name, subject or room) instead of silently refusing to save. |
| **Workload Management** | Load % (assigned ÷ maximum units) with a bar, comparison with the group average, summary cards (teachers per status, units vs. capacity, average load, highest-to-lowest gap), each teacher's classes on click with how many subjects they can teach, and a built-in explanation of how the status is calculated and why a load can be low. |
| **Testing tools** (Settings, Admin and IT) | Load the standard sample (9 faculty, 18 subjects, 6 labs) or an expanded multi-program sample (22 faculty including part-time, 48 subjects across BSIT, BSCS and BSIS, 10 labs), and create deliberate conflicts of eight kinds (plus teacher overload) to test conflict detection and repair. The expanded subject list is illustrative test data, not an official curriculum. |
| **Availability and Leave** | Faculty request a change of availability or a leave with a **day-and-period picker**. A message confirms the request is waiting for approval. When a chair or administrator approves it, those times are saved as the teacher's unavailable times, and if they clash with a class, an **Update affected classes** button appears right there on the Leave & Availability tab (and on Class Schedules). A class that has to move goes to the teacher's **Prefer instead** times first, then to other free times on those days, then to their preferred days. The request form warns when a chosen time cannot take the class (for example, the teacher already teaches then), and after the update the *What changed* panel says why a class missed the time asked for. An approved leave can be ended, and an approved availability change can be undone, which makes those times available again (the current schedule is left as it is; use Full Regenerate to use them). |
| **Subject Management** | Program (the programs in the data, plus BSIT, BSCS and BSIS), subject area (one of the school's areas, or **New subject area…**), school year, Major/Minor category, academic year level, semester, class type (**Online** or **Laboratory**), optional **fixed day/period** (for subjects whose time is set by another department, such as GE, PE or NSTP), and optional prerequisite with sequence checking. |
| **Room Management** | Laboratory rooms with capacity. Online classes need no room. |
| **One class at a time per section** | Always on. Classes of the same section (same program, section name, semester and school year, ignoring capitals and extra spaces) are never at the same time, online or not, so its students can attend every class. Different sections may share a time. The starting schedule also spreads each section's and each teacher's classes over the week instead of filling Monday first. |
| **Manual editing** | Click any scheduled class to change its teacher, room or time, or remove it. Conflicts are re-checked immediately. |
| **Approval workflow** | Every generated or changed schedule starts as *Pending Review*. Administrators and chairs approve or reject it with a comment. |
| **Conflict Detection** | Reports nine constraint categories: teacher double-booking, room double-booking, section double-booking (one section with two classes at once), unqualified teacher, teacher unavailable (including a class outside the teacher's teaching time), room-type mismatch, fixed time not respected, room capacity, and subjects that cannot be scheduled at all (no qualified teacher, or no lab big enough), which it lists with what to change. Overload is shown separately on the Workload, Faculty and Departments pages (see Limitations). |
| **Departments** | Each subject area in the data (every teacher's and every subject's) is treated as a department, with summary cards, teaching load %, overload and conflict counts, expandable workload charts, and an *Issues Requiring Attention* list. |
| **Reports** | Faculty Teaching Load, Room Utilization (with room × day heatmap), Department Summary, and Conflict Report. Every report exports to CSV; everything can be printed or saved as PDF. |
| **Schedule History** | Keeps up to 20 versions (full and update) with a fitness comparison chart. Any version can be restored. |
| **Search** | The search box in the top bar finds faculty, subjects and rooms as you type and opens the one you pick (keyboard: arrows, Enter, Esc). A Faculty Member searches their own classes. |
| **Notifications** | Bell icon with unread count for schedule, approval, request, import and upload events. Notifications are personal: a Faculty Member sees only schedule news (a new, updated, approved or restored schedule) and the notifications about their own requests, never another teacher's; data uploads, imports and testing tools stay with the Administrator, Chair and IT staff. Each person has their own unread marks, so reading a notification or pressing *Mark all read* changes nobody else's count. When the school's data is replaced (an uploaded workbook or a sample), earlier notifications stay with the staff only, because the new teachers can get the old teachers' id numbers. |
| **Sign-in and accounts** | Everyone signs in with their own username and password, and the account decides the role; there is no role switch. The first visit creates the first Administrator. Administrators and IT staff add accounts (a Faculty Member account is linked to one teacher by name), edit them, reset forgotten passwords, turn accounts off or on, and delete them; only an Administrator can add an Administrator or change an Administrator's account. A new or reset password is temporary: the person chooses their own at the next sign-in. There is always at least one active Administrator, and nobody can delete, turn off or change the role of their own account. Anyone can change their own password in Settings. Passwords are stored only as salted PBKDF2-SHA256 hashes; closing the browser signs the person out. Account changes appear in the IT overview's *Recent Activity*. |
| **Security** | **Sign-in lockout:** five wrong passwords or two-step codes in a row lock that username for 5 minutes, even for the right password. Usernames that do not exist are locked the same way, so the screen still reveals nothing about which usernames exist, and five wrong current passwords in Settings sign the person out with the same lock. **Idle sign-out:** after 14 minutes with no mouse, keyboard, touch or scrolling, a *Still there?* box counts down the last minute with **Stay signed in**; at 15 minutes the app signs out and the sign-in screen says why (also when the tab was hidden or the computer asleep). **Two-step sign-in (optional, Settings → Your account):** after the password, a 6-digit code from an authenticator app on the person's phone (Google Authenticator, Microsoft Authenticator or similar; the standard time-based codes of RFC 6238, which work offline). Turning it on first asks for the password (so someone at a computer left signed in cannot tie the account to their own phone), then shows a QR code to scan with the app (and the same key as 32 letters, to type instead), and saves nothing until a code from the app is typed; turning it off needs the password too; each code works only once. For a lost phone, an Administrator or IT staff member presses **Turn off two-step** on the Accounts page (IT not for Administrators). **Security log (Accounts page, Administrator and IT):** sign-ins, failed sign-ins and why, lockouts, sign-outs (by hand or idle), password changes and resets, two-step on and off, account changes, schedule approvals and rejections, request decisions, uploads, samples, and backups downloaded or restored, each with when, who and details; filter by kind, search, **Export CSV**. It is kept apart from the school's data (the newest 500 entries), so Reset Demo Data, uploads and restored backups do not erase it. A username that does not exist is not written down anywhere, because it may be a password typed into the wrong box. |
| **Role-specific Overview pages** | A different landing page for each role showing what that role acts on. A faculty member's Overview shows **Today** (that day's classes marked Done, Now or Later, and the class in progress or the next class with its day, time and room) and **My details** (subject areas, maximum units, employment, preferred days, teaching time and unavailable times, with a button to request an availability change). |
| **Bulk CSV import/export** | Faculty, subjects and rooms. Each import page has a built-in example template. Exported text that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, so Excel or Google Sheets shows it as text instead of running it as a formula. |
| **Backup and restore** (Settings, Admin and IT) | Download all data (faculty, subjects, rooms, schedule, history, requests) as one `.json` file and restore it later, in the same or another browser. **Every backup is locked with a password** (at least 8 characters, typed twice) because it holds personal information and leaves the computer: the file is encrypted with AES-256, with a key made from the password by PBKDF2-SHA256 (600,000 rounds), and an integrity check (HMAC-SHA256) catches a wrong password or any change to the file before anything is decrypted. Nothing in the file is readable without the password, and a forgotten backup password cannot be recovered. Restoring asks for the password; backups made before this change (not locked) still restore, and the confirmation says they are not protected. A restore file is fully checked first (every entry and every displayed field), and nothing changes unless it is valid and you confirm. If saved data is ever damaged anyway, the app shows a recovery screen (download the saved data, or reset) instead of a blank page. Who is signed in is not part of a backup. |
| **Privacy notice** (Data Privacy Act of 2012, RA 10173) | A plain-language notice says what SchedWiseAI keeps about teachers and account holders (and what it does not: no contact details, ID numbers or health information), why, where it is kept, who can see it, how long it is kept, how it is protected, and people's rights (to be informed, to access, to object, to correct, to erase or block, to data portability, to damages, and to complain to the National Privacy Commission). It is linked from the set-up screen, the sign-in screen and Settings. The first Administrator must accept it before creating the account (who and when is recorded, and logged). An Administrator names the school's **Data Protection Officer** (name and contact) in Settings, and the notice shows them. The request form's **Reason** field asks people not to write health or other sensitive details. |
| **Mobile-friendly** | Collapsible sidebar and scrolling tables and pop-ups on phones. |

---

## User roles

There are four roles, matching the study's respondent groups. Each person's account decides their role, and each role sees only what its work needs. All of the rules are in **one permission table** (`PERMISSIONS` in `accounts.js`); the sidebar, every page and every button ask it (`canSeePage`, `can`), and the automated tests check it. The Administrator runs the academic side and is the only role that manages Administrator accounts. The Department Chair does the academic work. A Faculty Member sees their own teaching. IT staff run the system: accounts, the school's data file, backups and testing tools, not the timetable or people's records.

| Page / action | Academic Administrator | Department Chair | Faculty Member | IT Professional / Staff |
|---|:-:|:-:|:-:|:-:|
| Overview (role-specific) | ✅ | ✅ | ✅ | ✅ (system health only) |
| Faculty, Workload, Subjects, Rooms | ✅ | ✅ | – | – |
| Class Schedules (view) | ✅ | ✅ | own classes only (grid, Export CSV, "What changed") | – |
| Course and section view; print section timetables | ✅ | ✅ | – | – |
| Generate / Update / edit schedule | ✅ | ✅ | – | – |
| **Approve / reject a schedule** | ✅ | ✅ | – | – |
| Approve / deny leave and availability requests | ✅ | ✅ | – | – |
| Submit an availability change or leave | on behalf of anyone | on behalf of anyone | own only | – |
| Schedule History, Conflict Detection, Reports | ✅ | ✅ | – | – |
| Departments | ✅ | – | – | – |
| Search box | faculty, subjects, rooms | faculty, subjects, rooms | own classes | – |
| Set up with your school's data (upload a workbook) | ✅ (on Class Schedules) | – | – | ✅ (Settings → School data) |
| Settings: backup and restore, sample data; Reset Demo Data | ✅ | – | – | ✅ |
| Settings: create test conflicts | ✅ | – | – | – |
| Accounts: add, edit, reset passwords, turn off or on, delete | ✅ | – | – | ✅ except Administrator accounts |
| Accounts: turn off someone's two-step sign-in (lost phone) | ✅ | – | – | ✅ except Administrator accounts |
| Accounts: security log (filter, search, Export CSV) | ✅ | – | – | ✅ |
| Give the Administrator role | ✅ | – | – | – |
| Settings: change your own password; turn your two-step sign-in on or off | ✅ | ✅ | ✅ | ✅ |
| Privacy notice (read it; also on the sign-in screen) | ✅ | ✅ | ✅ | ✅ |
| Settings: name the Data Protection Officer in the privacy notice | ✅ | – | – | – |
| Notifications (bell) | all | all | schedule news and own requests | schedule news and data notices, never a teacher's request |

---

## Getting started

### Requirements

- A modern browser (Chrome, Edge, Firefox or Safari)
- **No internet needed to run the app** once it is being served: React, Babel, Tailwind CSS, SheetJS (for Excel files), qrcode-generator (for the two-step sign-in QR code) and the Inter font are stored in the `vendor/` folder
- To run `npx serve` or the Node test commands: [Node.js](https://nodejs.org) 16 or newer, 19 or newer for the accounts tests *(optional)*

### Option A: publish with GitHub Pages (recommended)

1. Push this repository to GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, select branch `main` and folder `/ (root)`, then **Save**.
4. After a minute the site is live at `https://<your-username>.github.io/<repository-name>/`.

### Option B: run locally

The app must be **served over HTTP**. Opening `index.html` by double-clicking usually fails, because the browser blocks the separate interface files from loading.

```bash
# from the repository folder (needs Node.js)
npx serve
```

Then open the address it prints. Without Node.js, use the **Live Server** extension in VS Code, or copy the folder into XAMPP's `htdocs` folder (Apache serves the files as they are).

### First use

1. The first time, create the **Administrator account** (full name, username, password of at least 8 characters). Read the privacy notice and tick the box to accept it; then you are signed in. In **Settings → Privacy notice**, enter the school's Data Protection Officer, whom the notice names.
2. Open **Accounts** and press **Add account** for each other person: their name, a username, their role and a temporary password (**Suggest** makes one). For a *Faculty Member*, also choose their teacher from the Faculty list. Give each person their username and temporary password; they choose their own password the first time they sign in. Add a second Administrator or IT account too, so a forgotten password can always be reset.
3. Put in the data to schedule: upload the school's workbook (step 5), or, to try the app first, load a sample in **Settings → Testing tools**. Then open **Class Schedules → Generate Schedule**. The sample a first visit shows is only for looking around: until a workbook or a chosen sample is in, **Generate Schedule** is replaced by **Upload school data**.
4. To start over with sample data, an Administrator or IT user can use **Reset Demo Data** in the sidebar (other roles do not see it). A sample loaded this way can be scheduled. Accounts are not affected.
5. To use a school's real data, an Administrator or IT user opens **Class Schedules** and presses **Upload school data** in the *Set up with your school's data* card at the top. They download the blank template, fill it in, upload it, and then press **Generate Schedule** right below. The *Instructions* sheet in the template explains every column.

> **Tip:** ask everyone, at least the Administrator and IT staff, to turn on **two-step sign-in** in **Settings → Your account**. It needs an authenticator app on their phone (Google Authenticator, Microsoft Authenticator or similar).

> **Tip:** a teacher's account follows the teacher by name. After uploading a school's data or resetting to sample data, check **Accounts**: a teacher account whose teacher is no longer in the Faculty list says *Not linked*, and that person sees no schedule until you edit the account and choose their teacher.

---

## How the AI works

*The first step builds a starting schedule with a greedy method that respects the rules wherever it can. The Genetic Algorithm then improves a whole group of candidate schedules. Step-by-step flowcharts of full generation, scoring and the incremental update are in [`docs/FLOWCHART.md`](docs/FLOWCHART.md).*

### Representation

A schedule is a list of **genes**, one per subject section. Each gene is `{ facultyId, roomId, slotId }`. A `roomId` of `-2` means an online class (no room), and `-1` means "not assigned".

### Hard rules (any violation makes a schedule invalid)

- A teacher can only teach subjects matching their specializations
- A teacher cannot be in two places at once, and not during their unavailable times
- A teacher teaches only in their teaching time: Morning (P1–P3, 7:00–11:30 AM), Afternoon (P4–P6, 11:30 AM–4:00 PM) and/or Evening (P7–P9, 4:00–8:30 PM); none listed means any time
- A room cannot host two classes at once (online classes share no room)
- A section cannot have two classes at once, online or not (a section = the same program, section name, semester and school year)
- Laboratory classes need a laboratory room with enough seats
- A subject with a **fixed day/period** must be scheduled exactly then
- Every subject must be placeable at all: at least one qualified teacher and, for a laboratory class, a lab big enough. If not, the schedule is reported as having a conflict, and Conflict Detection names the subject and what to change

### Full generation (`runGA`)

1. **Seed**: one schedule built greedily. Each subject goes to the qualified teacher with the most room left under their maximum units (least loaded first; teachers it would take over their maximum come last). Of the times when that teacher is free and available, the section has no other class and a suitable room is free, it takes the one that spreads the week and the day best: a day the teacher prefers, then the day the section has the fewest classes on, then the day the teacher has the fewest classes on, then the period of the day (P1 to P9) with the fewest classes so far, then the time with the fewest classes, then the earliest.
2. **Population**: the seed plus 49 random schedules.
3. **Evolve** for up to 140 generations: keep the best 10% (*elitism*), pick parents by 4-way *tournament*, join them with *single-point crossover*, then *mutate* (starts at 8% per gene and shrinks over time).
4. **Stop early** once the best score has not changed for 20 generations and the best schedule breaks no hard rule (a subject that cannot be placed at all does not block stopping, since no schedule can fix it).

### Scoring (`fitness`), higher is better

| Term | Weight |
|---|---|
| Each hard-rule violation | −1000 |
| Each unit a teacher is given above their maximum | −300 per unit |
| Variance of teaching units between teachers | −2 × variance |
| Share of classes on the teacher's preferred days | +50 × share |
| Share of classes in times a teacher asked for in an approved "prefer instead" request (0 if nobody has) | +60 × share |
| Average empty seats per class (online classes count as 0) | −0.5 × average |

Because 1000 is far larger than every other term, the algorithm always prefers a conflict-free schedule first and only then optimizes fairness and preferences. A unit over a teacher's maximum (300) costs more than all the preferences together, so a teacher only goes over their maximum when the subject's other teachers have no room left.

### Incremental update (`repairSchedule`)

1. Find the classes that now break a rule (`findConflictingIndices`). If none, nothing changes.
2. **Freeze** every other class.
3. Re-place each affected class greedily, keeping the same teacher and room whenever possible. Times are tried in this order: the class's own time if it is still allowed (for example when only its room was removed), the times the teacher asked for in an approved *Prefer instead* request, other times on those days, the teacher's preferred days, then any other time (ties in week order). A spot is free when the teacher, the room and the section all have nothing else then. If no free spot exists, move the classes blocking the best option (up to three: the teacher's, the room's and the section's) to free spots of their own, and undo if that fails.
4. Run a small Genetic Algorithm on **only** those classes, with a *stability penalty* that prefers the smallest change and a *placement score* (120 for each step of the order above, for a class that keeps its teacher), so the polish keeps that order. (Before, it could move a class asked onto Wednesday back to Monday, a preferred day that comes first in the week.)

In one check on 40 generated sample datasets (955 classes in total), where one teacher blocked a whole day, 77 classes had to move. The update moved exactly those 77 and respected the request in all 40 datasets, whereas a full regeneration moved 819 classes. Exact numbers vary from run to run because the algorithm is random.

---

## Project structure

```
schedwiseai/
├── index.html              Entry page: loads libraries, engine.js, importer.js, accounts.js, then loader.js
├── engine.js               The scheduling engine (Genetic Algorithm, rule checker, update logic)
├── importer.js             Reads and checks a school data workbook, and writes the template (no libraries)
├── accounts.js             Sign-in accounts: rules, password hashing (PBKDF2-SHA256), two-step codes, lockout, security log (no libraries)
├── cipher.js               Locks backup files with a password: AES-256, HMAC-SHA256, base64 (no libraries; needs accounts.js)
├── app.jsx                 The user interface (React): all pages, forms and state. EDIT THIS ONE.
├── app.js                  app.jsx compiled to plain JavaScript by tools/build.html (do not edit)
├── loader.js               Starts the interface: app.js if it is up to date, otherwise compiles app.jsx
├── styles.css              Global styles, colours and print rules
├── vendor/                 Third-party libraries and the Inter font, stored locally so the app works offline
│   ├── xlsx.full.min.js    SheetJS, reads and writes Excel files; loaded only when the school-data card needs it
│   └── qrcode.min.js       qrcode-generator, draws the two-step sign-in QR code; loaded only when two-step is being turned on
├── tools/
│   └── build.html          Rebuilds app.js after app.jsx changes (runs in a browser, no Node.js needed)
├── tests/
│   ├── engine.test.js      Automated tests for the engine (Node.js or browser, no libraries)
│   ├── importer.test.js    Automated tests for importer.js (Node.js or browser, no libraries)
│   ├── accounts.test.js    Automated tests for accounts.js (Node.js 19+ or browser, no libraries)
│   ├── cipher.test.js      Automated tests for cipher.js (Node.js 19+ or browser, no libraries)
│   └── run.html            Runs the four test files in a browser page
└── docs/
    ├── FLOWCHART.md        Flowcharts of the optimization engine (full generation, scoring, update)
    └── TESTING_GUIDE.md    Step-by-step manual test plan, with a results sheet
```

Every file has detailed explanatory comments. Start with the header comment in `engine.js` (the algorithm) and `app.jsx` (a map of the whole UI file and a short React primer).

### After you change `app.jsx`

The app starts from `app.js`, a ready-compiled copy of `app.jsx`, because compiling JSX in the browser on every visit made the first screen take several seconds. After editing `app.jsx`:

1. Serve the folder and open `/tools/build.html`.
2. Press **Build app.js** and save the downloaded `app.js` into the project folder, replacing the old one.

If you forget, nothing breaks: `loader.js` sees that `app.js` was built from an older `app.jsx`, compiles `app.jsx` in the browser instead (a slower start), and says so in the browser console. The build page also tells you whether `app.js` is up to date.

---

## Function reference

### `engine.js`, the scheduling engine (exposed as `window.SchedEngine`)

| Function | Purpose |
|---|---|
| `buildTimeSlots()` | Creates the 54 weekly slots (Mon–Sat × 9 periods, 7:00 AM to 8:30 PM), each with its start and end (minutes after midnight), its time ("7:00-8:30 AM") and a label ("Mon 7:00-8:30 AM"). Sunday has none. |
| `timeRangeLabel(start, end)` | A 12-hour time range, with AM or PM written once when both times share it: "7:00-8:30 AM", "11:30 AM-1:00 PM". |
| `clockLabel(minutes)` | Turns minutes after midnight into a 12-hour time, for example 780 → "1:00 PM". |
| `halfHourRows()` | The weekly grid's 27 rows, one per 30 minutes from 7:00 AM to 8:00 PM, each with its period and whether it is the period's first row. |
| `qualifiedFaculty(faculty, section)` | Ids of teachers whose specializations match the subject. |
| `validRooms(rooms, section)` | Ids of suitable rooms. Online classes return the "Online" pseudo-room. |
| `isOnline(section)` | Whether a subject is an online class. |
| `randomGene(...)` | One random assignment for a subject (respects qualification, room type and fixed time). |
| `greedySeed(...)` | Builds the first, mostly conflict-free schedule (the constraint-based seed), giving each subject to the qualified teacher with the most room left under their maximum units, at the free time that spreads the week best. |
| `sectionKey(section)` | Which students a class is for: program, section name, semester and school year, ignoring capitals and extra spaces. Two classes with the same key cannot be at the same time. |
| `countViolations(...)` | The rule checker. Returns a count per rule and a `total`. |
| `upgradeSlotId(id, oldPeriods)` / `upgradeSlotList(ids, oldPeriods)` | Convert times saved when days had six periods so they keep their day and period; a whole old day becomes the whole new day. |
| `TEACHING_TIMES`, `canTeachAt(teacher, slot)` | The three teaching times (Morning P1–P3, Afternoon P4–P6, Evening P7–P9) and whether a time is inside a teacher's teaching time (always, when they have none). |
| `whyNotAt(...)` | What stops a class from being at a given time: the teacher is unavailable or already teaches then, its section already has a class then, no suitable lab is free, or the subject has a fixed time. The app uses it to explain update results and to warn in the request form. |
| `fitness(...)` | Scores a schedule (see the table above). |
| `runGA(...)` | The Genetic Algorithm. Returns the best schedule plus its convergence history. |
| `findConflictingIndices(...)` | Which classes currently break a rule, i.e. what an update must move. |
| `repairSchedule(...)` | Incremental update: moves only affected classes. Returns the changes made. |
| `generateSyntheticData(...)` | Builds solvable sample data from a random seed. |
| `currentSchoolYear()` / `schoolYearOptions()` | School year labels such as `2026–2027`. |

### `importer.js`, the school data workbook (exposed as `window.SchedImport`)

It works on plain rows (one array per spreadsheet row), so it needs no spreadsheet library and is tested on its own. The app turns the `.xlsx` file into rows with SheetJS first.

| Function | Purpose |
|---|---|
| `SHEETS`, `COLUMNS`, `LIMITS` | The template: the sheet names, every column (header, required or not, example) and the limits (5 MB file, 2,000 rows per sheet, 120 characters of text). |
| `parseWorkbook(sheets)` | Checks every row and turns a correct workbook into the app's faculty, subjects and rooms. Returns `{ ok, data, counts, errors, warnings, notes }`; each problem names its sheet, Excel row and column. Columns are found by name in any order, `EXAMPLE` rows and blank rows are skipped, and any error means `data` is `null`. |
| `templateRows()` | The blank template: an *Instructions* sheet and the three data sheets with `EXAMPLE` rows. |
| `currentDataRows(data)` | The current faculty, subjects and rooms in the template's layout, so they can be edited and uploaded again. |
| `parseWholeNumber()`, `parseDayList()`, `parseSlotList()` / `formatSlotList()`, `parseTeachingTime()` / `formatTeachingTime()`, `parseYearLevel()`, `parseSemester()`, `parseSchoolYear()`, `canonical()` | Read one cell: numbers, days (`Mon; Wed`), unavailable times (`Sat; Mon P1; Fri P4-P6`), teaching times (`Morning; Evening`), year level, semester and school year; `canonical()` compares names ignoring capitals and extra spaces. |

### `accounts.js`, sign-in accounts (exposed as `window.SchedAccounts`)

Accounts are saved in the browser under their own key (`schedwiseai_accounts_v1`), apart from the school's data, so Reset Demo Data, uploads and backups never touch them. The lockout record (`schedwiseai_signin_guard_v1`) and the security log (`schedwiseai_security_log_v1`) are kept apart the same way. Who is signed in is kept in `sessionStorage`, so closing the browser signs the person out.

| Function | Purpose |
|---|---|
| `makeAccount(input, accounts)` | Checks a new account (name, username, role, teacher for a Faculty Member, password) and stores a random salt and a PBKDF2-SHA256 hash (100,000 rounds), never the password. |
| `verifyPassword(account, password)`, `withNewPassword(account, password, mustChange)` | Check a password; replace it with a new salt and hash (a temporary one when `mustChange` is true). |
| `hashPassword()`, `pbkdf2Sha256()`, `sha256()` | The hash. The browser's `crypto.subtle` is used when the page has it; a page served over plain `http://` on a school network has none, so the same calculation is also written in plain JavaScript (same result, about 0.2 s instead of 0.03 s). |
| `checkUsername()`, `checkPassword()`, `checkName()` | Usernames: 3–32 letters, digits, `.`, `-` or `_`, unique ignoring capitals. Passwords: 8–128 characters, not only spaces, not the username. |
| `PERMISSIONS`, `canSeePage(role, page)`, `can(role, action)` | **The permission table**: the pages and the actions (`editSchedule`, `approveSchedule`, `decideRequests`, `seeRequestNotices`, `seeWholeTimetable`, `search`, `uploadData`, `backup`, `testingTools`, `makeTestConflicts`, `resetData`, `manageAccounts`, `manageAdmins`, `viewSecurityLog`, `editPrivacyNotice`) each role has. The sidebar, every page and every button ask it; nothing else decides by role. |
| `canGiveRole(actorRole, role)`, `canManageAccount(actorRole, targetRole)` | Administrators and IT staff manage accounts, but only an Administrator gives the Administrator role or changes an Administrator's account (otherwise IT staff could make themselves an Administrator, or reset one's password and sign in as them). |
| `checkChange(accounts, actorId, targetId, change)` | The checks for each account change (edit, password, role, turn off, delete): the rules above, always one active Administrator, and nobody can delete, turn off or change the role of their own account. |
| `linkedFaculty(account, faculty)`, `relinkAfterRename()` | The teacher a Faculty Member account belongs to (by name, ignoring capitals and extra spaces; never another teacher), and keeping the link when a teacher is renamed. |
| `canSeeNotification(n, role, facultyId)`, `isUnreadFor()`, `markReadFor()`, `forStaffOnly()` | Who may see a notification (the Administrator and Chair see all; a Faculty Member sees schedule news and their own requests; IT staff see schedule news and data notices, never a teacher's request; older notifications that do not say who they are for stay with the Administrator and Chair), each person's own read marks, and making earlier notifications staff-only when the school's data is replaced. |
| `normalizeAccounts()`, `loadAccounts()`, `saveAccounts()`, `loadSession()`, `saveSession()` | Read and save accounts, dropping any damaged entry (including a damaged two-step key, rather than quietly turning two-step off); who is signed in. |
| `newTotpSecret()`, `checkTotp(secret, code, now, lastStep)`, `totpCode()`, `hotp()`, `otpauthUri()` | Two-step sign-in (TOTP, RFC 6238: HMAC-SHA1, 30-second steps, 6 digits): a random 20-byte key shown as 32 letters, and checking a typed code. Codes from 30 seconds before or after are accepted for clock differences, and a code whose time step is not newer than the last one used is refused, so each code works once. `otpauthUri` is the link a QR code would hold. |
| `sha1()`, `hmacSha1()`, `base32Encode()`, `base32Decode()` | What the codes are made from, in plain JavaScript (the browser's `crypto.subtle` is missing on plain `http://`), tested against the published test values. |
| `SIGNIN_LIMIT`, `signInStatus(guard, username, now)`, `afterFailedSignIn()`, `afterSignIn()`, `loadSignInGuard()`, `saveSignInGuard()` | The lockout: 5 wrong attempts in a row lock a username for 5 minutes; a lock that has run out starts the count again, and a sign-in clears it. The record keeps only a scrambled form (SHA-256) of each username, never the typed text, and forgets a username with no lock and no wrong attempt for a day. |
| `addSecurityEvent(log, event, now)`, `loadSecurityLog()`, `logSecurity(kind, who, detail)` | The security log: entries `{ id, at, kind, who, detail }`, newest first, the newest 500 kept. |

### `cipher.js`, password-protected backups (exposed as `window.SchedCipher`)

| Function | Purpose |
|---|---|
| `protectText(text, password, { iterations })` | Locks a backup's text with a password: PBKDF2-SHA256 (600,000 rounds, random 16-byte salt) gives a master key, from which HMAC-SHA256 makes an encryption key and a check key; the text is encrypted with AES-256 in CTR mode (random 16-byte IV), and HMAC-SHA256 covers the settings, salt, IV and ciphertext. Returns the object saved as the file (`kind: "password-protected backup"`). |
| `openProtected(file, password)`, `isProtected(file)` | Checks the integrity code first, then decrypts: `{ text }`, or `{ error }` with `wrong-password` (also any change to the file), `damaged` or `newer`. `isProtected` tells a locked file from an older plain backup. |
| `aesEncryptBlock()`, `aesCtr(key, iv, data)`, `hmacSha256(key, message)`, `toBase64()`, `fromBase64()` | AES-256 (FIPS-197) and CTR mode (NIST SP 800-38A), HMAC-SHA256 (RFC 2104) and base64, in plain JavaScript because a page on plain `http://` has no `crypto.subtle`. The tests check them against the published test values and against the browser's own `crypto.subtle`. |

### `app.jsx`, the interface

| Piece | Purpose |
|---|---|
| `App()` | Holds all data and actions: generate, update, edit, approve, requests, notifications, history, and who is signed in. Also the idle sign-out (measured by the clock), `audit()`, which writes sensitive actions to the security log, and `handleOwnPasswordCheck()`, which counts a wrong current password in Settings toward the lockout. |
| `SetupScreen`, `SignInScreen`, `ChangePasswordScreen` | The first Administrator account, signing in (the lockout first, then the password, then the 6-digit code for an account with two-step sign-in), and choosing one's own password after a temporary one. |
| `countFailedAttempt()`, `lockedText()` | Count a wrong password or code toward the lockout and record it; the "Too many wrong attempts" message. |
| `IdleWarning` | The *Still there?* box in the last minute before the idle sign-out. |
| `AccountsPage`, `AccountModal`, `ResetPasswordModal` | Accounts (Administrator and IT): the list with each account's role, teacher and status (and a *Two-step* label), and adding, editing, resetting, turning off or on, turning off two-step sign-in, and deleting. |
| `SecurityLogCard` | The security log under the accounts list (Administrator and IT): filter by kind, search, Export CSV, 50 entries at a time. |
| `YourAccountCard`, `TwoStepSection` | Settings → *Your account*: who is signed in, changing one's own password, and turning one's own two-step sign-in on (the password, then the QR code and setup key, then a code to confirm) or off (the password). A wrong password in either counts toward the lockout. |
| `SetupKeyStep`, `QrCode`, `loadQrLibrary()` | The first step of turning two-step on: the key as a QR code (the `otpauth://` link from `otpauthUri`, drawn as one SVG path with the white border scanners need) and as 32 letters. The QR library is loaded only here; if it cannot be loaded, only the key is shown and the words say so. |
| `DashboardPage` | Dispatches to `AdminOverview`, `ChairOverview`, `FacultyOverview` or `ITOverview`. |
| `SchedulesPage` | Weekly grid in 30-minute rows, by-faculty view, approval panel, update banner and the "What changed" panel. |
| `courseOptions()`, `sectionOptions()`, `inCourseView()`, `CourseViewBar` | The course and section view of the one timetable: the courses (each class's Program) and a course's sections in natural order, whether a class is in the chosen view (a class with no section name shows only under "All sections"), and the Course and Section filters above the Weekly Grid. The choice is remembered per account (`loadCourseView`, `saveCourseView`). |
| `sectionTimetables()`, `SectionTimetablesPrint` | "Print section timetables": one page per section of the chosen course, with each class's subject, room and teacher in a Monday–Saturday × nine-period table, headed by the section, course, semester and school year. |
| `AvailabilityRequestModal`, `SlotPicker` | The day-and-period request form. |
| `FacultyPage`, `SubjectsPage`, `RoomsPage` | Data tables with import/export. |
| `DepartmentsPage`, `WorkloadPage`, `ReportsPage`, `HistoryPage`, `ConflictsPage` | Analysis pages. |
| `makeTestConflict()` | Testing tools: breaks one rule in the current schedule on purpose, without undoing earlier test conflicts, and explains what it changed. |
| `generateExpandedData()` (engine) | The expanded multi-program sample. Seeded, so the same seed gives the same data. |
| `loadStatusFor()`, `LOAD_RULES` | The single rule for a teacher's workload status: Overloaded (above maximum), Near capacity (80% or more), Underloaded (0 units), Light load (fewer than half the average units per teacher), otherwise Balanced. Every page uses it, so they always agree. |
| `GlobalSearch` | The top-bar search: faculty, subjects and rooms (own classes for a Faculty Member). |
| `Modal`, `Field`, `FormError`, `wholeNumberError()` | Pop-up dialogs (Esc closes, focus is managed), labelled form fields, and the form error messages and number checks. |
| `AppErrorBoundary` | Shows a recovery screen instead of a blank page if the app cannot start. |
| `normalizeData()` | Upgrades data saved by older versions so nothing is lost. |
| `makeBackup()`, `parseBackup()` | Build the backup file, and check a chosen file before it replaces any data. |
| `BackupPasswordForm`, `RestorePasswordModal`, `openBackupText()` | The password a backup is locked with (typed twice; Settings, and "Download a backup first" before replacing data), the password a locked backup asks for when restoring, and opening a chosen file that may be locked (a wrong password changes nothing). |
| `PrivacyNotice`, `PrivacyNoticeModal`, `PrivacyCard`, `loadPrivacy()`, `savePrivacy()` | The privacy notice under the Data Privacy Act (on the set-up and sign-in screens and in Settings), the Settings card where an Administrator names the Data Protection Officer, and where that and the set-up acceptance are kept (`schedwiseai_privacy_v1`, apart from the data). |
| `downloadCSV()`, `parseCSV()` | CSV export and import helpers. |
| `SchoolDataCard`, `UploadIssueList`, `handleApplySchoolData()` | *Set up with your school's data* at the top of Class Schedules (Administrator and IT): what data is loaded, **Upload school data** to open the three steps, the check result grouped by sheet, the "Replace your data?" dialog, and replacing the data. |
| `loadSheetLibrary()`, `readWorkbookFile()`, `downloadWorkbook()` | Load SheetJS on first use, read a chosen `.xlsx` file into rows (refusing files over 5 MB, files that are not Excel workbooks, and sheets with something past row 2,001 or column CV), and save rows as an `.xlsx` file. |
| `SampleDataBanner` | "You are looking at sample data." on the Administrator and IT overviews, with a link that opens the school-data card on Class Schedules. On the starting sample it adds "Upload your school's workbook to generate a schedule." |
| `canGenerateFrom()`, `NeedsWorkbookNote` | Whether a schedule may be generated: from the school's uploaded data, or from a sample loaded on purpose (Testing tools or Reset Demo Data), never from the sample a first visit starts with. Where Generate Schedule would be, the note asks Administrators and IT to upload the workbook (with the button) and tells a Chair who can. |
| `subjectAreasOf()` | The school's subject areas, taken from the data (every teacher's and every subject's). The forms, Departments and Reports use it. |

---

## Testing

**Automated (engine):** 53 tests in `tests/engine.test.js` cover the time slots (nine a day, to 8:30 PM) and their 12-hour labels, the 30-minute grid rows, converting times saved with six periods a day, teaching loads (nobody over their maximum while a qualified teacher has room, in a full run and in an update), every rule in the rule checker (including a section with two classes at once, and a class outside its teacher's teaching time), teachers kept inside their teaching time in a full run and in an update, the sample-data generators, full generation (checked by a second, independent rule checker on 10 sample datasets plus the multi-program sample, online rooms, fixed times, unavailable times, no section with two classes at once, classes spread over the week rather than piled onto Monday, and over the whole day, evening included) and the incremental update (only affected classes move, never into a time when their section already has a class; a class asked onto another day stays on that day when the exact time is taken; a class that only needs a new room keeps its time; an evening time the teacher asked for is used), plus `whyNotAt`, which names what blocks a time. They take a few seconds. The Genetic Algorithm is random, so the tests check properties of the result, not one exact timetable.

**Automated (school data workbook):** 20 tests in `tests/importer.test.js` cover reading each kind of cell, turning a correct workbook into the app's data, every kind of error (each pointing to its sheet, row and column), the warnings (including a file that mixes semesters or school years), the notes about defaults, the Teaching time column (and older workbooks without it), columns in any order, skipped `EXAMPLE` and blank rows, numbers typed as text, text that looks like a formula, words such as `constructor` read as plain names, the template (including where it says to upload it), and a round trip (current data → workbook → the same data).

**Automated (sign-in, accounts, security and role permissions):** 28 tests in `tests/accounts.test.js` check the password hash against the standard SHA-256 and PBKDF2 test values, the two-step codes against the published SHA-1, HMAC-SHA1 (RFC 2202), base32 (RFC 4648) and TOTP (RFC 6238) test values, that a code is accepted only within 30 seconds of the clock and only once, the lockout (five wrong attempts lock a username for five minutes, other usernames are not affected, unknown usernames count too, the record keeps no typed text and forgets old entries), the security log (newest 500, newest first), that saved accounts keep their two-step settings, that the browser's `crypto.subtle` and the plain-JavaScript version give the same hash, that an account stores a salted hash and never the password, the username, password and name rules, the rules that stop lock-outs (always one active Administrator; nobody removes, turns off or demotes themselves), teacher links by name (and after a rename), that damaged saved accounts are dropped, which notifications each role may see (a Faculty Member never sees another teacher's requests), that each person has their own read marks, that earlier notifications become staff-only when the school's data is replaced, and the permission table: the pages and actions of each role, that only an Administrator gives the Administrator role or changes an Administrator's account, and which notices IT staff see.

**Automated (password-protected backups):** 10 tests in `tests/cipher.test.js` check AES-256 against the FIPS-197 example, AES-256-CTR against the NIST SP 800-38A example, HMAC-SHA256 against RFC 4231, both also against the browser's own `crypto.subtle` (including a counter that wraps around), base64, that a locked file opens with the right password and has nothing readable in it, that a wrong password or any change to the file (ciphertext, IV, salt, check code or round count) is caught, that each file has its own salt and IV and uses 600,000 rounds, and that a locked file is told apart from an older plain backup.

```bash
node tests/engine.test.js        # needs Node.js; ends with "53 passed, 0 failed"
node tests/importer.test.js      # ends with "20 passed, 0 failed"
node tests/accounts.test.js      # needs Node.js 19 or newer; ends with "28 passed, 0 failed"
node tests/cipher.test.js        # needs Node.js 19 or newer; ends with "10 passed, 0 failed"
```

No Node.js? Serve the folder (for example with VS Code Live Server) and open `tests/run.html`; it runs the four test files and prints the results on the page.

**Manual (whole system):** follow [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md). It has 113 step-by-step test cases with expected results for all four roles (sign-in, accounts and access, lockout, two-step sign-in, idle sign-out, the security log and the privacy notice, generation and approval, conflicts, editing, faculty, subjects and rooms, CSV, workload, availability and leave, history and reports, backup and reset, phone and browser checks, setting up with a school's data), four end-to-end scenarios, a mapping to the ISO/IEC 25010 quality characteristics, and a results sheet and defect log. Mobile layout, printing, file downloads and running with the internet switched off must be checked by hand in real browsers. The Settings page has **Testing tools**: Administrators and IT staff load the standard or the expanded sample, and Administrators create deliberate conflicts.

---

## Data and privacy

- All sample data is **synthetic**. Faculty names are randomly generated.
- Everything you enter is stored in your own browser's `localStorage` (key `schedwiseai_prototype_v1`). **Nothing is sent to a server**, and each browser or device has its own separate data.
- **Do not commit real faculty, student or schedule data** to this repository, including filled templates and downloaded data workbooks.
- An uploaded workbook is read inside the browser. The file is not sent anywhere or kept; the teachers, subjects and rooms in it are saved in this browser like everything else you enter (with the file's name, to show where the data came from).
- **Sign-in accounts** are saved in the same browser under their own key (`schedwiseai_accounts_v1`), apart from the data. A password is never stored: each account keeps a random salt and a PBKDF2-SHA256 hash of it. Who is signed in is kept only until the browser is closed. Backups do not contain accounts, so on another browser the accounts are made again on the Accounts page.
- **Two-step keys, the lockout record and the security log** are kept with the accounts, apart from the data, and are not in backups. A two-step key is stored as it is (the app needs it to check codes), like the authenticator app on the phone stores it. Its QR code is drawn in the browser, so the key is never sent to a QR service. The lockout record keeps only a scrambled form of each username, and the security log never records a username that does not exist.
- To keep a copy of your data, or move it to another browser, use **Settings → Backup and restore**. Backup files contain everything you entered, so they are always locked with a password (AES-256). Keep the password apart from the file; without it the backup cannot be opened by anyone, including you.
- To clear everything: an Administrator or IT user can use **Reset Demo Data**, or clear this site's storage in your browser's developer tools.

### Data Privacy Act of 2012 (Republic Act No. 10173)

SchedWiseAI keeps personal information about teachers and account holders, so the school, as the personal information controller, is responsible for it under the Act. What the app does:

| The Act asks for | In SchedWiseAI |
|---|---|
| **Transparency**: people are told what is kept and why | The **privacy notice** (set-up, sign-in screen and Settings): what is kept and not kept, why, where, who can see it, how long, how it is protected, people's rights, and the school's Data Protection Officer. The first Administrator accepts it at set-up (recorded and logged). |
| **Legitimate purpose and proportionality**: only what is needed, for a stated purpose | Only scheduling information is kept: no contact details, ID numbers or health information. The request form asks people to keep reasons short and leave out health and other sensitive details. |
| **Security measures** (organizational, physical and technical) | Personal accounts with salted PBKDF2-SHA256 password hashes; each role sees only what its work needs (one tested permission table); a lockout after five wrong attempts; sign-out after 15 minutes without activity; optional two-step sign-in; a security log of sign-ins and sensitive actions; backups locked with AES-256. |
| **People's rights** (informed, access, object, correct, erase or block, portability, damages, complaint to the National Privacy Commission) | Listed in the notice, with whom to contact. An Administrator or Chair corrects a teacher's details in Faculty and removes a teacher who leaves; an Administrator or IT staff member deletes their account; *Download current data* (Administrator and IT) gives a copy in Excel. |
| **Retention** | The data stays until the school changes or removes it; uploading data or loading a sample replaces it; the security log keeps its newest 500 entries. |

What the app cannot do for the school: name its Data Protection Officer in law, register with the National Privacy Commission where that is required, train staff, or handle a breach. Those are the school's own steps.

---

## Limitations and known issues

This is a research prototype. Please read this list before relying on it.

**Scope**
- One weekly meeting per subject section. Real subjects that meet several times a week are entered as separate sections.
- Fixed one-and-a-half-hour periods; no student-facing module.
- **Sign-in works per browser.** Accounts live in the browser that runs SchedWiseAI, like the data, so people sign in on that computer (for example a shared office PC), not from their own phones. There is no server: someone with full access to the computer can open the browser's developer tools and read or change what it stores. The sign-in keeps each person in their own role; it is not protection against that. Signing in from any device needs an online database and sign-in service, a planned later step.
- **The security features work per browser too.** The lockout, two-step keys and the security log are stored in the browser like the accounts, so someone with the developer tools can clear a lock, read a two-step key or delete the log. They protect against guessing passwords at the sign-in screen, a computer left signed in, and changes nobody can trace, not against someone who controls the computer. Two-step codes need the phone's clock to be within about 30 seconds of the computer's (phones set their time automatically). There are no backup codes: an Administrator or IT staff member turns two-step off for someone who lost their phone, and the only Administrator should keep a second Administrator account for that.
- **Backups are encrypted; the data inside the browser is not.** Someone with the developer tools on that computer can still read the data in the browser itself. Encrypting it there, or moving it to a server with a database, was discussed as a next step.
- **A forgotten backup password cannot be recovered.** There is no way back into a locked backup without its password, by design.
- **A forgotten password needs another manager.** An Administrator or IT staff member resets it on the Accounts page. If the only Administrator or IT account forgets its password, nobody can reset it in the app (the Accounts page warns while there is only one such account).
- School year is a **label and filter**. The scheduler places every listed subject; it does not generate one school year or semester at a time. An uploaded workbook whose subjects span both semesters or several school years gets a warning saying to upload one semester at a time.
- Access control is enforced in the interface, and the data and accounts live in the browser, so this is **not a security model against someone with full access to the computer**.

**Behaviour to be aware of**
- **Conflict counts are live.** The "Conflict-free" label and the Conflict Detection page are recalculated whenever a teacher, room or subject changes. If an edit creates a conflict, the schedule page shows a banner with **Update affected classes**. (The counts saved in *Schedule History* are a snapshot from when each version was made.)
- **Fixed times can make a schedule impossible.** If more subjects are pinned to the same day and period than there are qualified teachers, the schedule shows teacher double-booking conflicts. The app reports this rather than hiding it.
- **Sections are matched by name.** Two classes belong to the same section when their program, section name, semester and school year match (capitals and extra spaces do not matter), so `BSIT-1A` and `BSIT 1A` are two different sections. A class with no section name is never checked against others. (In the school-sized test with 153 teachers and 624 subjects, the old engine gave sections 333 overlapping classes and put about 500 of the 624 classes on Monday; now there are none, with 100 to 107 classes on each day.)
- **Classes use the whole day.** Classes are spread over all nine periods, 7:00 AM to 8:30 PM, the same way they are spread over the days, so evening periods are used as much as morning ones (in the 153-teacher test, 69 or 70 classes in every period, with no conflicts). A teacher who cannot teach in the evening needs those times marked unavailable, or an approved availability change. Room utilisation in Reports is measured over all 54 periods.
- **Data saved before the evening periods is converted on its own.** Saved data and backups from the six-period version keep every class, request and time on the same day and period, and a time list that covered a whole day becomes the whole new day (a whole-day leave on Thursday now includes Thursday evening). After that, do not open the six-period version in the same browser: it would misread the converted data. Try new versions in another browser, or download a backup first.
- **A teacher who prefers one day gets their classes on that day.** Preferred days come first when the week is spread, so a teacher whose only preferred day is Friday can get four or five classes that Friday. Remove or widen the preferred days to spread them out.
- **Load status mixes two comparisons.** Overloaded and Near capacity compare a teacher with their own maximum; Light load compares them with colleagues (fewer than half the average units per teacher). The 80% cutoff and the "half the average" line are prototype settings, and only teaching units are counted. The Workload page explains the rules with the current numbers.
- **Overload is a warning, not a conflict.** A teacher above their maximum units shows as *Overloaded* on the Workload, Faculty and Departments pages, and the schedule page adds an orange "teachers over maximum units" badge next to the *Conflict-free* label. The engine avoids it: subjects go to teachers who still have room, and every unit over a maximum costs more in the score than any preference. It only remains when a subject's teachers do not have enough units between them, and then the badge shows it. (A school-sized test with 153 teachers and 624 subjects went from 15 teachers over their maximum, the worst at 42 of 21 units, to none.)
- **A Department Chair is not limited to their own department.** A chair sees and changes every department's teachers, subjects, rooms and requests; the department is only a filter on their Overview. Limiting a chair to one department would need a department on each chair account.
- CSV import rejects rows with a missing code or name, a missing subject area, a subject area longer than 120 characters, or an invalid number. Any subject area name is accepted, so a misspelled one becomes a new area that no teacher has (that subject then shows as *Cannot be scheduled*).
- **Uploading a workbook replaces everything**: faculty, subjects and rooms are replaced and the schedule, its versions and the requests are cleared. There is no merge. To change a few things, use **Download current data**, edit the file and upload it again, or edit in the app.
- **Subject areas are matched by name.** A teacher can teach a subject only if one of their subject areas is the subject's area. In an uploaded workbook, capitals and extra spaces do not matter (`accounting` and `Accounting` become one area, and a note says so), and the forms pick the existing spelling; a CSV import keeps names exactly as written. The upload check warns about a subject area that no teacher has.
- **The workbook follows the current time model**: one 1.5-hour period per subject section per week, Monday to Saturday. Real class hours (for example a 3-hour subject meeting twice a week) are a planned later step.

---

## Technology

- **React 18** (UMD build). The interface is written in JSX (`app.jsx`) and compiled to `app.js` with **Babel Standalone** in the browser by `tools/build.html`, so no Node.js build tools are needed
- **Tailwind CSS** (in-browser build) and the **Inter** font. These, React, Babel, SheetJS and qrcode-generator are stored in `vendor/` (see `vendor/README.md` for versions and licenses), so the app works offline
- **SheetJS Community Edition** (`vendor/xlsx.full.min.js`) reads and writes the Excel workbooks. It is loaded only when the school-data card on Class Schedules needs it, so it does not slow down the start
- **qrcode-generator** (`vendor/qrcode.min.js`, MIT) draws the QR code for setting up two-step sign-in, in the browser. It is loaded only when someone turns two-step on
- Plain JavaScript for the engine, the workbook checker (`importer.js`) and the accounts (`accounts.js`, including SHA-256 and PBKDF2 for pages without `crypto.subtle`, and SHA-1, HMAC-SHA1, base32 and TOTP for the two-step codes) and the backup encryption (`cipher.js`: AES-256-CTR and HMAC-SHA256); charts are hand-drawn SVG
- The app itself needs only a web browser; Node.js is optional and only used for `npx serve` and the three `node tests/…` commands
- The whole system is written in **HTML, CSS and JavaScript**, with no server code and no database

---

## Authors

- De Vega, Denber R.
- Laceda, Jann Eirron P.
- Sanchez, Godwin B.

Bachelor of Science in Information Technology, World Citi Colleges, Quezon City.

---

## License

No license has been chosen yet. Until one is added, all rights are reserved by the authors. If you want others to be able to reuse the code, add a `LICENSE` file (for example MIT), after checking your school's policy on ownership of capstone work.
