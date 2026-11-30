# SchedWiseAI — Video Presentation Script

**Length:** about 12 minutes (12 scenes). **Short version, about 8½ minutes:** Scenes 1, 2, 5, 6, 7, 9, 10 and 12.
**Speaking pace:** about 130 words a minute. The narration takes about 9 minutes; the rest of each scene's time is for the clicks and pauses on screen.
**Presenters:** the narration can be split among the three of you at the scene breaks, for example Scenes 1–4, 5–8 and 9–12.

Each scene has **Show** (what is on screen and what to click) and **Say** (the narration).

---

## Before you record

- **Use a separate demo database**, so your own data stays as it is. In the SchedWiseAI folder, open PowerShell and run `.\start-server.cmd --db data\demo.db`. It asks you to choose a password for the demo database. Use the same command every time you record.
- **Prepare the accounts:** set up the first Administrator, then on **Accounts** add a Department Chair, an IT staff account, and a Faculty Member linked to one of the teachers in the data. Sign in once with each to choose its own password. Never show a password on screen: typed passwords are hidden, and the database password is never shown in the server window.
- **Data:** for Scene 4 you need the sample workbooks `SchedWiseAI-college-with-mistakes.xlsx` and `SchedWiseAI-college-normal.xlsx` (in your `test-data` folder). For the other scenes, you can use the college workbook, or **Settings → Testing tools → Expanded multi-program sample**.
- **Two-step sign-in (Scene 10):** a phone with Google Authenticator or Microsoft Authenticator.
- **Screen:** 1920×1080, browser zoom 100–110%, other tabs closed, bookmarks bar hidden, Windows notifications off (Focus assist). Record each scene as its own clip; cutting is easier than redoing a long take.
- **Printing:** to show printing, print a **section timetable** (Class Schedules → Course and Section → **Print section timetables**). The weekly grid prints in landscape by itself; a very full one (the school-sized sample) takes several pages, so for the video print the sample or one section.
- **DB Browser (Scene 10):** DB Browser for SQLite installed, with SchedWiseAI's window closed when you open the database file in it.

---

## Scene 1 — Opening (0:00–0:55)

**Show:** a title card: *SchedWiseAI — An Intelligent Faculty Workload Optimization and Academic Scheduling System Using Genetic Algorithm and Constraint-Based Optimization*, World Citi Colleges – Quezon City Campus, BSIT. Then a slide with the team's names.

**Say:**
> Good day! We are Denber De Vega, Jann Eirron Laceda and Godwin Sanchez, Bachelor of Science in Information Technology students of World Citi Colleges, Quezon City. This is SchedWiseAI, an intelligent system for faculty workload and class scheduling.
>
> Every semester, a college has to fit hundreds of classes into a week, with a limited number of teachers and rooms. Done by hand, it takes days, and mistakes slip through: a teacher booked in two rooms at once, a laboratory class in a room that is too small, or one teacher carrying far more units than another. And when a teacher goes on leave, the whole schedule has to be reworked.

---

## Scene 2 — What SchedWiseAI does (0:55–1:45)

**Show:** a slide with four points: *Generates conflict-free schedules · Balances teaching loads · Updates only what a change affects · Each role sees only its own work.* Then the Overview page signed in as Administrator.

**Say:**
> SchedWiseAI builds the weekly class schedule automatically. Its engine combines constraint-based seeding with a Genetic Algorithm. It produces a timetable with no conflicts, and it balances the teaching load between teachers.
>
> When something changes later, for example an approved leave, it updates only the classes affected, instead of starting over. It has four roles: the Academic Administrator, the Department Chair, the Faculty Member and IT staff. Each person signs in with their own account and sees only what their work needs.
>
> It runs on one computer, with a small local server and a SQLite database. Nothing needs to be installed except Node.js, and it works without the internet.

---

## Scene 3 — Starting the system (1:45–2:30)

**Show:** double-click `start-server.cmd` (or run the demo command). The black window asks for the database password; type it (nothing appears). The browser opens at `http://localhost:8080`. Show the sign-in screen and the **privacy notice** link, then sign in as Administrator.

