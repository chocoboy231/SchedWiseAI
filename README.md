# SchedWiseAI

**An Intelligent Faculty Workload Optimization and Academic Scheduling System Using Genetic Algorithm and Constraint-Based Optimization**

SchedWiseAI is a web-based prototype that builds conflict-free class schedules for a college and balances faculty teaching loads automatically. It was developed as a capstone project for **World Citi Colleges – Quezon City Campus** (BSIT).

Instead of scheduling by hand, an administrator presses **Generate Schedule**. A hybrid *constraint-based seeding + Genetic Algorithm* engine then produces a weekly timetable that respects teacher qualifications, teacher availability, room types and capacity, never gives one section (the same students) two classes at the same time, and spreads classes over the week. When something changes later, for example a teacher's leave is approved, the system can **update only the affected classes** instead of rebuilding everything.

> **Status:** working prototype for research and respondent testing, with sample data or with a school's own teachers, subjects and rooms uploaded from an Excel workbook. It runs on one computer: a small local server (Node.js, nothing else to install) keeps the accounts, the security log and the school's data in a SQLite database and checks every request against the person's role; the screens and the AI run in the browser. See [How the server works](#how-the-server-works) and [Limitations](#limitations-and-known-issues).

---

## Contents

- [Try it](#try-it)
- [Features](#features)
- [User roles](#user-roles)
- [Getting started](#getting-started)
- [How the server works](#how-the-server-works)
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

SchedWiseAI runs on the computer that keeps the school's data (for the study, the laptop with the server). Double-click **`start-server.cmd`** and the app opens at `http://localhost:8080`; see [Getting started](#getting-started). A static web host such as GitHub Pages cannot run it, because the server is what keeps the data and checks every request.

The first time it opens, SchedWiseAI asks you to create the first **Super Admin account** (full name, username and password). After that everyone signs in with their own account, and Super Admins and IT staff create accounts for the others: one by one on the **Accounts** page, or for all teachers at once when the workbook is uploaded. The first visit loads randomly generated sample data (9 faculty, 18 subjects, 6 laboratory rooms) so you can look around. A schedule is generated only from data someone put in: the school's uploaded workbook (see [Set up with your school's data](#features)), or a sample a Super Admin or IT staff member loads on purpose in **Settings → Testing tools** (or with **Reset Demo Data**).

---

## Features

| Module | What it does |
|---|---|
| **AI Schedule Generation** | Builds a full Monday–Saturday timetable (9 periods of 1.5 hours a day, 7:00 AM to 8:30 PM, no classes on Sunday; classes are spread over the whole day, evening included) using constraint-based seeding and a Genetic Algorithm. The weekly grid shows the day in 30-minute rows with each time on its line, as in a calendar (7:00 AM, 7:30 AM, 8:00 AM … 8:30 PM), and each class runs from the line of its start to the line of its end; its card starts with the class time (for example "2:30-4:00 PM"). The cards are calm and easy to read: a laboratory class is a pale yellow card and an online class a pale blue one, each with a coloured left edge (the legend under the grid says which), and a class the last update moved has an orange outline; on paper the cards keep their colours. Classes in the same period sit side by side, like a calendar, so a busy period makes its day wider and the grid scrolls sideways; on paper the grid prints in landscape: one row per period, Monday to Saturday across, each class a card with its time, without the buttons or the status line, and with a heading that says what it is, for which term, whether the schedule is approved and whether conflicts remain. Times are shown on a 12-hour clock everywhere, for example "Mon 11:30 AM-1:00 PM". Shows a convergence chart for every run: the best and average score per generation, each on its own labelled scale, with a plain-language caption. |
| **Course and section schedules** (Class Schedules → Weekly Grid, Super Admin, Dean and Program Chair) | The college has **one** timetable, because teachers and labs are shared between courses (a General Education teacher teaches IT and Nursing classes; two courses can use the same lab), so the AI schedules every course together and no two courses can book the same teacher or room at once. Above the Weekly Grid, **Course** (BSIT, BSN, …: each class's Program) and **Section** (BSN-1A, BSN-2A, … in natural order) show one course's or one section's classes, with "Showing N of M classes". **Export CSV** and **Print / Save PDF** follow the choice (`timetable-BSN-1A.csv`; the print is in landscape, headed by the course or section, semester, school year and approval status). **Print section timetables** prints one page per section of the course for students: Monday to Saturday across, the nine periods down, and subject, room and teacher in each class; with **Include platform codes** (ticked at first) a table of the section's classes with their codes follows. The choice is remembered for each account in this browser. A Dean or Program Chair has only their own department's courses here. |
| **Set up with your school's data** (top of Class Schedules, Super Admin and IT) | Press **Upload school data** at the top of the Class Schedules page. Download a blank Excel template (an *Instructions* sheet and *Faculty*, *Subjects*, *Rooms* and *Deans and Program Chairs* sheets with example rows), fill it in with Excel (or another spreadsheet program that saves `.xlsx`), and upload it. On the Faculty sheet, **ID number** (optional) is the school's own number for the teacher; two teachers cannot share one, it is read as Excel shows it (00123 keeps its zeros), and one that Excel turned into a date is refused with its row. **Teaching time** says when each teacher teaches: Morning (7:00–11:30 AM), Afternoon or Noon (11:30 AM–4:00 PM), Evening (4:00–8:30 PM), several of them, Daytime (Morning and Afternoon), or empty for any time; the schedule never puts a teacher outside it. A workbook made before this column existed still uploads (its teachers can teach at any time). On the Subjects sheet, **OrangeApps code** and **ClassIn code** (optional) are the class's platform codes; the question before replacing says how many classes have codes now that the file does not. The *Deans and Program Chairs* sheet (optional: Employee No., Name, Department and Position: Dean or Program Chair, empty for a Program Chair; called *Deans and Program Heads* before 2026-12-04 and *Chairs* before 2026-12-03, names still read, as is a sheet without the Position column) names the Deans and Program Chairs, whose accounts can be made in the same step; a workbook without it works as before, and each bad row gets exactly one error. The file is checked before anything changes. **Errors** (a missing required cell, a number out of range, an unknown day or class type, a duplicate teacher) are listed by sheet, row and column and block the upload. **Warnings** (a subject area no teacher has, a lab class bigger than every lab, more units than the teachers can take, subjects from both semesters or from more than one school year) explain what will go wrong but do not block it. **Replace my data with this file** asks first and offers a backup, then replaces the faculty, subjects and rooms and clears the old schedule, its versions and the requests. The same question offers to **make a sign-in account for every teacher who has none**, and to **delete the accounts of the people who are not in the new file** (see Sign-in and accounts). **Download current data** gives everything in the same layout, to edit and upload again. Subject areas, programs, employment statuses and ranks in the forms then come from the school's data. While sample data is loaded, the Super Admin and IT overviews say so and link to this card. **Generate Schedule waits for this card:** on the sample a first visit starts with, Class Schedules, Conflict Detection and the overviews show "Upload your school's workbook first" and an **Upload school data** button instead. A sample loaded on purpose in Settings → Testing tools, or with Reset Demo Data, can be scheduled too, for demonstrations and the testing guide. The workbook uses the app's current time model (Monday–Saturday, nine 1.5-hour periods from 7:00 AM to 8:30 PM, one meeting per subject section). |
| **Incremental Update** | After an approved availability change or leave, a new or edited subject, or an import, **Update affected classes** moves only the classes that now break a rule. Everything else stays exactly where it was, and a "What changed" panel lists each move. *Full Regenerate* is still available to the Super Admin (not while the schedule is locked). A Dean's or Program Chair's update moves only their own department's classes that need it, never another class; one that fits nowhere is listed for the Super Admin. |
| **Locked schedule** | An approved schedule is **locked**. Until a Super Admin presses **Unlock…** (it asks, is written in the security log, and everyone is told), nobody can regenerate it, edit or remove a class, restore an older version, add test conflicts, load a sample or replace the data with a workbook. Everything that is not the timetable works as always. What must still change changes only its own classes: after an approved request, a new or changed subject, or a teacher or room that goes, **Update affected classes** moves no other class and **shows the changes first**; **Apply** makes exactly those, and the schedule stays approved. A Dean or Program Chair can apply an update or give classes too, to their own department's classes. A class that fits nowhere without moving another one is listed with the reason, and keeps waiting. Each teacher concerned gets a notification about their own classes. The server refuses the same things for every role, whatever a page sends. Restoring a backup works, with a warning. |
| **Give classes** (asked after Add Faculty; also in the Faculty list and on Class Schedules → By Faculty; Super Admin, and a Dean or Program Chair for their own department's classes) | For a new teacher, or any other: the classes they could take over, by a fixed rule, so the same situation always gives the same list. First classes nobody teaches, then those of a teacher who left or is over their maximum, then those of the busiest teachers of the same subject areas, until the loads are about even. A class somebody teaches keeps its day, time and room: only the teacher changes. Never past the maximum units, at a time the teacher is busy or unavailable, or outside their teaching time. Every line can be unticked and the numbers follow; nothing changes until **Apply**. It works on a locked schedule (which stays approved) and on one that is not. When there is nothing to give, the window says why. |
| **Platform codes** (Class codes…, Super Admin, and a Dean or Program Chair for their own department's classes) | Each class (a subject for one section) can have its code on the school's two platforms, **OrangeApps** (the school's LMS) and **ClassIn**. A teacher reads the codes of their own classes on the Overview (the next class and today's) and in My Schedule, each with a **Copy** button; the office sees them under By Faculty and in the CSV exports; students get them on the printed section timetable. The office types them in the subject's form, or many at once: **Class codes…** (on Class Schedules and on Subjects) downloads an Excel list of the classes with their teacher, day and time, and the filled list is **checked first**: what is new, what changes (from → to), and every mistake by row and column (a class that is not there, one listed twice, a code that is too long or that Excel turned into a date); one mistake refuses the whole list, and nothing changes until **Apply**. An empty cell leaves that code as it is. A code is text, so 00123 keeps its zeros (the code columns of downloaded files are formatted as Text). The codes belong to the class, not to the timetable: generating, updating, locking, unlocking, restoring a version and Give classes leave them alone, and they can be changed while the schedule is locked without moving a class or asking for an update. The teachers concerned get a notification and the security log gets a line, never with a code in it. |
| **Faculty Management** | Add, edit and delete faculty with an ID number (optional; never shared by two teachers), subject areas (the school's own areas, taken from the data; a new one can be added in the form), preferred days, teaching time (Morning, Afternoon and/or Evening; none ticked means any time), maximum units, employment status and academic rank (the built-in choices plus any the data already uses). Profile view. Each teacher's row shows their current load with a **bar**: the load % of their own maximum units, in the colour of their load status, with a mark at the 80% near-capacity cutoff (the Workload Management page's bar, which this page took over on 2026-12-03); pointing at the bar says the load status and why. The **Status** column is the **employment status, Full-time or Part-time** (since 2026-12-04; before, it showed the load status, such as Balanced); Contractual, from older data or workbooks, is read as Part-time. The Faculty List has summary cards (teachers by employment status, by teaching time, overloaded, without classes) whose numbers filter the list, a search box (name, ID number or subject area), filters for subject area, teaching time, employment status and load status, and sorting by name or load; **Export CSV** exports the teachers shown (with a Load Status and an Employment Status column). Forms say what is wrong (missing name, a number out of range, a duplicate name, ID number, subject or room) instead of silently refusing to save. |
| **Testing tools** (Settings, Super Admin and IT) | Load the standard sample (9 faculty, 18 subjects, 6 labs) or an expanded multi-program sample (22 faculty including part-time, 48 subjects across BSIT, BSCS and BSIS, 10 labs), and create deliberate conflicts of eight kinds (plus teacher overload) to test conflict detection and repair. The expanded subject list is illustrative test data, not an official curriculum. |
| **Availability and Leave** | Faculty request a change of availability or a leave with a **day-and-period picker**. A **Subject** list says which of their classes the request is about (or all of them): it is shown with the request wherever it appears, and the request is still decided by its times. A message confirms the request is waiting for approval. When the department's Dean or Program Chair, or a Super Admin, approves it, those times are saved as the teacher's unavailable times, and if they clash with a class, an **Update affected classes** button appears right there on the Leave & Availability tab (and on Class Schedules). A class that has to move goes to the teacher's **Prefer instead** times first, then to other free times on those days, then to their preferred days. The request form warns when a chosen time cannot take the class (for example, the teacher already teaches then), and after the update the *What changed* panel says why a class missed the time asked for. An approved leave can be ended, and an approved availability change can be undone, which makes those times available again (the current schedule is left as it is; use Full Regenerate to use them). |
| **Subject Management** | Program (the programs in the data, plus BSIT, BSCS and BSIS), subject area (one of the school's areas, or **New subject area…**), school year, Major/Minor category, academic year level, semester, class type (**Online** or **Laboratory**), optional **fixed day/period** (for subjects whose time is set by another department, such as GE, PE or NSTP), and optional prerequisite with sequence checking, and the class's platform codes. |
| **Room Management** | Laboratory rooms with capacity. Online classes need no room. |
| **One class at a time per section** | Always on. Classes of the same section (same program, section name, semester and school year, ignoring capitals and extra spaces) are never at the same time, online or not, so its students can attend every class. Different sections may share a time. The starting schedule also spreads each section's and each teacher's classes over the week instead of filling Monday first. |
| **Manual editing** | Click any scheduled class to change its teacher, room or time, or remove it. Conflicts are re-checked immediately. |
| **Approval workflow** | Every generated or changed schedule starts as *Pending Review*. A Super Admin approves or rejects it with a comment: the timetable is the whole school's, and one approval locks all of it. A Dean or Program Chair sees the status. Approving asks first when conflicts remain or a new class still waits to be placed, records who approved it and when, and **locks** the schedule (see *Locked schedule*). |
| **Conflict Detection** | Reports nine constraint categories: teacher double-booking, room double-booking, section double-booking (one section with two classes at once), unqualified teacher, teacher unavailable (including a class outside the teacher's teaching time), room-type mismatch, fixed time not respected, room capacity, and subjects that cannot be scheduled at all (no qualified teacher, or no lab big enough), which it lists with what to change. Overload is shown separately on the Faculty and Departments pages (see Limitations). |
| **Departments** | Each subject area in the data (every teacher's and every subject's) is treated as a department, with summary cards, teaching load %, overload and conflict counts, expandable workload charts, and an *Issues Requiring Attention* list. (A Dean's or Program Chair's department is something else: see the next line.) |
| **Departments and their Deans and Program Chairs** | A Dean or Program Chair **sees and changes only their own department**: Information Technology, Nursing, Medical Technology, Business Administration, Tourism Management, Hospitality Management, Nutrition and Dietetics, Pharmacy, Physical Therapy or Radiologic Technology. Which programs (BSIT, BSN, …) are a department's is a list the Super Admin changes (**Accounts → Departments…**); a program is in one department only, and the classes of a program in none are seen by the Super Admin only. The **server** enforces it: it sends a Dean or Program Chair only their department's classes, teachers, requests and notices (other departments' classes only as busy times of a shared teacher or a laboratory, without saying which), merges what they change into the whole school's data, and refuses, with a line in the security log, anything that reaches outside. Every page, count, report, search and export of a Dean or Program Chair is made from that copy. Teachers who can teach for several departments (General Education, mostly) are **shared**: a Dean or Program Chair may give them classes at their free times, and only the Super Admin changes them. See [User roles](#user-roles). |
| **Reports** | Faculty Teaching Load, Room Utilization (with room × day heatmap), Department Summary, and Conflict Report. Every report exports to CSV; everything can be printed or saved as PDF. |
| **Schedule history** (a button on Class Schedules, Super Admin) | Keeps up to 20 versions (full generations, updates and gave classes) in a window: a **pie chart of how they were made** (Full generation, Update, Gave classes, each with its number and share) and the list with conflicts, fitness and **Restore** (not while the schedule is locked). It was a page of its own until 2026-12-03. |
| **Search** | The search box in the top bar finds faculty, subjects and rooms as you type and opens the one you pick (keyboard: arrows, Enter, Esc). A Faculty Member searches their own classes, a Dean or Program Chair their own department. |
| **Notifications** | Bell icon with unread count for schedule, approval, request, import and upload events. Notifications are personal: a Faculty Member sees only schedule news (a new, updated, approved or restored schedule) and the notifications about their own requests and their own changed classes or codes, never another teacher's; a Dean or Program Chair sees schedule news and the notifications about their own department's teachers; data uploads, imports and testing tools stay with the Super Admin and IT staff. Each person has their own unread marks, so reading a notification or pressing *Mark all read* changes nobody else's count. When the school's data is replaced (an uploaded workbook or a sample), earlier notifications stay with the staff only, because the new teachers can get the old teachers' id numbers. |
| **Sign-in and accounts** | Everyone signs in with their own username and password, and the account decides the role; there is no role switch. The first visit creates the first Super Admin. Super Admins and IT staff add accounts (a Faculty Member account is linked to one teacher by name), edit them, reset forgotten passwords, turn accounts off or on, and delete them; only a Super Admin can add a Super Admin or change a Super Admin's account. A new or reset password is temporary: the person chooses their own at the next sign-in. **Accounts for teachers are made several at a time**: with a workbook upload (a ticked box in "Replace your data?"; the data and the accounts are saved together or not at all), for the teachers already in the list (Accounts page), or for a new teacher (Add Faculty). The username is the ID number, or comes from the name (`msantos`); each gets a random temporary password, shown **once** in a list to save as an Excel file or print as slips (ten on a sheet). A second upload makes accounts only for new people and changes no existing one; an account follows a changed name when the ID number is the same and it is clearly the same person, and the question points out ID numbers that moved to somebody else. **A Dean and a Program Chair are two kinds of account with the same access** (since 2026-12-04: one row of the permission table, so only the name of the role differs; accounts made before are Program Chairs, and Edit makes one a Dean). **Their account has exactly one department, and the employee number is its username**: added on the Accounts page, or several at a time from Excel (**Deans and Program Chairs from Excel…**, or the *Deans and Program Chairs* sheet of the school's workbook, whose Position column says Dean or Program Chair; one bad row and nobody is made). Another department signs them out; a Dean made a Program Chair, or back, stays signed in. **The Accounts list has a search box (name, username, ID number or department) and filters** for role, department (a Dean's or Program Chair's, or No department) and status (Active, Must choose a password, Turned off, Two-step on, Not linked to a teacher) that work together, with "Showing N of M" and **Clear filters** (since 2026-12-04); and, when needed, buttons to make a new list for those who have not chosen a password yet and to **delete the accounts that belong to nobody in the list** (turned off or not; it asks first, and cannot be undone). **A new workbook takes the old accounts with it:** "Replace your data?" has a ticked box that deletes the accounts of the teachers, Deans and Program Chairs who are not in the new file, naming them, in the same step as the data; everyone in the file keeps their account as it is, the accounts of Super Admins, IT staff and the person uploading are never deleted, and those of Deans and Program Chairs only when the file lists some (an older workbook without that sheet, or an empty one, leaves them). Unticked, nothing is deleted. There is always at least one active Super Admin, and nobody can delete, turn off or change the role of their own account. Anyone can change their own password in Settings. The server keeps the accounts and checks every sign-in: passwords are stored only as salted PBKDF2-SHA256 hashes, and the browser holds only a session cookie that page scripts cannot read. A password reset, turning an account off, deleting it and another department sign that person out everywhere at once. Account changes are recorded in the security log. |
| **Security** | **Sign-in lockout (kept by the server, so it cannot be cleared from the browser):** five wrong passwords or two-step codes in a row lock that username for 5 minutes, even for the right password. Usernames that do not exist are locked the same way, so the screen still reveals nothing about which usernames exist, and five wrong current passwords in Settings sign the person out with the same lock. **Idle sign-out:** after 14 minutes with no mouse, keyboard, touch or scrolling, a *Still there?* box counts down the last minute with **Stay signed in**; at 15 minutes the app signs out and the sign-in screen says why (also when the tab was hidden or the computer asleep). The server ends a session after 15 minutes without a request too, and any session after 12 hours. **Two-step sign-in (optional, Settings → Your account):** after the password, a 6-digit code from an authenticator app on the person's phone (Google Authenticator, Microsoft Authenticator or similar; the standard time-based codes of RFC 6238, which work offline). Turning it on first asks for the password (so someone at a computer left signed in cannot tie the account to their own phone), then shows a QR code to scan with the app (and the same key as 32 letters, to type instead), and saves nothing until a code from the app is typed; turning it off needs the password too; each code works only once. For a lost phone, a Super Admin or IT staff member presses **Turn off two-step** on the Accounts page (IT not for Super Admins). **Security log (Accounts page, Super Admin and IT):** sign-ins, failed sign-ins and why, lockouts, sign-outs (by hand or idle), password changes and resets, two-step on and off, account changes, refusals (a Dean's or Program Chair's save or request that reached outside their department), schedule approvals and rejections, changed platform codes, request decisions, uploads, samples, and backups downloaded or restored, each with when, who and details; filter by kind, search, **Export CSV**. The server writes every entry itself, with who did it taken from the session, and keeps it apart from the school's data (the newest 500 entries), so Reset Demo Data, uploads and restored backups do not erase it. A username that does not exist is not written down anywhere, because it may be a password typed into the wrong box. |
| **Server and database** | A small local server (`server/`, Node.js built-ins only) keeps everything in one SQLite database file, `data\schedwiseai.db`, with a separate table for each kind of information (teachers, subjects, rooms, schedules and their classes, requests, notifications, accounts, sessions, the security log). It answers only this computer. It checks every request against the person's role, using the same permission table as the screens, and sends each role only what it may see: a Faculty Member's browser receives their own teacher record, requests and notices, never another teacher's; a Dean's or Program Chair's only their department's copy. Every save carries the version it was based on, so two people editing at once never overwrite each other silently (the second is told, and sees the newest data). Data sent to it gets the same checks as a restored backup. **The file is locked with a password** typed in the server's window when it starts (AES-256): while the server runs, the database is held in memory, and the file on disk is only ever the locked copy, so neither DB Browser nor a copy of the file shows anything readable (to look inside, `unlocked-copy.cmd` makes an unlocked copy with the password, to delete afterwards). |
| **Role-specific Overview pages** | A different landing page for each role, opening with that person's next step in plain words (since 2026-12-03; the numbers that need no action moved to their own pages). The **Super Admin** sees *This term's schedule* in four steps (School data, Generate, Review and approve, Keep it up to date) with one yellow button for the next step, *Waiting for you* (requests and problems), the teaching load in a sentence, and the notifications, five at a time with Previous, the page numbers and Next below them (since 2026-12-04). A **Dean** or **Program Chair** sees their department's requests to approve or deny, the schedule's status (with *Update affected classes* when a change waits), the workload by subject area and the problems to fix, all following the subject area filter. A **Faculty Member** sees the next class (or the class in progress) as a large card with its time, room and platform codes to copy, *This week* (classes, units of their maximum, load, preferred days), *My week* (today marked, each class Done, Now or Next), *My requests* and *My details* (ID number, employment, subject areas, maximum units, preferred days, teaching time and unavailable times, with a button to request an availability change). **IT staff** see *Data health*, the last AI engine run and the recent activity. Every empty case (no schedule yet, no classes, a Sunday) says so in a sentence. |
| **Bulk CSV import/export** | Faculty, subjects and rooms. Each import page has a built-in example template. Exported text that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, so Excel or Google Sheets shows it as text instead of running it as a formula. |
| **Backup and restore** (Settings, Super Admin and IT) | Download all data (faculty, subjects, rooms, schedule, history, requests) as one `.json` file and restore it later, on this or another computer. **Every backup is locked with a password** (at least 8 characters, typed twice) because it holds personal information and leaves the computer: the file is encrypted with AES-256, with a key made from the password by PBKDF2-SHA256 (600,000 rounds), and an integrity check (HMAC-SHA256) catches a wrong password or any change to the file before anything is decrypted. Nothing in the file is readable without the password, and a forgotten backup password cannot be recovered. Restoring asks for the password; backups made before this change (not locked) still restore, and the confirmation says they are not protected. A restore file is fully checked first (every entry and every displayed field), and nothing changes unless it is valid and you confirm; the server checks it again before saving it. If a page ever fails to draw, a screen says so with **Try again** and **Sign out** instead of a blank page. Accounts and who is signed in are not part of a backup. |
| **Privacy notice** (Data Privacy Act of 2012, RA 10173) | A plain-language notice says what SchedWiseAI keeps about teachers and account holders (including teachers' ID numbers; and what it does not: no contact details or health information), why, where it is kept, who can see it, how long it is kept, how it is protected, and people's rights (to be informed, to access, to object, to correct, to erase or block, to data portability, to damages, and to complain to the National Privacy Commission). It is linked from the set-up screen, the sign-in screen and Settings. The first Super Admin must accept it before creating the account (who and when is recorded, and logged). A Super Admin names the school's **Data Protection Officer** (name and contact) in Settings, and the notice shows them. The request form's **Reason** field asks people not to write health or other sensitive details. |
| **Mobile-friendly** | Collapsible sidebar and scrolling tables and pop-ups on phones. |

---

## User roles

There are five roles, from the study's four respondent groups: since 2026-12-04 the **Dean** and the **Program Chair**, one group, have two kinds of account that may do exactly the same (one row of the permission table: `PERMISSIONS.dean === PERMISSIONS.chair`), so only the name of the role differs. Accounts made before are Program Chairs (the stored role `chair`); Edit on the Accounts page makes one a Dean. Since 2026-12-03 the Super Admin is called the **Super Admin**. Each person's account decides their role, and each role sees only what its work needs. All of the rules are in **one permission table** (`PERMISSIONS` in `accounts.js`); the sidebar, every page and every button ask it (`canSeePage`, `can`), the server checks it again on every request (so a page cannot be talked into more), and the automated tests check it. The Super Admin runs the academic side, builds and approves the timetable, and is the only role that manages Super Admin accounts. A Dean or Program Chair does the academic work **of their own department**. A Faculty Member sees their own teaching. IT staff run the system: accounts, the school's data file, backups and testing tools, not the timetable or people's records.

| Page / action | Super Admin | Dean or Program Chair | Faculty Member | IT Professional / Staff |
|---|:-:|:-:|:-:|:-:|
| **Whose data** | the whole school | **their own department only** | their own teacher record, classes and requests | the school's data file (upload, backup), not the timetable |
| Overview (role-specific) | ✅ | ✅ own department | ✅ | ✅ (system health only) |
| Faculty (with each teacher's load bar) | ✅ | ✅ own teachers; shared ones to read and to give classes | – | – |
| Subjects | ✅ | ✅ own classes | – | – |
| Rooms | ✅ | read only | – | – |
| Class Schedules (view) | ✅ | own department's classes | own classes only (grid, Export CSV, "What changed") | – |
| Course and section view; print section timetables | ✅ | own department's | – | – |
| **Generate, Full Regenerate, restore a version** | ✅ | – | – | – |
| **Approve / reject / unlock a schedule** | ✅ | – (sees the status) | – | – |
| Update affected classes; edit or remove a class | ✅ | own classes only; no other class moves | – | – |
| Give classes to a teacher | ✅ | own classes only | – | – |
| Platform codes of the classes (OrangeApps, ClassIn) | ✅ enter, also many at once | ✅ own classes, also many at once | read: own classes only | only inside the school's workbook |
| Approve / deny leave and availability requests | ✅ | of teachers who are only their department's | – | – |
| Submit an availability change or leave | on behalf of anyone | on behalf of those teachers | own only | – |
| Conflict Detection, Reports | ✅ | own department's | – | – |
| Schedule history (a window on Class Schedules); GA Convergence | ✅ | – (versions are whole-school) | – | – |
| Departments (subject areas) | ✅ | – | – | – |
| Search box | faculty, subjects, rooms | own department's | own classes | – |
| Import CSV (Faculty, Subjects, Rooms) | ✅ | – | – | – |
| Set up with your school's data (upload a workbook) | ✅ (on Class Schedules) | – | – | ✅ (Settings → School data) |
| Settings: backup and restore, sample data; Reset Demo Data | ✅ | – | – | ✅ |
| Settings: create test conflicts | ✅ | – | – | – |
| Accounts: add (also Deans and Program Chairs from Excel), edit, reset passwords, turn off or on, delete | ✅ | – | – | ✅ except Super Admin accounts |
| Accounts: the list of departments and their programs | ✅ | – | – | – |
| Accounts: delete the accounts that belong to nobody in the Faculty list; an upload deletes the accounts of the people not in the new file (a ticked box) | ✅ | – | – | ✅ |
| Accounts: turn off someone's two-step sign-in (lost phone) | ✅ | – | – | ✅ except Super Admin accounts |
| Accounts: search and filter the list (role, department, status) | ✅ | – | – | ✅ |
| Accounts: security log (filter, search, Export CSV) | ✅ | – | – | ✅ |
| Give the Super Admin role | ✅ | – | – | – |
| Settings: change your own password; turn your two-step sign-in on or off | ✅ | ✅ | ✅ | ✅ |
| Privacy notice (read it; also on the sign-in screen) | ✅ | ✅ | ✅ | ✅ |
| Settings: name the Data Protection Officer in the privacy notice | ✅ | – | – | – |
| Notifications (bell) | all | schedule news and their own teachers' | schedule news and own requests | schedule news and data notices, never a teacher's request |

### A Dean's or Program Chair's department

| Department | Programs at the start |
|---|---|
| Information Technology | BSIT, BSCS, BSIS |
| Nursing | BSN |
| Medical Technology | none yet |
| Business Administration | BSBA |
| Tourism Management | none yet |
| Hospitality Management | BSHM |
| Nutrition and Dietetics | none yet |
| Pharmacy | none yet |
| Physical Therapy | none yet |
| Radiologic Technology | none yet |

The list is in `departments.js` only as the start of a new database; the Super Admin changes it in **Accounts → Departments…**, where the programs of the classes that are in no department are named too. It is kept by the server with the accounts, so an upload, a sample or a restored backup never changes who sees what. (Elsewhere in the app, for example on the Departments page, "department" means a subject area; that has not changed.)

- **A class** belongs to the department of its Program. No program, or one in no department: only the Super Admin sees it.
- **A teacher** belongs to every department whose classes need one of their subject areas, or whose classes they teach. Of one department: its own teacher, whom its Dean or Program Chair edits and whose requests its Dean or Program Chair decides. Of several: **shared**; Deans and Program Chairs see the name, the subject areas their classes need, the maximum, the times and how many units they teach elsewhere, may give them classes at free times, and only the Super Admin changes them or decides their requests.
- **The server** sends a Dean or Program Chair only this copy (`forChair`), and merges what comes back into the whole data (`mergeChair`): classes by their id, places one by one, and nothing that is not the department's is ever taken from a Dean's or Program Chair's copy. A partial or out-of-date copy never deletes anything: a deletion is declared, and an incomplete copy is refused as out of date. Anything outside the department is refused whole, with one line **Refused** in the security log: another department's class, teacher, request or room; a class moved to another program; a subject area only other departments' teachers have; a teacher who would become another department's as well; a name or ID number somebody else has; a teacher or laboratory another department's class has at that time; generating, clearing, approving, rejecting, unlocking or restoring the schedule.
- **The scheduling engine is unchanged.** A Dean's or Program Chair's browser gives it their own classes plus stand-ins for what other departments hold: a shared teacher's classes elsewhere are times they are not available and units off their maximum, and a laboratory in use is a class that cannot move. They are never counted, moved or saved. The server counts the whole school's conflicts again after every save.
- **A Dean's or Program Chair's account** has exactly one department; the username is the employee number. An account from before departments has none: its Dean or Program Chair sees nothing until a Super Admin or IT staff member chooses one (the Accounts page names such accounts).

---

## Getting started

### Requirements

- **[Node.js](https://nodejs.org) 24.16 or newer** (26 recommended; the LTS version is fine). Nothing else is installed: no packages and no database server, because the database (SQLite) is built into Node.js. The locked database needs SQLite's `serialize` and `deserialize`, which Node.js 22 does not have: on an older Node.js, `start-server.cmd` (and `server/server.js`) says which version to install, before any password is asked.
- A modern browser (Chrome, Edge, Firefox or Safari)
- **No internet needed**: React, Babel, Tailwind CSS, SheetJS (for Excel files), qrcode-generator (for the two-step sign-in QR code) and the Inter font are stored in the `vendor/` folder

### Start SchedWiseAI

1. Double-click **`start-server.cmd`** in the SchedWiseAI folder. A window opens and asks for the **database password**; nothing is shown while you type it. The first time, it asks you to choose one (at least 12 characters, typed twice).
2. The window says *SchedWiseAI is running at http://localhost:8080*, and the app opens in the browser.
3. Keep that window open while SchedWiseAI is in use. Close it to stop the server; the last change is saved first.

Only this computer can open the app: the server answers on this computer's own address (`127.0.0.1`), not on the network. Everything is kept in one database file, **`data\schedwiseai.db`**, next to `start-server.cmd`. It is created on the first start, it is never committed to git (`.gitignore`), and it is **locked with the database password**: without it, nothing in the file can be read (see [The database](#the-database)). A wrong password is refused, and after five the window closes the server without changing anything. If Node.js is missing or too old, `start-server.cmd` says so and where to get it. If SchedWiseAI is already running with this database, a second start says so, with its address, before asking for the password (while it runs, a small file `data\schedwiseai.db.running` tells other windows where; it goes when SchedWiseAI stops). If port 8080 is taken by another program, the window says so too.

> **Keep the database password safe.** Write it down and keep it away from the laptop. If it is forgotten, the data cannot be recovered; only a locked backup (with its own password) can bring it back.

To change the database password: close SchedWiseAI's window, then run `start-server.cmd --change-password`; it asks for the current password, then a new one twice. While SchedWiseAI is running, it says so and changes nothing, because the running server would lock the file again with the old password at its next change.

To look inside the database with DB Browser for SQLite: double-click **`unlocked-copy.cmd`** and type the database password. It writes an unlocked copy, `data\schedwiseai-unlocked-copy.db`, that DB Browser opens. **Delete it when you are done**: it is not locked (see [Locked on disk](#the-database)).

By hand, from the SchedWiseAI folder:

```bash
node server/server.js --open                 # start and open the browser
node server/server.js --port 8081            # another port
node server/server.js --db D:\test\try.db    # another database file
node server/server.js --change-password      # change the database password
node server/server.js --unlocked-copy        # an unlocked copy for DB Browser (delete it afterwards)
```

### First use

1. The first time, create the **Super Admin account** (full name, username, password of at least 8 characters). Read the privacy notice and tick the box to accept it; then you are signed in. In **Settings → Privacy notice**, enter the school's Data Protection Officer, whom the notice names.
2. Upload the school's workbook (**Class Schedules → Upload school data**) with **Make a sign-in account** ticked: every teacher gets one, and you get the list to hand out (Excel file or slips). The **Deans and Program Chairs** can be in the same workbook (its *Deans and Program Chairs* sheet) or come from a list of their own (**Accounts → Deans and Program Chairs from Excel…**): employee number, name, department and position (Dean or Program Chair; empty means Program Chair). Check **Accounts → Departments…** first: which programs are whose. For the others (IT staff), open **Accounts** and press **Add account**: their name, a username, their role and a temporary password (**Suggest** makes one). Give each person their username and temporary password; they choose their own password the first time they sign in. Add a second Super Admin or IT account too, so a forgotten password can always be reset.
3. Put in the data to schedule: upload the school's workbook (step 5), or, to try the app first, load a sample in **Settings → Testing tools**. Then open **Class Schedules → Generate Schedule**. The sample a first visit shows is only for looking around: until a workbook or a chosen sample is in, **Generate Schedule** is replaced by **Upload school data**.
4. To start over with sample data, a Super Admin or IT user can use **Reset Demo Data** in the sidebar (other roles do not see it). A sample loaded this way can be scheduled. Accounts are not affected.
5. To use a school's real data, a Super Admin or IT user opens **Class Schedules** and presses **Upload school data** in the *Set up with your school's data* card at the top. They download the blank template, fill it in, upload it, and then press **Generate Schedule** right below. The *Instructions* sheet in the template explains every column.

> **Tip:** ask everyone, at least the Super Admin and IT staff, to turn on **two-step sign-in** in **Settings → Your account**. It needs an authenticator app on their phone (Google Authenticator, Microsoft Authenticator or similar).

> **Tip:** a teacher's account follows the teacher by name, also when the teacher is renamed on the Faculty page. After uploading a school's data or resetting to sample data, check **Accounts**: a teacher account whose teacher is no longer in the Faculty list says *Not linked*, and that person sees no schedule until you edit the account and choose their teacher; if they have left, **Turn them off** turns those accounts off together.

### Moving data from the browser-only version

In the old version, download a password-protected backup (**Settings → Backup and restore**). Start the server version, set up the first Super Admin, then **Settings → Backup and restore → Restore** that file. Accounts are not in backups, so make them again on the **Accounts** page.

---

## How the server works

```
Browser (the screens, the AI)  ──JSON over http, this computer only──>  server/server.js  ──>  data\schedwiseai.db (SQLite)
  app.js: signs in, shows pages,                                         checks every request:        one file, never committed
  runs the scheduling engine                                             who is signed in, what their (.gitignore)
                                                                         role may do and may see
```

- **Built-ins only.** Node.js 24.16 or newer with nothing installed: `node:http` for the server and `node:sqlite` for the database. The server loads the app's own rule files (`accounts.js`, `departments.js`, `engine.js`, `datacheck.js`), so the screens and the server follow the same rules and the same tests check them.
- **This computer only.** It listens on `127.0.0.1` (and `::1`), so no other device can reach it and nothing travels over a network. It serves only the app's own files: never `data/`, `server/`, `.git/` or `test-data/`.
- **The AI still runs in the browser**, unchanged. The server stores the result.

### The database

Every kind of information has its own table, and the lists inside a record (a teacher's subject areas, the times of a request) have their own small tables, so every column holds one value (`server/db.js`).

**Locked on disk.** The server keeps this database in memory while it runs. On disk, `data\schedwiseai.db` is only ever an encrypted copy (`server/store.js`, `server/locked-file.js`): AES-256-GCM with a key made from the database password by PBKDF2-SHA256 (600,000 rounds, a random salt per file) and a new random IV for every write. A wrong password, or any change to the file, is refused, never misread. After every request that changed something, a new locked copy is written within a quarter of a second: first under another name, which then replaces the old file, so a power cut never leaves half a file. Opening the file in DB Browser for SQLite gives "file is not a database".

**Looking inside with DB Browser: an unlocked copy.** Double-click **`unlocked-copy.cmd`** (or run `start-server.cmd --unlocked-copy`), type the database password, and open **`data\schedwiseai-unlocked-copy.db`** in DB Browser for SQLite (Browse Data and Execute SQL work as usual). The locked database is only read, never written, so SchedWiseAI may be running meanwhile; a copy made earlier is replaced (close it in DB Browser first). The copy leaves out what would let someone sign in as somebody else: every two-step sign-in key reads "removed from this copy", and there are no sign-in sessions; both are wiped from the file, not just unlinked. The salted password hashes stay, since they cannot be turned back into passwords. **The copy itself is not locked**: anyone who can open the computer's files can read it, so delete it when you are done and empty the Recycle Bin. Until then, every start of SchedWiseAI warns about it in its window and records it in the security log ("An unlocked copy of the database is on this computer: …"). The copy is for looking; to bring data back, use a locked backup. The diagram below shows the tables.

```mermaid
erDiagram
  accounts ||--o{ sessions : "signs in with"
  accounts ||--o{ notification_reads : "has read"
  faculty ||--o{ faculty_subject_areas : has
  faculty ||--o{ faculty_days : "prefers (days)"
  faculty ||--o{ faculty_teaching_times : "teaches in"
  faculty ||--o{ faculty_slots : "unavailable / prefers (times)"
  faculty ||--o{ requests : files
  requests ||--o{ request_slots : covers
  schedules ||--o{ schedule_classes : contains
  subjects ||--o{ schedule_classes : "is placed as"
  faculty ||--o{ schedule_classes : teaches
  rooms ||--o{ schedule_classes : hosts
  time_slots ||--o{ schedule_classes : "at"
  notifications ||--o{ notification_reads : "read by"
```

| Table | Columns (main ones) |
|---|---|
| `faculty` | id PK, position, name, max_units, employment_status, academic_rank, id_number |
| `faculty_subject_areas`, `faculty_days`, `faculty_teaching_times` | faculty_id → faculty (cascade), position, area / day / time |
| `faculty_slots` | faculty_id → faculty (cascade), kind (unavailable / preferred), position, slot_id |
| `rooms` | id PK, position, name, type, capacity |
| `subjects` | id PK, position, subject_code, subject_name, section_name, program, required_specialization, room_type, units, enrolled_students, year_level, semester, school_year, category, fixed_slot_id, prerequisite_code, orangeapps_code, classin_code |
| `time_slots` | id PK, day, period, start_minutes, end_minutes, label (54 rows, from `engine.js`) |
| `schedules` | row_id PK, role (current / version), position, version_id, kind, generated_at, approval_status, approval_comment, fitness, feasible, elapsed_ms, and JSON for figures read whole: settings, violations, convergence, needs_regeneration, update_summary |
| `schedule_classes` | schedule_row_id → schedules (cascade), position, subject_id, faculty_id, room_id, slot_id, is_new (still waiting to be placed, unlike a class removed by hand) |
| `requests` | id PK, position, faculty_id, type, status, reason, date_from, date_to, created_at, decided_at, ended_at, subject_id, subject_text (the class it is about; none: all of them) |
| `request_slots` | request_id → requests (cascade), kind (blocked / preferred / added / added-preferred), position, slot_id |
| `notifications`, `notification_reads` | id PK, position, message, created_at, audience, faculty_id, about_request; who has read which (each person's own read marks) |
| `activity_log` | id PK, position, kind, detail, at |
| `accounts` | id PK, username UNIQUE, name, role, faculty_name, password_salt, password_hash, password_iterations, must_change_password, disabled, created_at, password_changed_at, totp_secret, totp_last_step, two_step_since, department (a Dean's or Program Chair's, one id of the list) |
| `sessions` | token_hash PK (a SHA-256 of the cookie, never the cookie itself), account_id → accounts (cascade), stage (code / signed-in), created_at, last_seen_at, pending_totp_secret |
| `signin_attempts` | key PK (a scrambled username), failures, locked_until, last_at |
| `security_log` | seq PK, id, at, kind, who, detail (the newest 500) |
| `settings` | key PK, value: the data's version, which data is loaded, the Dean or Program Chair overview's filter of earlier versions (kept, not used), periods per day, the list of departments and their programs, the Data Protection Officer, the privacy acceptance |

Positions keep every list in its order, ids keep their type, and a field the tables do not name is kept in the record's `extra` column, so nothing is dropped. Foreign keys are enforced for the parts of a record; a saved schedule version may still point at a subject that was later removed, as the app allows. A database made by an earlier version gets the columns added since when it is opened, and keeps everything it holds.

### The server's rules (API)

Every change must carry the header `X-SchedWiseAI: 1`, which another website cannot add, so other sites cannot send requests to it. Answers are JSON and never cached.

| Endpoint | Who | What |
|---|---|---|
| `GET /api/session` | anyone | Set-up needed? Signed in (as whom)? Waiting for a two-step code? The privacy notice details. |
| `POST /api/setup` | only while there are no accounts | Creates the first Super Admin; the privacy notice must be accepted (recorded and logged). |
| `POST /api/login`, `POST /api/login/code` | anyone | The password, then the code if two-step is on. The lockout is checked and everything is logged here. |
| `POST /api/logout`, `POST /api/session/touch` | signed in | Sign out (by hand or idle); "still active" once a minute while the person is active. |
| `GET /api/data` | signed in | The school's data and its version, **only what the role may see**. The Super Admin and IT staff, who save the data back, get all of it; a Dean or Program Chair gets their department's copy (`forChair` in `departments.js`; an empty one without a department); a Faculty Member gets their own teacher record and requests, the notifications meant for them, all subjects and rooms (platform codes only of the classes they teach), and the timetable (other teachers by number only), with no history or activity log. |
| `PUT /api/data` | Super Admin, IT; a Dean or Program Chair for their department | Replaces the data in one transaction. A Dean's or Program Chair's copy is **merged** into the whole data (`mergeChair`; `removed` declares the classes and teachers they deleted), refused with 403 and a line *Refused* in the security log when it reaches outside their department, and with 409 when something of theirs is missing from it; `refresh` in the answer says that they see other teachers now and should load their copy again. Refused if someone else saved since (version check), or if anything has the wrong type (the checks of a backup restore, `datacheck.js`). It can carry the security-log lines of the actions it saves, and renamed teachers, whose accounts then follow; a Super Admin's or IT staff member's save can also ask for teachers' accounts (`makeAccounts`, `followNames`) and for Deans' and Program Chairs' (`makeChairs`), and delete the accounts of the people not in a new workbook (`deleteAccounts`: the list "Replace your data?" showed and the file's employee numbers; the server works it out again from its own accounts and the data, refuses with 409 when it differs, and never deletes a Super Admin's, IT staff's or the person's own account), all in the same transaction, and the answer then has the list of new temporary passwords (and `deletedAccounts`). While the saved schedule is approved, a save that changes a class is refused unless it says so (`lock`: the subjects whose classes change, an unlock, or a restored backup) and the role may; approving and unlocking need the permission to approve (Super Admin). |
| `POST /api/requests` | Faculty Member, Super Admin, Dean or Program Chair | Files a leave or availability request. A Faculty Member's always goes to their own teacher, whatever the browser says, a Dean's or Program Chair's only to a teacher of their own department (otherwise refused and logged); the server writes the notification. A subject must be one of that teacher's classes in the current schedule, and the server writes its text. |
| `POST /api/notifications/read` | signed in | Marks notifications read for this account only, and only those it may see. |
| `/api/accounts…` (GET, POST, PUT, DELETE) | Super Admin, IT | List (never a password hash or two-step key), add (a Dean or Program Chair with exactly one department of the list, and the employee number as the username), edit, reset a password, turn off or on, delete, turn off someone's two-step. The rules of `accounts.js` (`checkChange`), checked here. |
| `GET`/`PUT /api/departments` | Super Admin, IT / Super Admin | The list of departments with their programs, and the programs the classes have. A change is checked (a program in one department only; one that has a Dean or Program Chair cannot be removed), logged, and puts the data's version up by one, so that a Dean's or Program Chair's older copy is refused (the answer has the version before and after, with which the Super Admin's own browser goes on). |
| `POST /api/chair-accounts` | Super Admin, IT | Accounts for Deans and Program Chairs, several at a time: `{ rows: [{ employeeNo, name, department, position }] }` (position: Dean or Program Chair, empty for a Program Chair). Each row is a new account, a Dean or Program Chair who has one (kept as it is; `kept` says when the list names another department or position), or exactly one error; one error and nobody is made. |
| `POST /api/teacher-accounts`, `…/passwords`, `…/delete-unlinked` | Super Admin, IT | Accounts for teachers, several at a time: for every teacher without one (or the named ones); new temporary passwords for those who have not chosen their own; deleting the Faculty Member accounts that belong to nobody in the list (turned off or not). The new passwords are in the answer, once; the database gets only their hashes. |
| `POST /api/me/password`, `/api/me/two-step/…` | signed in | Your own password (the current one is needed; wrong ones count toward the lockout) and two-step sign-in (the password, then a code from the app). |
| `GET /api/security-log` | Super Admin, IT | The newest 500 entries. |
| `GET`/`PUT /api/privacy` | anyone / Super Admin | The privacy notice details; the Data Protection Officer. |
| `POST /api/audit` | the roles each kind belongs to | One log line for an action done in the browser, such as downloading a locked backup. Only those kinds. |

**Other protections:** the session cookie is `HttpOnly` (page scripts cannot read it) and `SameSite=Strict`; only a SHA-256 of it is stored. A session ends after 15 minutes without a request and after 12 hours in any case. Bodies are limited to 64 KB (20 MB for the data). Every answer carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. A request must name this computer (`localhost`, `127.0.0.1` or `[::1]`): a website that points its own name at this computer ("DNS rebinding") is refused, so it cannot try passwords or set SchedWiseAI up first.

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

**On a locked schedule** (option `keepOthers`) step 3 never moves another class to make room: a class with no free spot keeps its place exactly, the Genetic Algorithm does not touch it either, and it is listed as not placed. The result is shown before it is applied, and what is applied is exactly what was shown.

In one check on 40 generated sample datasets (955 classes in total), where one teacher blocked a whole day, 77 classes had to move. The update moved exactly those 77 and respected the request in all 40 datasets, whereas a full regeneration moved 819 classes. Exact numbers vary from run to run because the algorithm is random.

### A new teacher's classes (`giveClasses`)

A fixed rule, not the Genetic Algorithm: a random answer could not be shown first and then applied as shown. Only classes of the teacher's subject areas, at times they are free and teach, never past their maximum units, in this order:

1. Classes nobody could teach until now, and new ones still waiting: the first free time (preferred days first) and, for a laboratory class, the smallest free lab that fits. A class removed by hand stays removed.
2. Classes whose teacher is no longer in the list.
3. Classes of teachers over their maximum, the most overloaded first, until they are within it.
4. Classes of the busiest teachers of the same areas (the largest share of their own maximum first), until the teacher carries the fair share: *their maximum × (all units of the teachers who share one of these areas ÷ all their maximums)*, as nearly as whole classes allow. Nobody gives so much that they end below the one who receives.

In steps 2 to 4 only the teacher changes. Ties go to the teacher's preferred days, then to the earlier time. Measured: on the expanded sample (30 generated schedules), a new teacher of Programming and Web Development gets 1 to 3 of the 48 classes (2 in 23 of the 30); on a school-sized workbook (137 teachers, 576 classes), a General Education teacher gets 3 classes, 9 of 18 units, from three different teachers, and 573 classes do not change. A full regeneration with one teacher more changed 40 to 47 of 48.

---

## Project structure

```
schedwiseai/
├── start-server.cmd        Double-click to start: checks Node.js, starts the server, opens the app
├── unlocked-copy.cmd       Double-click for an unlocked copy of the database, to look inside with DB Browser
├── index.html              Entry page: loads libraries, engine.js, importer.js, datacheck.js, accounts.js, departments.js, cipher.js, then loader.js
├── engine.js               The scheduling engine (Genetic Algorithm, rule checker, update logic)
├── importer.js             Reads and checks a school data workbook, and writes the template (no libraries)
├── datacheck.js            The checks on the school's data (a restored backup, and every save on the server)
├── accounts.js             The account rules: permission table, password hashing (PBKDF2-SHA256), two-step codes, lockout (no libraries)
├── departments.js          Departments and their programs; what a Dean or Program Chair sees and may change (no libraries; needs engine.js and accounts.js)
├── cipher.js               Locks backup files with a password: AES-256, HMAC-SHA256, base64 (no libraries; needs accounts.js)
├── app.jsx                 The user interface (React): all pages, forms and state. EDIT THIS ONE.
├── app.js                  app.jsx compiled to plain JavaScript by tools/build.html (do not edit)
├── loader.js               Starts the interface: app.js if it is up to date, otherwise compiles app.jsx
├── styles.css              Global styles, colours and print rules
├── server/                 The local server (Node.js built-ins only)
│   ├── server.js           Starts it: --port, --db, --open, --change-password, --unlocked-copy; this computer only
│   ├── node-check.js       Refuses a Node.js older than 24.16, saying which to install, before any password is asked
│   ├── start.js            Asks for the database password and unlocks the database, then serves
│   ├── ask.js              Asks for a password in the window, showing nothing while it is typed
│   ├── store.js            The database in memory, written back locked after every change
│   ├── locked-file.js      The locked file: AES-256-GCM with a key from the password (PBKDF2-SHA256)
│   ├── unlocked-copy.js    The unlocked copy for DB Browser, without two-step keys or sessions
│   ├── running.js          One server per database: the .running marker, and asking whether that server still answers
│   ├── app.js              The request handler: the app's files, the API's frame, security headers, size limits
│   ├── apis.js             The list of API parts below (the server and the tests use the same list)
│   ├── api-auth.js         Set-up, sign-in and the code step, sessions, your own password and two-step, privacy, the log
│   ├── api-accounts.js     Managing accounts (Super Admin and IT)
│   ├── teacher-accounts.js Accounts for teachers, several at a time (with an upload, or from the Accounts page)
│   ├── api-departments.js  The list of departments and their programs (Super Admin; IT staff read it)
│   ├── chair-accounts.js   Accounts for Deans and Program Chairs, several at a time (from Excel, or with an upload)
│   ├── api-data.js         The school's data (what each role receives, saving with the version check), requests, read marks
│   ├── lock.js             The lock on an approved schedule: which saves it accepts
│   ├── auth.js             Sessions, permissions, the lockout and the security log, shared by the API parts
│   ├── db.js               The SQLite database: the tables, and turning the app's lists into rows and back
│   └── shared.js           Loads engine.js, accounts.js, departments.js and datacheck.js into Node.js
├── data/                   The database, data\schedwiseai.db, locked with its password (made on the first start; never committed)
├── vendor/                 Third-party libraries and the Inter font, stored locally so the app works offline
│   ├── xlsx.full.min.js    SheetJS, reads and writes Excel files; loaded only when the school-data card needs it
│   └── qrcode.min.js       qrcode-generator, draws the two-step sign-in QR code; loaded only when two-step is being turned on
├── tools/
│   └── build.html          Rebuilds app.js after app.jsx changes (runs in a browser, no Node.js needed)
├── tests/
│   ├── engine.test.js      Automated tests for the engine (Node.js or browser, no libraries)
│   ├── importer.test.js    Automated tests for importer.js (Node.js or browser, no libraries)
│   ├── datacheck.test.js   Automated tests for datacheck.js (Node.js or browser, no libraries)
│   ├── accounts.test.js    Automated tests for accounts.js and departments.js (Node.js 19+ or browser, no libraries)
│   ├── ten-departments.js  A school with ten departments, for the tests
│   ├── cipher.test.js      Automated tests for cipher.js (Node.js 19+ or browser, no libraries)
│   ├── server.test.js      Automated tests for the server and its database (Node.js 24.16+, temporary databases only)
│   └── run.html            Runs the five browser test files in a browser page
└── docs/
    ├── FLOWCHART.md        Flowcharts of the optimization engine (full generation, scoring, update)
    └── TESTING_GUIDE.md    Step-by-step manual test plan, with a results sheet
```

Every file has detailed explanatory comments. Start with the header comment in `engine.js` (the algorithm) and `app.jsx` (a map of the whole UI file and a short React primer).

### After you change `app.jsx`

The app starts from `app.js`, a ready-compiled copy of `app.jsx`, because compiling JSX in the browser on every visit made the first screen take several seconds. After editing `app.jsx`:

1. With the server running, open `http://localhost:8080/tools/build.html`.
2. Press **Build app.js** and save the downloaded `app.js` into the project folder, replacing the old one.

If you forget, nothing breaks: `loader.js` sees that `app.js` was built from an older `app.jsx`, compiles `app.jsx` in the browser instead (a slower start), and says so in the browser console. The build page also tells you whether `app.js` is up to date.

---

## Function reference

### `engine.js`, the scheduling engine (exposed as `window.SchedEngine`)

| Function | Purpose |
|---|---|
| `buildTimeSlots()` | Creates the 54 weekly slots (Mon–Sat × 9 periods, 7:00 AM to 8:30 PM), each with its start and end (minutes after midnight), its time ("7:00-8:30 AM") and a label ("Mon 7:00-8:30 AM"). Sunday has none. |
| `timeRangeLabel(start, end)` | A 12-hour time range, with AM or PM written once when both times share it: "7:00-8:30 AM", "11:30 AM-1:00 PM". |
| `describeSlots(slotIds, slotById)`, `requestTimesText(request, slotById)`, `requestSubject(request)`, `newRequestText(request, teacherName, slotById)` | Times as short text grouped by day ("Fri P4–P6 · Sat (all day)"), a request's times ("Can't teach: Mon P1 · Prefers: Wed (all day)"), the subject it is about ("IT302 · BSIT-3A", or nothing), and the notification about a new request. Shared by the screens and the server, so both say the same. |
| `cleanIdNumber(text)`, `idNumberKey(text)`, `checkIdNumber(text)` | A teacher's ID number: tidied, as a key to compare two (capitals and spaces do not matter), and what is wrong with one. |
| `PLATFORMS`, `cleanCode(text)`, `checkCode(text)`, `codesOf(section)`, `withCodes(section, codes)`, `sameButCodes(a, b)` | The platform codes of a class: the platforms (OrangeApps, ClassIn), a code tidied (text, at most 40 characters), what is wrong with one, the codes a class has, a copy with other codes, and whether two versions of a class differ in nothing but their codes. |
| `clockLabel(minutes)` | Turns minutes after midnight into a 12-hour time, for example 780 → "1:00 PM". |
| `halfHourRows()` | The weekly grid's 27 rows, one per 30 minutes from 7:00 AM to 8:00 PM, each with its period and whether it is the period's first row. |
| `qualifiedFaculty(faculty, section)` | Ids of teachers whose specializations match the subject. |
| `validRooms(rooms, section)` | Ids of suitable rooms. Online classes return the "Online" pseudo-room. |
| `isOnline(section)` | Whether a subject is an online class. |
| `randomGene(...)` | One random assignment for a subject (respects qualification, room type and fixed time). |
| `greedySeed(...)` | Builds the first, mostly conflict-free schedule (the constraint-based seed), giving each subject to the qualified teacher with the most room left under their maximum units, at the free time that spreads the week best. |
| `sectionKey(section)` | Which students a class is for: program, section name, semester and school year, ignoring capitals and extra spaces. Two classes with the same key cannot be at the same time. |
| `countViolations(...)` | The rule checker. Returns a count per rule and a `total`; classes removed by hand (`unscheduled`) and new ones no update has placed yet (`waiting`) are counted apart. |
| `averageUnits(faculty, sections, genes)` | All assigned units ÷ number of teachers. A teacher's load is called light below half of it; the server works it out for a Faculty Member, who does not receive the other teachers' records. |
| `upgradeSlotId(id, oldPeriods)` / `upgradeSlotList(ids, oldPeriods)` | Convert times saved when days had six periods so they keep their day and period; a whole old day becomes the whole new day. |
| `TEACHING_TIMES`, `canTeachAt(teacher, slot)` | The three teaching times (Morning P1–P3, Afternoon P4–P6, Evening P7–P9) and whether a time is inside a teacher's teaching time (always, when they have none). |
| `whyNotAt(...)` | What stops a class from being at a given time: the teacher is unavailable or already teaches then, its section already has a class then, no suitable lab is free, or the subject has a fixed time. The app uses it to explain update results and to warn in the request form. |
| `fitness(...)` | Scores a schedule (see the table above). |
| `runGA(...)` | The Genetic Algorithm. Returns the best schedule plus its convergence history. |
| `findConflictingIndices(...)` | Which classes currently break a rule, i.e. what an update must move. |
| `repairSchedule(...)` | Incremental update: moves only affected classes. Returns the changes made. With `keepOthers` (a locked schedule) no other class ever moves, and `unplaced` lists the classes that fit nowhere. |
| `isLocked(schedule)` | Whether a schedule is locked: it is while it is approved. |
| `giveClasses(...)`, `withPicks(genes, sections, picks)` | The classes a teacher could take over (see above), with their load, maximum, fair share and, when there are none, why; and the schedule with the chosen ones given. |
| `generateSyntheticData(...)` | Builds solvable sample data from a random seed. |
| `currentSchoolYear()` / `schoolYearOptions()` | School year labels such as `2026–2027`. |
| `scheduleStage({ canGenerate, result })` | Where this term's schedule stands, for the Super Admin's Overview: `upload`, `generate`, `review`, `rejected`, `update` or `approved`, and which of the four steps that is. A change waiting for *Update affected classes* always comes first. |
| `dayText(when, now)`, `shortWhen(when, now)` | A day as the Overviews and the Schedule history say it ("Today", "Yesterday", "Nov 30", "Dec 31, 2025" in another year), and the same with the time ("Today, 1:37 PM"). |
| `loadSentence(buckets, total)`, `andList(items)`, `requestAsk(type)`, `pageNumbers(page, pageCount)` | The teaching load in one sentence (a problem first, otherwise how many teachers are balanced), a list in words ("Mon, Tue and Wed"), what a request asks for ("asks for leave"), and the page buttons of a list (`[1, "…", 9, 10, 11, "…", 20]`: at most seven, the first and last page always). |

### `datacheck.js`, the checks on the school's data (exposed as `window.SchedData`)

| Function | Purpose |
|---|---|
| `checkData(data, { where })` | `null`, or a message saying what is wrong: every list and every field a page shows must have the right type, ids must not repeat, a schedule must match its subject list, and the settings must be valid. Restoring a backup uses it (`where`: "the backup"), and the server runs it on every save ("the data"). It never changes the data. |
| `employmentStatusOf(value)` | A teacher's employment status as it is kept now: Contractual (no longer used since 2026-12-03) is Part-time, anything else stays. The browser and the server both read saved data through it, so a Dean's or Program Chair's copy and the data it is compared with agree. |

### `importer.js`, the school data workbook (exposed as `window.SchedImport`)

It works on plain rows (one array per spreadsheet row), so it needs no spreadsheet library and is tested on its own. The app turns the `.xlsx` file into rows with SheetJS first.

| Function | Purpose |
|---|---|
| `SHEETS`, `ALL_SHEETS`, `DEANS_SHEET`, `knownSheet(name)`, `COLUMNS`, `LIMITS` | The template: the sheet names (the school's data; and with the Deans and Program Chairs, `DEANS_SHEET`, whose older names *Deans and Program Heads* and *Chairs* are still read), every column (header, required or not, example) and the limits (5 MB file, 2,000 rows per sheet, 120 characters of text). |
| `parseWorkbook(sheets, { schoolYear, shown, dates, departments, accounts })` | Checks every row and turns a correct workbook into the app's faculty, subjects and rooms, and lists its Deans and Program Chairs (`chairs`: employee number, name, department and position). Returns `{ ok, data, chairs, counts, errors, warnings, notes }`; each problem names its sheet, Excel row and column. Columns are found by name in any order, `EXAMPLE` rows and blank rows are skipped, and any error means `data` is `null`. `shown` and `dates` say how Excel shows the cells (for ID numbers). |
| `parseChairs(sheets, { departments, accounts, teachers, shown, dates })`, `chairsSheet(names)`, `chairsTemplateRows({ departments })` | A list of only the Deans and Program Chairs (the sheet *Deans and Program Chairs*, *Deans and Program Heads* or *Chairs*, or the first one; the Position column is optional): who is new, who has an account, and one error for each bad row (`DEP.chairPlan`); and its template. |
| `templateRows({ departments })` | The blank template: an *Instructions* sheet and the three data sheets with `EXAMPLE` rows; with the departments, the *Deans and Program Chairs* sheet too, with its Position column (a sheet still called *Deans and Program Heads* or *Chairs* is read the same way: `knownSheet`). |
| `currentDataRows(data)` | The current faculty, subjects and rooms (and the Deans and Program Chairs with their positions, when given) in the template's layout, so they can be edited and uploaded again. |
| `codesRows(sections, infoOf)`, `parseCodes(sheets, sections, { shown, dates })`, `codesSheet(names)`, `CODES_SHEET` | The list of class codes: its rows; and a filled list checked against the classes: `{ ok, errors, warnings, changes, counts }`, with no change when anything is wrong. Only the subject code, the section and the codes are read back, in columns of any order; an empty cell changes nothing. |
| `codesLost(before, after)`, `TEXT_COLUMNS`, `textColumns(sheet)` | How many classes have a code that new data does not have for them; and the columns of downloaded files that Excel must keep as text. |
| `parseWholeNumber()`, `parseDayList()`, `parseSlotList()` / `formatSlotList()`, `parseTeachingTime()` / `formatTeachingTime()`, `parseYearLevel()`, `parseSemester()`, `parseSchoolYear()`, `canonical()` | Read one cell: numbers, days (`Mon; Wed`), unavailable times (`Sat; Mon P1; Fri P4-P6`), teaching times (`Morning; Evening`), year level, semester and school year; `canonical()` compares names ignoring capitals and extra spaces. |

### `accounts.js`, sign-in accounts (exposed as `window.SchedAccounts`)

The server uses this file for every account rule, and the screens use it for quick answers before asking the server. The server keeps the accounts, the lockout record and the security log in its database, apart from the school's data, so Reset Demo Data, uploads and backups never touch them. (The `load…`/`save…` functions below keep these in browser storage; they are from the browser-only version, and the server version does not use them.)

| Function | Purpose |
|---|---|
| `makeAccount(input, accounts)` | Checks a new account (name, username, role, teacher for a Faculty Member, department for a Dean or Program Chair, password) and stores a random salt and a PBKDF2-SHA256 hash (100,000 rounds), never the password. |
| `verifyPassword(account, password)`, `withNewPassword(account, password, mustChange)` | Check a password; replace it with a new salt and hash (a temporary one when `mustChange` is true). |
| `hashPassword()`, `pbkdf2Sha256()`, `sha256()` | The hash. The browser's `crypto.subtle` is used when the page has it; a page served over plain `http://` on a school network has none, so the same calculation is also written in plain JavaScript (same result, about 0.2 s instead of 0.03 s). |
| `checkUsername()`, `checkPassword()`, `checkName()` | Usernames: 3–32 letters, digits, `.`, `-` or `_`, unique ignoring capitals. Passwords: 8–128 characters, not only spaces, not the username. |
| `PERMISSIONS`, `canSeePage(role, page)`, `can(role, action)` | **The permission table**: the pages and the actions (`editSchedule`, `approveSchedule`, `decideRequests`, `seeRequestNotices`, `seeWholeTimetable`, `search`, `uploadData`, `backup`, `testingTools`, `makeTestConflicts`, `resetData`, `manageAccounts`, `manageAdmins`, `viewSecurityLog`, `editPrivacyNotice`) each role has. The sidebar, every page and every button ask it; nothing else decides by role. |
| `isScoped(role)`, `checkDepartment(id, departments)`, `checkEmployeeNumber(number, accounts)` | Whether a role sees one department's data only (the Dean and the Program Chair: `scope` in the table; `DEPARTMENT_ROLES` lists them); exactly one department of the list; and an employee number that gives a username nobody has. |
| `canGiveRole(actorRole, role)`, `canManageAccount(actorRole, targetRole)` | Super Admins and IT staff manage accounts, but only a Super Admin gives the Super Admin role or changes a Super Admin's account (otherwise IT staff could make themselves a Super Admin, or reset one's password and sign in as them). |
| `checkChange(accounts, actorId, targetId, change)` | The checks for each account change (edit, password, role, turn off, delete): the rules above, always one active Super Admin, and nobody can delete, turn off or change the role of their own account. |
| `linkedFaculty(account, faculty)`, `relinkAfterRename()`, `filterAccounts(accounts, filter, { faculty, departments })`, `ACCOUNT_STATUSES` | The teacher a Faculty Member account belongs to (by name, ignoring capitals and extra spaces; never another teacher), and keeping the link when a teacher is renamed. The Accounts list's search and filters: `{ text, role, department, status }` (each "" for any; department an id or "none"; status active, password, off, twoStep or notLinked), sorted by name; a value it does not know matches nothing. |
| `teacherUsername()`, `usernameFromId()`, `usernameFromName()`, `teacherAccountPlan()`, `uploadAccountsPlan()`, `renamesByIdNumber()`, `newTempPassword()` | Accounts made for teachers: the username (ID number, else first letter and last name), who needs an account, what an upload means for the accounts, which account follows a changed name (only when it is clearly the same person, so rows shifted in a workbook never hand an account to somebody else), and a temporary password. |
| `ROLE_LABELS`, `roleLabel(key)`, `oldAccounts(accounts, after, deanNumbers, meId)` | What a person reads for each role (Super Admin, Dean, Program Chair, Faculty Member, IT Professional/Staff; the stored names `admin`, `dean`, `chair`, `faculty`, `it` never change, so an older account's `chair` now reads Program Chair); `roleCount(roles)` says how many of each in words ("1 Dean and 2 Program Chairs"). The accounts a new workbook deletes when its box is ticked: a Faculty Member's that belongs to no teacher of the new list, and a Dean's or Program Chair's whose employee number is not on a sheet that lists some; never a Super Admin's, IT's or the uploader's. `uploadAccountsPlan(before, after, accounts, deans, meId)` gives that list as `old`. |
| `canSeeNotification(n, role, facultyId)`, `isUnreadFor()`, `markReadFor()`, `forStaffOnly()` | Who may see a notification (the Super Admin sees all, a Dean or Program Chair those the server gives them; a Faculty Member sees schedule news and their own requests; IT staff see schedule news and data notices, never a teacher's request; older notifications that do not say who they are for stay with the Super Admin, Deans and Program Chairs), each person's own read marks, and making earlier notifications staff-only when the school's data is replaced. |
| `normalizeAccounts()`, `loadAccounts()`, `saveAccounts()`, `loadSession()`, `saveSession()` | Tidy a list of accounts, dropping any damaged entry (including a damaged two-step key, rather than quietly turning two-step off); the browser-storage versions of the accounts and of who is signed in (not used with the server). |
| `newTotpSecret()`, `checkTotp(secret, code, now, lastStep)`, `totpCode()`, `hotp()`, `otpauthUri()` | Two-step sign-in (TOTP, RFC 6238: HMAC-SHA1, 30-second steps, 6 digits): a random 20-byte key shown as 32 letters, and checking a typed code. Codes from 30 seconds before or after are accepted for clock differences, and a code whose time step is not newer than the last one used is refused, so each code works once. `otpauthUri` is the link a QR code would hold. |
| `sha1()`, `hmacSha1()`, `base32Encode()`, `base32Decode()` | What the codes are made from, in plain JavaScript (the browser's `crypto.subtle` is missing on plain `http://`), tested against the published test values. |
| `SIGNIN_LIMIT`, `signInStatus(guard, username, now)`, `afterFailedSignIn()`, `afterSignIn()`, `loadSignInGuard()`, `saveSignInGuard()` | The lockout: 5 wrong attempts in a row lock a username for 5 minutes; a lock that has run out starts the count again, and a sign-in clears it. The record keeps only a scrambled form (SHA-256) of each username, never the typed text, and forgets a username with no lock and no wrong attempt for a day. |
| `addSecurityEvent(log, event, now)`, `loadSecurityLog()`, `logSecurity(kind, who, detail)` | The security log: entries `{ id, at, kind, who, detail }`, newest first, the newest 500 kept. |

### `departments.js`, departments and their Deans and Program Chairs (exposed as `window.SchedDepartments`)

The server enforces these rules, the browser and the tests use the same code. All of it is pure: data in, data out.

| Function | Purpose |
|---|---|
| `DEFAULT_DEPARTMENTS`, `checkDepartments()`, `cleanDepartments()`, `newDepartmentId()`, `findDepartment()`, `departmentByName()` | The list `{ id, name, programs }` a new database starts with; what is wrong with a changed one (a program in two departments, two with one name, …); tidied as it is kept. |
| `departmentOf(section, departments)`, `programsOf()`, `teacherDepartments()`, `scopeOf(data, departments, id)` | Whose a class is (its program's department); the programs the classes have; every teacher's departments; and what is one department's: its classes, its own teachers and the shared ones. |
| `forChair(data, departments, id)`, `dataFor(account, data, departments)` | The copy a Dean or Program Chair receives: their classes and places, their own teachers, shared teachers with only what scheduling needs, rooms, their teachers' requests and notices, and other departments' classes as anonymous `busy` times. |
| `mergeChair(stored, sent, departments, id, { removed, renamed })` | What a Dean or Program Chair sends, merged into the whole data: `{ data, renamed }`, `{ refused: why }`, or `{ stale: true }` for an incomplete copy. The schedule's figures and "what changed" are worked out here, not taken from the copy. |
| `sameTeachers(copy, sent)` | Whether the teachers in a Dean's or Program Chair's browser are still the ones they see. |
| `POSITIONS`, `positionRole(text)`, `chairPlan(rows, accounts, departments, { teachers })` | The words the Position column may say (Dean, College Dean; Program Chair, Program Head, Chair, Chairperson, Department Chair, …) and the role each means (`dean` or `chair`; empty is `chair`, anything else `null`). The Deans and Program Chairs in an Excel list: new accounts (with their role), kept ones (`differs`, `positionDiffers`: the list names another department or position), and exactly one error for each bad row. |
| `engineView(copy)`, `conflicts()`, `affected()`, `repair()` | What a Dean's or Program Chair's copy gives to the engine (with the stand-ins for what other departments hold), its conflicts, the classes that need another place, and an update that moves only those. Without `busy` (the Super Admin) they are the engine's own. |

### `cipher.js`, password-protected backups (exposed as `window.SchedCipher`)

| Function | Purpose |
|---|---|
| `protectText(text, password, { iterations })` | Locks a backup's text with a password: PBKDF2-SHA256 (600,000 rounds, random 16-byte salt) gives a master key, from which HMAC-SHA256 makes an encryption key and a check key; the text is encrypted with AES-256 in CTR mode (random 16-byte IV), and HMAC-SHA256 covers the settings, salt, IV and ciphertext. Returns the object saved as the file (`kind: "password-protected backup"`). |
| `openProtected(file, password)`, `isProtected(file)` | Checks the integrity code first, then decrypts: `{ text }`, or `{ error }` with `wrong-password` (also any change to the file), `damaged` or `newer`. `isProtected` tells a locked file from an older plain backup. |
| `aesEncryptBlock()`, `aesCtr(key, iv, data)`, `hmacSha256(key, message)`, `toBase64()`, `fromBase64()` | AES-256 (FIPS-197) and CTR mode (NIST SP 800-38A), HMAC-SHA256 (RFC 2104) and base64, in plain JavaScript because a page on plain `http://` has no `crypto.subtle`. The tests check them against the published test values and against the browser's own `crypto.subtle`. |

### `server/`, the server (Node.js)

| Piece | Purpose |
|---|---|
| `server.js` | `node server/server.js [--port 8080] [--db data/schedwiseai.db] [--open] [--change-password] [--unlocked-copy]`: first checks this Node.js (`node-check.js`), then asks for the database password in the window, then serves on this computer only; closing the window, Ctrl+C or Ctrl+Break write the last change before it stops. |
| `node-check.js`: `nodeProblem(sqlite, version)`, `thisNodeProblem()` | Whether this Node.js can keep the locked database: its `node:sqlite` must have `serialize` and `deserialize` (Node.js 24.16 or newer; Node.js 22 has neither). `null`, or the message saying which Node.js to install. `start-server.cmd` runs it first (`node server/node-check.js` exits 1 with the message), and `server.js` checks before anything else, so an older Node.js never asks for a password. Plain old JavaScript, so even a very old Node.js can say so. |
| `start.js`: `start({ port, dbFile, changePassword, unlockedCopy, ask, say })` | Unlocks the database before anything listens: a locked file asks for its password (5 tries, then it stops and changes nothing); no file, or an unlocked one, asks for a new password twice and locks it; any other file is refused. Logs the start in the security log, and warns and logs while an unlocked copy exists. While another server runs with the same database, a start (`ALREADY_RUNNING`) or a password change (`RUNNING`) is refused before any password is asked. Returns `{ url, stop }`; with `changePassword`, `{ changed: true }`; with `unlockedCopy`, `{ copied: file }`. |
| `unlocked-copy.js`: `copyFileFor(dbFile)`, `writeUnlockedCopy(db, dbFile)` | The unlocked copy for DB Browser, beside the database (`schedwiseai-unlocked-copy.db`): two-step keys replaced by "removed from this copy" and no sessions, wiped with `secure_delete` and `VACUUM`. A copy held open by another program gives a clear message. |
| `running.js`: `writeMarker(dbFile, { port, instance })`, `findRunning(dbFile)` | One server per database. A running server keeps `<database>.running` (its port and a random id, which `/api/health` also returns) and removes it after its last write when it stops. `findRunning` asks that port whether the same server still answers (2 seconds at most); a marker without that answer was left by a killed server and is removed. |
| `store.js`: `openStore(file, password)`, `createStore(file, password)` | The database in memory: `noteChanges()` writes a new locked copy within 250 ms of a change, `flush()` at once, `changePassword()`, and `close()`, which writes the last change. Converting an unlocked file also deletes its `-journal`, `-wal` and `-shm` files. |
| `locked-file.js` | `lock()`, `unlock()`, `kindOf()` (locked, an unlocked SQLite file, or something else) and `checkNewPassword()` (at least 12 characters). |
| `ask.js`: `askHidden(question)` | A password typed in the window with nothing shown (Backspace works; Ctrl+C stops). When the input is piped, as in the tests, the next line is the answer. |
| `app.js`: `createApp({ db, root, now, apis })` | The request handler: only the app's own files; the API's routes, with the `X-SchedWiseAI` rule, size limits, JSON answers that are never cached, and the security headers. `now` is a clock the tests can move. |
| `auth.js` | Sessions (`readSession`, `requireAccount`: 15 minutes idle, 12 hours at most; a must-change account may only choose its password), `requirePermission` (the permission table), the lockout, `checkOwnPassword`, `checkAudit`, and `logEvent`, which writes every security-log line with who did it taken from the session. |
| `api-auth.js`, `api-accounts.js`, `teacher-accounts.js`, `api-departments.js`, `chair-accounts.js`, `api-data.js` | The routes in the API table above. `forFaculty(data, account)` in `api-data.js` is what a Faculty Member receives. |
| `lock.js`: `checkLock(before, after, lock, role)`, `lockEvent()` | Whether a save may go ahead while the saved schedule is approved, and who may approve: `null`, or why not. Classes are compared by subject, so a deleted subject changes nothing else. `lockEvent` is the security-log line the server writes itself when a save that unlocks, approves or changes a locked schedule brings none. |
| `db.js` | `prepareDatabase(db)`, `openDatabase(file)`, `saveSchoolData(db, data)` (everything in one transaction; the version goes up by one), `loadSchoolData(db, { readerId })`, and the accounts, sessions (only a SHA-256 of each token), lockout, security-log and read-mark tables. |

### `app.jsx`, the interface

| Piece | Purpose |
|---|---|
| `api.get(path)`, `api.send(method, path, body)` | Every call to the server: the session cookie and the `X-SchedWiseAI` header are sent, the answer is JSON, and a refusal throws `{ status, message, body }` with the server's own words (status 0 when the server cannot be reached). |
| `App()` | Who is signed in, from the server (`GET /api/session`): the set-up screen, the sign-in screen with the code step, "choose your own password", or the school's app; `ServerDownScreen` when the server is not running. Also the idle sign-out (measured by the clock; it ends the server session too) and the "still active" message to the server once a minute while the person is active. |
| `SchoolLoader`, `SchoolApp()` | Loads the school's data from the server (`dataFromServer`), then holds all data and actions: generate, update, edit, approve, requests, notifications, history. Every change is saved to the server half a second after the last one, with the version it was based on; if someone else saved first, the newest data is loaded and a message says the last change was not saved. `audit()` lines travel with the save they belong to. A Faculty Member's app never saves the whole data: it files requests and read marks on their own. |
| `SetupScreen`, `SignInScreen`, `ChangePasswordScreen` | The first Super Admin account, signing in (the password, then the 6-digit code for an account with two-step sign-in), and choosing one's own password after a temporary one. The server checks each and keeps the lockout; the messages are its own. |
| `countFailedAttempt()`, `lockedText()` | Count a wrong password or code toward the lockout and record it; the "Too many wrong attempts" message. |
| `IdleWarning` | The *Still there?* box in the last minute before the idle sign-out. |
| `ChairsModal`, `DepartmentsModal` | Accounts → **Deans and Program Chairs from Excel…** (template, check, the accounts to hand out) and **Departments…** (the list and the programs of each; Super Admin). |
| `AccountsPage`, `AccountModal`, `ResetPasswordModal` | Accounts (Super Admin and IT): the list with each account's role, teacher or department and status (and a *Two-step* label), a search box and filters for role, department and status (`SA.filterAccounts`), and adding, editing, resetting, turning off or on, turning off two-step sign-in, and deleting. |
| `NewAccountsModal`, `AccountSlipsPrint`, `UploadAccounts` | The list of new temporary passwords (kept nowhere; closing it unsaved asks first), its printed slips, and what an upload means for the accounts in "Replace your data?". |
| `SecurityLogCard` | The security log under the accounts list (Super Admin and IT): filter by kind, search, Export CSV, 50 entries at a time. |
| `YourAccountCard`, `TwoStepSection` | Settings → *Your account*: who is signed in, changing one's own password, and turning one's own two-step sign-in on (the password, then the QR code and setup key, then a code to confirm) or off (the password). A wrong password in either counts toward the lockout. |
| `SetupKeyStep`, `QrCode`, `loadQrLibrary()` | The first step of turning two-step on: the key as a QR code (the `otpauth://` link from `otpauthUri`, drawn as one SVG path with the white border scanners need) and as 32 letters. The QR library is loaded only here; if it cannot be loaded, only the key is shown and the words say so. |
| `chairPart()`, `SharedBadge`, `whyNotAt()` | A Dean's or Program Chair's copy in `SchoolApp`: their department and other departments' busy times, through which every call of the engine goes; a shared teacher's mark; and why a class cannot be at a time, another department's classes included. |
| `DashboardPage` | Dispatches to `AdminOverview`, `ChairOverview`, `FacultyOverview` or `ITOverview` (or `OverviewNote`, a sentence, for an account with nothing to show yet). |
| `OverviewHeading`, `Panel`, `CountBadge` | The Overviews' parts: the greeting with the date and the role's buttons; a white box with its title, the number of things waiting in it and an optional link. |
| `ScheduleCard`, `WaitingForYou`, `TeachingLoadPanel`, `NotificationsPanel` | The Super Admin's Overview: *This term's schedule* (the four steps and the next one's button, from `scheduleStage`), the requests and problems that wait, the load in a sentence (`loadSentence`), and the notifications, 5 a page with Previous, the page numbers (`pageNumbers`) and Next. |
| `NextClassCard`, `WeekSummary`, `MyWeek`, `MyRequestsPanel`, `MyDetailsPanel`, `ScheduleNotice` | The Faculty Member's Overview: the next class or the class in progress (with its codes and Copy buttons), *This week*, *My week* (Monday to Saturday; on a phone the free days fold into one sentence), the requests, the teacher's details, and the notice when the schedule is still under review or needs an update. |
| `SchedulesPage` | Weekly grid in 30-minute rows with each time on its line, by-faculty view, approval panel (with **Unlock…** while it is locked), update banner and the "What changed" panel. |
| `ChangePreviewModal`, `GiveClassesModal`, `commitChange()` | A change that is shown before it is made: the update of a locked schedule, and Give classes with its ticks. Apply makes exactly what is shown, tells each teacher concerned, and declares the classes in the save (`wantLock`). When the data changes while a list is open, it closes and says so. |
| `lockedText()`, `LockedNote`, `refuseLocked()`, `whyUnplaced()`, `changeTexts()` | Why something is refused while the schedule is locked; why a class found no place and what would help; and a change in words ("Mon 7:00-8:30 AM · Ana Cruz → Wed 10:00-11:30 AM · Ana Cruz"). |
| `ClassCodesModal`, `ClassCodesButton`, `handleDownloadCodes()`, `handleApplyCodes()`, `tellCodes()` | The Class codes window: the list to download, the check of the filled one (made again when the classes change while it is open), and Apply, which makes exactly the changes shown, with one line in the security log and a notification for each teacher concerned (one for everybody when there are more than ten). |
| `ClassCodes`, `CopyButton` | A class's platform codes in one line with Copy buttons: in My Schedule and under By Faculty (the teacher's Overview shows the next class's codes the same way). |
| `GridClassLines`, `GridTimeLabel`, `WeeklyGridPrint` | A class on the Weekly Grid (its time, with "Moved" or "New teacher"; class; teacher; room), on screen and on paper. `GridTimeLabel` is a time of the screen grid, centred on its line. `WeeklyGridPrint` is the grid on paper: one row per period (a row can continue on the next page, and a card is never split), drawn only while the browser is printing, so a big timetable is not drawn twice on screen. |
| `courseOptions()`, `sectionOptions()`, `inCourseView()`, `CourseViewBar` | The course and section view of the one timetable: the courses (each class's Program) and a course's sections in natural order, whether a class is in the chosen view (a class with no section name shows only under "All sections"), and the Course and Section filters above the Weekly Grid. The choice is remembered per account (`loadCourseView`, `saveCourseView`). |
| `sectionTimetables()`, `SectionTimetablesPrint` | "Print section timetables": one page per section of the chosen course, with each class's subject, room and teacher in a Monday–Saturday × nine-period table, headed by the section, course, semester and school year. With codes, a table of the section's classes follows (code, course, units, day, time, room, the two platform codes, teacher; in week order): on the same page when it fits, otherwise whole on the next. |
| `AvailabilityRequestModal`, `SlotPicker`, `RequestSubject` | The day-and-period request form, with the list of the teacher's classes it can be about, and the line that shows that subject with a request. |
| `FacultyPage`, `SubjectsPage`, `RoomsPage` | Data tables with import/export. |
| `DepartmentsPage`, `ReportsPage`, `ConflictsPage` | Analysis pages. |
| `HistoryWindow`, `PieChart`, `LoadBar` | The Schedule history window (Super Admin, from Class Schedules) with its pie of how the versions were made; the load bar in each row of the Faculty page (its tooltip says the load status and why; the Status column, `EmploymentPill`, is Full-time or Part-time). |
| `makeTestConflict()` | Testing tools: breaks one rule in the current schedule on purpose, without undoing earlier test conflicts, and explains what it changed. |
| `generateExpandedData()` (engine) | The expanded multi-program sample. Seeded, so the same seed gives the same data. |
| `loadStatusFor()`, `LOAD_RULES` | The single rule for a teacher's workload status: Overloaded (above maximum), Near capacity (80% or more), Underloaded (0 units), Light load (fewer than half the average units per teacher), otherwise Balanced. Every page uses it, so they always agree. |
| `GlobalSearch` | The top-bar search: faculty, subjects and rooms (own classes for a Faculty Member). |
| `Modal`, `Field`, `FormError`, `wholeNumberError()` | Pop-up dialogs (Esc closes, focus is managed), labelled form fields, and the form error messages and number checks. |
| `AppErrorBoundary` | If a page fails to draw, says so with *Try again* and *Sign out* instead of showing a blank page. |
| `normalizeData()` | Upgrades data saved by older versions so nothing is lost. |
| `makeBackup()`, `parseBackup()` | Build the backup file, and check a chosen file before it replaces any data. |
| `BackupPasswordForm`, `RestorePasswordModal`, `openBackupText()` | The password a backup is locked with (typed twice; Settings, and "Download a backup first" before replacing data), the password a locked backup asks for when restoring, and opening a chosen file that may be locked (a wrong password changes nothing). |
| `PrivacyNotice`, `PrivacyNoticeModal`, `PrivacyCard` | The privacy notice under the Data Privacy Act (on the set-up and sign-in screens and in Settings), and the Settings card where a Super Admin names the Data Protection Officer. The server keeps that and the set-up acceptance, apart from the school's data (`GET`/`PUT /api/privacy`). |
| `downloadCSV()`, `parseCSV()` | CSV export and import helpers. |
| `SchoolDataCard`, `UploadIssueList`, `handleApplySchoolData()` | *Set up with your school's data* at the top of Class Schedules (Super Admin and IT): what data is loaded, **Upload school data** to open the three steps, the check result grouped by sheet, the "Replace your data?" dialog (with the accounts to make), and replacing the data. |
| `loadSheetLibrary()`, `readWorkbookFile()`, `downloadWorkbook()` | Load SheetJS on first use, read a chosen `.xlsx` file into rows, with the texts Excel shows and which cells are dates (refusing files over 5 MB, files that are not Excel workbooks, and sheets with something past row 2,001 or column CV), and save rows as an `.xlsx` file, with the code columns formatted as Text (`keepAsText()`). |
| `SampleDataBanner` | "You are looking at sample data." on the Super Admin and IT overviews, with a link that opens the school-data card on Class Schedules (on Settings for IT staff, who have no Class Schedules). On the starting sample it adds "Upload your school's workbook to generate a schedule." |
| `canGenerateFrom()`, `NeedsWorkbookNote` | Whether a schedule may be generated: from the school's uploaded data, or from a sample loaded on purpose (Testing tools or Reset Demo Data), never from the sample a first visit starts with. Where Generate Schedule would be, the note asks the Super Admin to upload the workbook (with the button). |
| `subjectAreasOf()` | The school's subject areas, taken from the data (every teacher's and every subject's). The forms, Departments and Reports use it. |

---

## Testing

**Automated (engine):** 77 tests in `tests/engine.test.js` cover the employment statuses (Full-time and Part-time; the samples otherwise exactly as before), the time slots (nine a day, to 8:30 PM) and their 12-hour labels, the 30-minute grid rows, converting times saved with six periods a day, teaching loads (nobody over their maximum while a qualified teacher has room, in a full run and in an update), every rule in the rule checker (including a section with two classes at once, and a class outside its teacher's teaching time), teachers kept inside their teaching time in a full run and in an update, the sample-data generators, full generation (checked by a second, independent rule checker on 10 sample datasets plus the multi-program sample, online rooms, fixed times, unavailable times, no section with two classes at once, classes spread over the week rather than piled onto Monday, and over the whole day, evening included) and the incremental update (only affected classes move, never into a time when their section already has a class; a class asked onto another day stays on that day when the exact time is taken; a class that only needs a new room keeps its time; an evening time the teacher asked for is used; on a locked schedule no other class ever moves, and a class that fits nowhere keeps its place), the classes a new teacher would get (each step and its order, every limit, the same list twice, no rule broken on 10 schedules), plus `whyNotAt`, which names what blocks a time, and the shared text and load helpers (`describeSlots`, `requestTimesText`, `requestSubject`, `newRequestText`, the ID number rule, `averageUnits`), and the Overview's sentences: where the term's schedule stands (`scheduleStage`, each of its stages, a waiting update first), dates as "Today", "Yesterday", "Nov 30" or with another year (`dayText`, `shortWhen`), the load in one sentence (`loadSentence`), lists in words (`andList`) and what a request asks for (`requestAsk`), and the page buttons of the Overview's notifications (`pageNumbers`: at most seven, the first and last page always, a gap shown once). They take a few seconds. The Genetic Algorithm is random, so the tests check properties of the result, not one exact timetable.

**Automated (school data workbook and the list of class codes):** 46 tests in `tests/importer.test.js` cover Contractual read as Part-time with a note, the *Deans and Program Chairs* sheet (and one still called *Deans and Program Heads* or *Chairs*, named in its errors as the file names it), reading each kind of cell, turning a correct workbook into the app's data, every kind of error (each pointing to its sheet, row and column), the warnings (including a file that mixes semesters or school years), the notes about defaults, the Teaching time column (and older workbooks without it), the ID number column (as Excel shows it, dates, duplicates, older workbooks without it), the platform codes (the same, and the list of class codes: new, changed and unchanged codes, empty cells, every mistake by row and column, the same code twice, what replacing the data would lose), columns in any order, skipped `EXAMPLE` and blank rows, numbers typed as text, text that looks like a formula, words such as `constructor` read as plain names, the template (including where it says to upload it), a round trip (current data → workbook → the same data), and the *Deans and Program Chairs* sheet (or one still called *Deans and Program Heads* or *Chairs*), looping over every department: each row gives that department's Dean or Program Chair by employee number, name, department and position (Dean or Program Chair, in the words schools use; empty is a Program Chair; another word is one error on its row); older workbooks without the sheet or the Position column import as before; a bad row gets exactly one error and stops the upload; leading zeros stay; and a list of only Deans and Program Chairs.

**Automated (sign-in, accounts, security and role permissions):** 69 tests in `tests/accounts.test.js` check the role names (Super Admin, Dean, Program Chair) and their pages, that a Dean and a Program Chair share one row of the permission table, the roles counted in words ("1 Dean and 2 Program Chairs"), the Accounts list's search and filters (each alone, together and with the search, No department, Not linked, the order, and that a value it does not know matches nothing), which accounts a new workbook deletes (never a Super Admin's, IT's or the uploader's; a Dean's or Program Chair's only when the file lists some), the password hash against the standard SHA-256 and PBKDF2 test values, the two-step codes against the published SHA-1, HMAC-SHA1 (RFC 2202), base32 (RFC 4648) and TOTP (RFC 6238) test values, that a code is accepted only within 30 seconds of the clock and only once, the lockout (five wrong attempts lock a username for five minutes, other usernames are not affected, unknown usernames count too, the record keeps no typed text and forgets old entries), the security log (newest 500, newest first), that saved accounts keep their two-step settings, that the browser's `crypto.subtle` and the plain-JavaScript version give the same hash, that an account stores a salted hash and never the password, the username, password and name rules, the rules that stop lock-outs (always one active Super Admin; nobody removes, turns off or demotes themselves), teacher links by name (and after a rename), that damaged saved accounts are dropped, which notifications each role may see (a Faculty Member never sees another teacher's requests), that each person has their own read marks, that earlier notifications become staff-only when the school's data is replaced, and the permission table: the pages and actions of each role, that only a Super Admin gives the Super Admin role or changes a Super Admin's account, and which notices IT staff see. The tests of `departments.js` loop over **every department** of a school with all ten (`tests/ten-departments.js`): its Dean's or Program Chair's copy holds nothing of another department anywhere in the JSON (and the Super Admin's holds everything), a Dean's or Program Chair's save changes exactly what it changes, no part of a save reaches any other department, the rooms, the shared teachers or the whole school's schedule, something missing from a copy is never a deletion, a change of the schedule is merged into the whole of it, the engine's stand-ins never move and are never counted, and an account of a Dean or Program Chair has exactly one department with the employee number as its username.

**Automated (data checks):** 12 tests in `tests/datacheck.test.js` check that Contractual is read as Part-time, that sample data passes, that a wrong type anywhere a page shows is caught with a message naming it, repeated ids, a schedule that does not match its subject list (it may be shorter: subjects added after it was made wait to be placed), damaged settings, and that the checks never change the data.

**Automated (the server and its database):** 138 tests in `tests/server.test.js`, each with a temporary database (never `data\schedwiseai.db`), start the server and check: that an older Node.js (one whose SQLite has no `serialize` and `deserialize`, as Node.js 22) is refused by `server.js` and `start-server.cmd` with which version to install, before any password is asked and without making a database; that an upload deletes exactly the old accounts it showed, in the same step, and nothing when the accounts changed meanwhile; that accounts belonging to nobody are deleted together; that a teacher stored as Contractual is read as Part-time and every Program Chair can still save; that a Dean's account is made like a Program Chair's (one department, the employee number as username, the role in the log), receives and may change exactly what a Program Chair does, is refused the accounts and departments, stays signed in when made a Program Chair (and back) but not when moved to another department, and is counted when a department cannot be removed ("it has 1 Dean and 2 Program Chairs"); that the Position column makes Deans and Program Chairs from Excel and with an upload, and a wrong position is one error; that no message names the old roles; the database round trip (every table, ids and order kept, nothing dropped), a database of an earlier version getting the new columns, the version, read marks per account; that only the app's own files are served (no `../`, `data/`, `server/`, `.git/`), the security headers, the `X-SchedWiseAI` rule, size limits, that a request for another site's name is refused, and that the server cannot be reached from the computer's network address; set-up, sign-in, the lockout, the code step, idle and 12-hour expiry, sign-out, choosing and changing passwords, two-step on and off, the privacy details and the security log; the accounts rules; and the school's data: what each role receives (a Faculty Member's answer holds no other teacher's name or request reason, and no platform code of another teacher's class), that a Faculty Member cannot replace the data, that a stale save is refused, damaged data is refused with the reason, a subject added after the schedule was made is saved with it, a teacher's request is filed for their own teacher whatever the browser sends and can name only one of that teacher's classes, accounts for teachers (made with an upload in one step or not at all, for named teachers, for those without one; a second upload changes nobody; a changed name followed; a new list for those who have not chosen a password; unlinked ones turned off; only by Super Admins and IT staff; no readable password stored or logged), read marks are per account, renamed teachers keep their accounts, audit lines are logged with who saved, a school-sized dataset (153 teachers, 624 subjects, 20 versions) saves and loads in well under a second, that `start-server.cmd` explains how to get Node.js when it is missing; and the locked database file: it opens only with its password and holds nothing readable, a changed file is refused, every write uses a new IV, an unlocked database is converted (its side files deleted), every change reaches the file, a wrong password changes nothing, five wrong ones stop the start, a change made just before stopping is saved, a failed write is reported and tried again (and a failed last write when stopping is reported), the password can be changed and is never shown; and the unlocked copy for DB Browser: it opens as a plain SQLite database with the same data, holds no two-step key or session (not even in its free space), leaves the locked file untouched, is not made after five wrong passwords, is warned about and logged at every start while it exists, and works from the command line; and the lock on an approved schedule, for each role: what leaves its classes alone is saved, anything else is refused, a declared change changes exactly the declared classes, who may unlock and approve, a restored backup, a subject added or deleted, a schedule approved before this version, and that unlocking, changing and approving are always in the security log; and the departments, looping over **every department** through the API: what its Dean or Program Chair receives (and that the Super Admin and IT staff receive everything), that its Dean or Program Chair cannot reach any other department (each attempt refused with 403, nothing saved, one line *Refused* in the security log), that an incomplete copy is refused as out of date and never deletes anything, requests and notices, an approved schedule, a renamed teacher, accounts one by one and from Excel (all or nothing, one error for each bad row, also together with an upload), a Dean or Program Chair without a department, a changed list of departments, and a database from before departments; and one server per database: while a server runs, changing the password or a second start on that database is refused before any password is asked and writes nothing, and a marker left by a killed server, or answered by another server, does not block.

**Automated (password-protected backups):** 10 tests in `tests/cipher.test.js` check AES-256 against the FIPS-197 example, AES-256-CTR against the NIST SP 800-38A example, HMAC-SHA256 against RFC 4231, both also against the browser's own `crypto.subtle` (including a counter that wraps around), base64, that a locked file opens with the right password and has nothing readable in it, that a wrong password or any change to the file (ciphertext, IV, salt, check code or round count) is caught, that each file has its own salt and IV and uses 600,000 rounds, and that a locked file is told apart from an older plain backup.

```bash
node tests/engine.test.js        # needs Node.js; ends with "77 passed, 0 failed"
node tests/importer.test.js      # ends with "46 passed, 0 failed"
node tests/datacheck.test.js     # ends with "12 passed, 0 failed"
node tests/accounts.test.js      # needs Node.js 19 or newer; ends with "69 passed, 0 failed"
node tests/cipher.test.js        # needs Node.js 19 or newer; ends with "10 passed, 0 failed"
node tests/server.test.js        # needs Node.js 24.16 or newer; ends with "138 passed, 0 failed"
```

In a browser, with the server running, open `http://localhost:8080/tests/run.html`; it runs the five browser test files (all but the server's) and prints the results on the page.

**Manual (whole system):** follow [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md). It has 158 step-by-step test cases with expected results for all five roles (sign-in, accounts and access, lockout, two-step sign-in, idle sign-out, the security log and the privacy notice, starting the server, the database password, the server enforcing the roles, two people editing at once, generation and approval, the locked schedule and a new teacher's classes, the platform codes, conflicts, editing, faculty, subjects and rooms, CSV, workload, availability and leave, history and reports, backup and reset, phone-sized layout and browser checks, setting up with a school's data, departments and their Deans and Program Chairs), five end-to-end scenarios, a mapping to the ISO/IEC 25010 quality characteristics, and a results sheet and defect log. Mobile layout, printing, file downloads and running with the internet switched off must be checked by hand in real browsers. The Settings page has **Testing tools**: Super Admins and IT staff load the standard or the expanded sample, and Super Admins create deliberate conflicts.

---

## Data and privacy

- All sample data is **synthetic**. Faculty names are randomly generated.
- Everything you enter is kept by the SchedWiseAI server in one database file on this computer, `data\schedwiseai.db`, **locked with the database password** (AES-256): without the password, nothing in it can be read. **Nothing is sent over the internet**, and no other device can reach the server. The browser keeps only small view choices (which course a person last looked at).
- **Do not commit real faculty, student or schedule data** to this repository, including filled templates, downloaded data workbooks and the `data/` folder (`.gitignore` leaves it out).
- An uploaded workbook is read inside the browser. The file itself is not kept; the teachers, subjects and rooms in it are saved by the server like everything else (with the file's name, to show where the data came from).
- **Each role receives only what it may see.** The server sends a Faculty Member their own teacher record, their own requests and the notices meant for them, and the timetable with other teachers by number only; never another teacher's details, requests, the schedule history or the activity log. A Dean or Program Chair gets their department's copy: no class, teacher, request or notice of another department, of shared teachers only what scheduling needs (no ID number, rank or requests), and other departments' classes only as busy times.
- **A platform code lets a person into an online class**, so the server sends a Faculty Member only the codes of the classes they teach, and no notification or log line contains one. A printed timetable, an Excel list or a CSV file with codes can still be passed on: treat them like the school's own printed schedules.
- **Accounts** are kept by the server apart from the school's data. A password is never stored: each account keeps a random salt and a PBKDF2-SHA256 hash of it. The browser holds only a session cookie that page scripts cannot read; the server stores only a SHA-256 of it. Backups do not contain accounts, so on another computer the accounts are made again (all teachers' at once on the Accounts page). Temporary passwords made for teachers are in the server's answer once and nowhere else: the list on the screen, the Excel file and the slips are the only readable copies, to be kept safe and destroyed.
- **Two-step keys, the lockout record and the security log** are kept by the server with the accounts, and are not in backups. A two-step key is stored as it is (the server needs it to check codes), like the authenticator app on the phone stores it. Its QR code is drawn in the browser, so the key is never sent to a QR service. The lockout record keeps only a scrambled form of each username, and the security log never records a username that does not exist.
- To keep a copy of your data, or move it to another computer, use **Settings → Backup and restore**. Backup files contain everything you entered, so they are always locked with a password (AES-256). Keep the password apart from the file; without it the backup cannot be opened by anyone, including you.
- To clear the school's data: a Super Admin or IT user can use **Reset Demo Data**. To remove everything, accounts included, stop the server and delete `data\schedwiseai.db`; the next start asks for a new database password and sets SchedWiseAI up from the beginning.

### Data Privacy Act of 2012 (Republic Act No. 10173)

SchedWiseAI keeps personal information about teachers and account holders, so the school, as the personal information controller, is responsible for it under the Act. What the app does:

| The Act asks for | In SchedWiseAI |
|---|---|
| **Transparency**: people are told what is kept and why | The **privacy notice** (set-up, sign-in screen and Settings): what is kept and not kept, why, where, who can see it, how long, how it is protected, people's rights, and the school's Data Protection Officer. The first Super Admin accepts it at set-up (recorded and logged). |
| **Legitimate purpose and proportionality**: only what is needed, for a stated purpose | Only what scheduling and signing in need is kept: no contact details or health information. A teacher's ID number (the school's own, optional) tells teachers apart and becomes the username. The request form asks people to keep reasons short and leave out health and other sensitive details. |
| **Security measures** (organizational, physical and technical) | A server on this computer that checks every request against the person's role and sends each role only what it may see, with the data in a database file it alone writes, locked with a password (AES-256); personal accounts with salted PBKDF2-SHA256 password hashes; each role sees only what its work needs (one tested permission table); a lockout after five wrong attempts; sign-out after 15 minutes without activity; optional two-step sign-in; a security log of sign-ins and sensitive actions; backups locked with AES-256. |
| **People's rights** (informed, access, object, correct, erase or block, portability, damages, complaint to the National Privacy Commission) | Listed in the notice, with whom to contact. A Super Admin (or the Dean or Program Chair, for their own department's teachers) corrects a teacher's details in Faculty and removes a teacher who leaves; a Super Admin or IT staff member deletes their account; *Download current data* (Super Admin and IT) gives a copy in Excel. |
| **Retention** | The data stays until the school changes or removes it; uploading data or loading a sample replaces it; the security log keeps its newest 500 entries. |

What the app cannot do for the school: name its Data Protection Officer in law, register with the National Privacy Commission where that is required, train staff, or handle a breach. Those are the school's own steps.

---

## Limitations and known issues

This is a research prototype. Please read this list before relying on it.

**Scope**
- One weekly meeting per subject section. Real subjects that meet several times a week are entered as separate sections.
- Fixed one-and-a-half-hour periods; no student-facing module.
- **Platform codes are kept, not checked.** SchedWiseAI cannot ask OrangeApps or ClassIn whether a code is right, and does not open or sign in to them. A class has one code per platform; where a subject's two meetings are entered as two sections, each has its own.
- **One computer.** The server answers only the computer it runs on, so people sign in on that computer (for example the laptop or a shared office PC), not from their own phones. Letting other devices on the network use it would need https (encrypted connections), a later step.
- **The database file is locked, but the running server has it unlocked.** On disk, `data\schedwiseai.db` is unreadable without its password. While the server runs, the data is unlocked in the server's memory: someone using the laptop then can only use the app, with its accounts and roles, and reading the server's memory needs the computer's administrator. The password is typed on the laptop, so someone watching the keyboard can learn it.
- **A forgotten database password cannot be recovered.** Only a locked backup, with its own password, brings the data back. Write both passwords down and keep them away from the laptop.
- **An old unlocked copy may linger on the disk.** When an unlocked database is locked for the first time, the unlocked file is replaced and deleted, but its old contents may still be recoverable from the disk with special tools unless the disk is encrypted. The same holds for an unlocked copy made for DB Browser, after it is deleted; until it is deleted, anyone who can open the computer's files can read it (SchedWiseAI warns about it at every start). Windows device encryption (BitLocker) closes that gap, and protects the laptop as a whole.
- **The server checks who may replace the school's data, not which part, until the schedule is approved.** The Super Admin and IT staff save the data whole (a Dean's or Program Chair's save is merged and checked part by part). An IT staff member, who may upload and restore data, could therefore change a schedule that is not approved by calling the server directly; their screens offer no way to, and the security log records who saved. An approved schedule is locked on the server too: its classes change only through a Super Admin's unlock, a declared change by a Super Admin (or by a Dean or Program Chair, of their own classes), or a restored backup.
- **The lock protects against accidents and other roles, not against a decision.** A Super Admin can always unlock (it is logged and announced). While locked, a schedule can show conflicts for a while (a teacher left, a leave was approved) until the update is applied; and a class with a new teacher in the middle of a semester is still a change for its students, which is why every line of Give classes can be unticked.
- **Two people editing at once.** The second person's change is refused, not merged: the app loads the newest data and says that the last change was not saved, so it must be made again. A teacher filing a request at that moment counts as a change too.
- **A teacher's screen does not refresh by itself.** A Faculty Member sees what others changed (an approved request, a new schedule) after reloading the page or signing in again.
- **Two-step codes need the phone's clock** to be within about 30 seconds of the computer's (phones set their time automatically). There are no backup codes: a Super Admin or IT staff member turns two-step off for someone who lost their phone, and the only Super Admin should keep a second Super Admin account for that.
- **A forgotten backup password cannot be recovered.** There is no way back into a locked backup without its password, by design.
- **A forgotten password needs another manager.** A Super Admin or IT staff member resets it on the Accounts page. If the only Super Admin or IT account forgets its password, nobody can reset it in the app (the Accounts page warns while there is only one such account).
- School year is a **label and filter**. The scheduler places every listed subject; it does not generate one school year or semester at a time. An uploaded workbook whose subjects span both semesters or several school years gets a warning saying to upload one semester at a time.
- Access control is enforced by the server for everyone who uses the app, but **not against someone with full control of the computer**, who can read the database file or change the server's code.

**Behaviour to be aware of**
- **Conflict counts are live.** The "Conflict-free" label and the Conflict Detection page are recalculated whenever a teacher, room or subject changes. If an edit creates a conflict, the schedule page shows a banner with **Update affected classes**. (The counts saved with each version in the Schedule history window are a snapshot from when it was made.)
- **Fixed times can make a schedule impossible.** If more subjects are pinned to the same day and period than there are qualified teachers, the schedule shows teacher double-booking conflicts. The app reports this rather than hiding it.
- **Sections are matched by name.** Two classes belong to the same section when their program, section name, semester and school year match (capitals and extra spaces do not matter), so `BSIT-1A` and `BSIT 1A` are two different sections. A class with no section name is never checked against others. (In the school-sized test with 153 teachers and 624 subjects, the old engine gave sections 333 overlapping classes and put about 500 of the 624 classes on Monday; now there are none, with 100 to 107 classes on each day.)
- **Classes use the whole day.** Classes are spread over all nine periods, 7:00 AM to 8:30 PM, the same way they are spread over the days, so evening periods are used as much as morning ones (in the 153-teacher test, 69 or 70 classes in every period, with no conflicts). A teacher who cannot teach in the evening needs those times marked unavailable, or an approved availability change. Room utilisation in Reports is measured over all 54 periods.
- **Backups from before the evening periods are converted on their own.** A backup from the six-period version keeps every class, request and time on the same day and period when it is restored, and a time list that covered a whole day becomes the whole new day (a whole-day leave on Thursday now includes Thursday evening).
- **A teacher who prefers one day gets their classes on that day.** Preferred days come first when the week is spread, so a teacher whose only preferred day is Friday can get four or five classes that Friday. Remove or widen the preferred days to spread them out.
- **Load status mixes two comparisons.** Overloaded and Near capacity compare a teacher with their own maximum; Light load compares them with colleagues (fewer than half the average units per teacher). The 80% cutoff and the "half the average" line are prototype settings, and only teaching units are counted. Hovering a teacher's status on the Faculty page explains it with the current numbers.
- **Overload is a warning, not a conflict.** A teacher above their maximum units shows as *Overloaded* on the Faculty and Departments pages, and the schedule page adds an orange "teachers over maximum units" badge next to the *Conflict-free* label. The engine avoids it: subjects go to teachers who still have room, and every unit over a maximum costs more in the score than any preference. It only remains when a subject's teachers do not have enough units between them, and then the badge shows it. (A school-sized test with 153 teachers and 624 subjects went from 15 teachers over their maximum, the worst at 42 of 21 units, to none.)
- **A teacher's department comes from the classes.** There is no department on a teacher: they belong where their subject areas are needed or where they teach. So a teacher whose areas no class needs is seen by the Super Admin only, a department without classes has no teachers yet (its Dean or Program Chair adds the first class, or the Super Admin when only teachers the Dean or Program Chair does not see have its subject area), and a General Education area makes a teacher shared.
- **A Dean's or Program Chair's update never moves another class.** A class that only fits if others move is listed, and the Super Admin (whose update can move others) places it. Deans and Program Chairs who save at the same moment: the second is asked to make the change again, as everyone is.
- **What a Dean or Program Chair can tell about other departments**: that a shared teacher or a laboratory is taken at a time, how many units a shared teacher has elsewhere, the school's average load, and the schedule news that goes to everyone. When a name, an ID number or a subject area is refused, they learn that somebody else has it.
- **A Dean's or Program Chair's manual edit is checked against other departments, not for sense.** Conflicts inside their own department are shown, as for the Super Admin, and can be saved.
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
- **Node.js 24.16 or newer** (26 recommended) runs the server with its built-in parts only, nothing installed: `node:http`, `node:crypto` and **SQLite** (`node:sqlite`) for the database. The server reuses the app's own `accounts.js`, `departments.js`, `engine.js` and `datacheck.js`
- The whole system is written in **HTML, CSS and JavaScript**, in the browser and on the server, with SQL for the database tables

---

## Authors

- De Vega, Denber R.
- Laceda, Jann Eirron P.
- Sanchez, Godwin B.

Bachelor of Science in Information Technology, World Citi Colleges, Quezon City.

---

## License

No license has been chosen yet. Until one is added, all rights are reserved by the authors. If you want others to be able to reuse the code, add a `LICENSE` file (for example MIT), after checking your school's policy on ownership of capstone work.