**Say:**
> To start SchedWiseAI, we double-click start-server.cmd. The server first asks for the database password. The database file is locked with this password, so without it, nothing in the file can be read. Nothing is shown while we type it.
>
> The app then opens in the browser. The server answers only this computer, not the network. Everyone signs in with their own username and password. The sign-in screen also links to our privacy notice, which follows the Data Privacy Act of 2012.

---

## Scene 4 — Setting up with the school's data (2:30–3:40)

**Show:** Class Schedules → **Upload school data**. Download the blank template and briefly show its sheets: *Instructions*, *Faculty* (point at **Teaching time**), *Subjects*, *Rooms*. Upload `SchedWiseAI-college-with-mistakes.xlsx`: show the errors listed by sheet, row and column. Then upload `SchedWiseAI-college-normal.xlsx` and press **Replace my data with this file**; accept the offer of a backup or skip it.

**Say:**
> A school brings in its own data with an Excel template. It has a sheet for faculty, one for subjects and one for rooms. For each teacher, we enter their subject areas, maximum units, preferred days and teaching time: morning, afternoon or evening.
>
> Before anything changes, SchedWiseAI checks the whole file. This workbook has mistakes, and each one is shown with its sheet, row and column, so it is easy to fix. Warnings, like a subject that no teacher can teach, explain what will go wrong.
>
> With a correct file, we replace the data. SchedWiseAI first offers to download a backup, in case we want the old data back.

---

## Scene 5 — Generating the schedule (3:40–5:00)

**Show:** Class Schedules → **Generate Schedule**. Point at **Conflict-free**, the fitness score and *Pending Review*. Scroll the **Weekly Grid**: the 30-minute rows, a card's time, two classes side by side in one period. Choose **Course** and **Section** to show one section's timetable. Switch to **By Faculty** and pick a teacher.

**Say:**
> Now we press Generate Schedule. In a few seconds, the AI places every class: Monday to Saturday, nine periods of an hour and a half, from 7 AM to 8:30 PM.
>
> The badge says Conflict-free. In the weekly grid, every class card shows its time and covers its whole period, and classes held at the same time sit side by side, like a calendar. The college has one timetable for all courses, because teachers and laboratories are shared, so we can filter it by course and by section. This is the timetable of one section: no two of its classes are at the same time. The By Faculty view shows one teacher's week.
>
> A new schedule starts as Pending Review, until an Administrator or Chair approves it.

---

## Scene 6 — How the AI works (5:00–6:05)

**Show:** the **GA Convergence** chart under the timetable; press **How to read this chart**. Then a slide with the steps *Seed → Population of 50 → Selection → Crossover → Mutation → Best schedule*, and the scoring rules.

**Say:**
> Here is how the AI works. Each class is a gene that holds a teacher, a room and a time. First, a greedy step builds one good starting schedule. It gives each subject to the qualified teacher with the most units left, at a time that spreads the week.
>
> The Genetic Algorithm then improves a population of fifty schedules for up to 140 generations. The best ten percent are kept. Parents are chosen by tournament and combined by crossover, and small random mutations explore new options.
>
> Each schedule gets a score. Breaking a hard rule, like a double-booked teacher, costs a thousand points, so a conflict-free schedule always wins. Then the score rewards balanced loads and teachers' preferred days. This chart shows the best score rising generation by generation, until it stops improving.

---

## Scene 7 — Conflicts, editing and approval (6:05–7:05)

**Show:** Settings → **Testing tools** → create one deliberate conflict (for example **Teacher double-booking**). Open **Conflict Detection**: the nine categories and the count. Back on Class Schedules, click the class to open **Edit Assignment**, move it to a free time, and show the count back at 0. In the approval panel, type a comment and press **Approve**.

**Say:**
> To show conflict detection, we use a testing tool that creates a conflict on purpose: here, one teacher in two classes at the same time. The Conflict Detection page checks nine kinds of conflict, including teacher, room and section double-booking, unqualified teachers, room capacity and fixed times.
>
> Any class can be edited by clicking it. When we move the class to a free time, the conflicts are checked again right away. Finally, the Administrator or the Department Chair approves the schedule with a comment, and every change is recorded.

---

## Scene 8 — Workload, departments and reports (7:05–7:50)

**Show:** **Workload Management**: the load bars and the status of each teacher. **Departments** (Administrator). **Reports**: Faculty Teaching Load, and the Room Utilization heatmap; press **Export CSV**.

**Say:**
> Workload Management shows each teacher's load: assigned units against their maximum, compared with the average, so overloaded and underloaded teachers stand out. The Departments page groups this by subject area, with the issues that need attention.
>
> Reports cover faculty teaching load, room utilization with a heatmap of busy rooms and days, department summaries and conflicts. Every report can be exported to CSV, or printed and saved as PDF.

---

## Scene 9 — When something changes: leave and the incremental update (7:50–9:05)

**Show:** sign in as the **Faculty Member**: their Overview with **Today**, the next class, and **My details**. Press **Request an availability change**, choose **Leave Request** as the type, pick the days and periods with the picker, and submit. Sign in as the **Department Chair**: Faculty → **Leave & Availability** → **Approve**. Press **Update affected classes**; show the **What changed** panel and a card marked **Moved**. Open **Schedule History** to show the versions.

**Say:**
> Schedules change during the semester. A faculty member signs in and sees only their own classes: today's classes, their next class and room, and their details. Here, the teacher requests a leave by picking the days and periods.
>
> The Department Chair approves it. Some classes now clash with the leave, so SchedWiseAI offers to update only the affected classes. Everything else stays exactly where it was, and the What changed panel lists each class that moved, and why. Schedule History keeps up to twenty versions, and any of them can be restored.

---

## Scene 10 — Security and privacy (9:05–10:35)

**Show:**
1. A wrong password five times on the sign-in screen: the lock message. Use a username that does not exist, such as `demo-user`: it is locked the same way, and none of your accounts gets locked for five minutes in the middle of recording.
2. Settings → **Your account** → turn on two-step sign-in; scan the QR code with the phone; sign in again with a code.
3. **Accounts** → the **Security log** (filter by kind).
4. Settings → download a **backup**: the password it asks for.
5. *(optional)* With SchedWiseAI's window closed, open `data\demo.db` in DB Browser for SQLite: *"file is not a database"*.

**Say:**
> Because SchedWiseAI keeps personal information, security was part of the design. Passwords are stored only as salted hashes. Five wrong passwords lock the username for five minutes. Each account can turn on two-step sign-in: after the password, it asks for a six-digit code from an authenticator app on the phone. If the computer is left alone, the app signs out after fifteen minutes.
>
> The server checks every request against the person's role, and the Security log records sign-ins, lockouts, account changes, approvals and backups, with who did them and when.
>
> Backups are locked with a password using AES-256 encryption. The database file itself is locked too: even DB Browser cannot read it. Finally, our privacy notice explains what we keep and why, and people's rights under the Data Privacy Act.

---

## Scene 11 — Testing and results (10:35–11:20)

**Show:** a terminal running `node tests/server.test.js` (the `ok` lines scrolling and the final *passed, 0 failed*), or `tests/run.html` in the browser. Then a slide: *about 200 automated tests · about 120 manual test cases · mapped to ISO/IEC 25010 · school-sized test: 153 teachers, 624 classes, conflict-free*.

**Say:**
> We tested SchedWiseAI in two ways. Nearly two hundred automated tests check the scheduling engine, the Excel import, the data checks, the accounts and passwords, the encryption, and the server and database, including that each role receives only what it may see.
>
> Our testing guide has about a hundred and twenty step-by-step test cases for all four roles, mapped to the ISO/IEC 25010 quality characteristics. We also tested a school-sized dataset: 153 teachers and 624 classes were scheduled with no conflicts.

---

## Scene 12 — Closing (11:20–12:00)

**Show:** the weekly grid, then a closing slide: *SchedWiseAI*, the team's names, *Thank you*.

**Say:**
> To sum up, SchedWiseAI turns days of manual scheduling into minutes. It gives conflict-free schedules, balanced teaching loads, and updates that change only what they must, while keeping the data secure.
>
> For now, it runs on one computer. In the future, it can be opened to other devices on the school network, limit each chair to their own department, and connect with enrollment.
>
> Thank you for watching. We are ready for your questions.

---

## Checklist after recording

- Every scene recorded, and no password, real teacher data or personal account visible.
- The numbers you say still match the app (for example the test totals in the README's Testing section).
- Delete any unlocked copy of a database you made while preparing (`data\…-unlocked-copy.db`), and empty the Recycle Bin.
