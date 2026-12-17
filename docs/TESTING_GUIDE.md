# SchedWiseAI Testing Guide

A step-by-step manual test plan for the whole system. It is written for respondents and testers who may never have seen the code. Each test says what to do, what you should see, and has a box to mark **Pass** or **Fail**.

> **Status:** draft. The expected results come from the README and the program's behaviour. Do one complete pass yourself before giving this to respondents, and correct any step that does not match what you see.

## Contents

1. [Before you start](#1-before-you-start)
2. [A. Sign-in and access by role](#a-sign-in-and-access-by-role)
3. [B. Schedule generation and approval](#b-schedule-generation-and-approval)
4. [C. Conflicts](#c-conflicts)
5. [D. Manual editing](#d-manual-editing)
6. [E. Faculty](#e-faculty)
7. [F. Subjects, rooms and platform codes](#f-subjects-rooms-and-platform-codes)
8. [G. CSV import and export](#g-csv-import-and-export)
9. [H. Teaching load and departments](#h-teaching-load-and-departments)
10. [I. Unavailable times](#i-unavailable-times)
11. [J. History, reports and notifications](#j-history-reports-and-notifications)
12. [K. Saving, backup and reset](#k-saving-backup-and-reset)
13. [L. Devices, browsers and performance](#l-devices-browsers-and-performance)
14. [M. Automated tests](#m-automated-tests)
15. [N. Setting up with a school's data](#n-setting-up-with-a-schools-data)
16. [O. Departments and their Deans and Program Chairs](#o-departments-and-their-deans-and-program-chairs)
17. [End-to-end scenarios](#end-to-end-scenarios)
18. [Quality characteristics (ISO/IEC 25010)](#quality-characteristics-isoiec-25010)
19. [Results sheet and defect log](#results-sheet-and-defect-log)

---

## 1. Before you start

**What you need**

- A modern browser (Chrome, Edge, Firefox or Safari). No internet connection is needed: the app's libraries and font are stored in the `vendor/` folder.
- The SchedWiseAI server running on this computer: double-click **`start-server.cmd`** in the SchedWiseAI folder (test A21). It asks for the **database password** in its window (the first time, you choose one: test A24), needs [Node.js](https://nodejs.org) 24.16 or newer (26 recommended), and opens the app at `http://localhost:8080`. Write the database password on your results sheet, apart from the laptop. Opening `index.html` by double-clicking does not work.
- For section M: Node.js (the server needs it anyway).
- For section N: Microsoft Excel or another spreadsheet program that saves `.xlsx` files. For N9, also Google Sheets and LibreOffice Calc if you have them.

**How the data works**

- The server keeps everything (the accounts, the security log and the school's data) in one database file on this computer, `data\schedwiseai.db`. Every browser on this computer that opens `http://localhost:8080` sees the same data after signing in, and nothing is sent over the internet.
- To start again from nothing (no accounts): close the server's window, delete `data\schedwiseai.db` and start the server again; it asks for a new database password. (Or keep it and start a second, empty one for testing: `node server\server.js --port 8081 --db test.db`, with its own password.)
- The sample data is random. **Names, subjects and conflict counts differ each time you load a sample**, so the steps say "any teacher" instead of a name.
- To start a test from a known state: sign in as **Super Admin**, open **Settings → Testing tools → Standard sample** and confirm. That gives 9 faculty, 18 subjects and 6 labs, with no schedule yet. Sign-in accounts are not part of the data: loading a sample keeps every account.
- **A schedule is generated only from data someone put in:** the school's uploaded workbook (section N), or a sample loaded in Testing tools or with Reset Data. On the sample a new database starts with, Generate Schedule is replaced by **Upload school data** (test N10), so load the Standard sample as above before the tests that generate.
- **An approved schedule is locked** (tests B13 to B19). When a test loads a sample, regenerates, edits a class or uploads a workbook, and the schedule is approved, press **Unlock…** on Class Schedules first (Super Admin).
- **To approve a schedule** (B5), every department with classes answers **Approve** in the **Schedule status** card: its Dean or Program Chair (Information Technology: `chair1` or `dean1`), or the Super Admin for a department without one and for **Other classes**. While only some have approved, loading a sample or resetting waits too: the Super Admin presses **Reopen** first.

**Roles**

| Role (set by the account) | Pages in the sidebar |
|---|---|
| Super Admin | Overview, Faculty, Subjects, Class Schedules (with the **Schedule history** window), Rooms, Departments, Conflict Detection, Reports, Accounts |
| Dean, Program Chair (the same access) | Overview, Faculty, Subjects, Class Schedules, Rooms, Conflict Detection, Reports: of **their own department only** (section O) |
| Faculty Member | Overview only (their timetable opens from it: **View My Full Schedule**) |

Every role also has **Settings** and **Sign Out** in the Account part of the sidebar; Settings is a set of tiles; each opens its section in a pop-up (so "Settings → Testing tools" means: open Settings and click the *Testing tools* tile). *Your account* is where anyone can change their own password and turn on two-step sign-in. Only the Super Admin also sees **Reset Data** there, and the *Backup and restore* and *Testing tools* tiles (*Create test conflicts* is for the Super Admin only). The **Excel importer** card is on the right of **Class Schedules** for the Super Admin. All of these rules come from one permission table (README, *Roles and access*).

**Test accounts.** Everyone signs in with their own username and password, and the account decides the role; there is no way to switch role without signing out. The first time the app opens on a new database, it asks for the first Super Admin account (test A1). Then make one account for each other role (test A2): a Program Chair (`chair1`, of the department **Information Technology**, which every class of the samples belongs to), a Dean (`dean1`, of the same department) and a Faculty Member linked to any teacher in the Faculty list (its username is that teacher's ID number; this guide calls it `teacher1`). Write the usernames and passwords on your results sheet. In this guide, "sign in as Super Admin" (or another role) means "sign in with that role's test account"; "as Dean or Program Chair" means `dean1` or `chair1`, who may do exactly the same.

**How to record results**

Mark each test **Pass** or **Fail**. For a failure, add a line in the [defect log](#results-sheet-and-defect-log): the test ID, what you did, what you expected, and what happened. A screenshot helps. Please read [Known limits](#known-limits-do-not-report-these) first so you do not report them as bugs.

**Words used in this guide**

- *Schedule*: the generated weekly timetable. *Gene* or *class*: one subject section placed at a day, period, teacher and room.
- *Conflict*: a rule the schedule breaks, such as one teacher in two places at once.
- *Pending Review / Approved*: the approval status of the current schedule. Each department answers **Approve** or **Not yet** for its own classes; when all have approved, the schedule is *Approved* and *locked* (B13).

---

## A. Sign-in and access by role

On **Accounts**, people are grouped in cards (Super Admins, Deans and Program Chairs, Teachers), each showing three; **Show all N…** opens the whole list, page by page. Click a person to open their pop-up, which holds **Edit**, **Reset password**, **Turn off two-step**, **Turn on/off** and **Delete**. The notes are in the **To do** fold at the top; **Departments…**, **Deans and Program Chairs from Excel…** and the security log's CSV are under **More**.

**A1. The first Super Admin account**
1. Open the app on a new database, where nobody has made an account yet. The *Set up SchedWiseAI* screen appears. (If the *Sign in* screen appears instead, an account already exists: sign in with it and go to A2.)
2. Try a password of 7 characters, a username with a space, and two passwords that differ, pressing **Create account and sign in** each time.
3. Enter the full name `Dr. Maria Santos`, the username `msantos` and a password of at least 8 characters, twice. Press **Create account and sign in** without ticking the box below the password.
4. Press **Read the privacy notice (Data Privacy Act)**, read it and close it. Tick **I have read the privacy notice…** and press **Create account and sign in**.

*Expected:* (2) Each attempt shows a red message saying what is wrong, and no account is made. (3) "Read the privacy notice, then tick the box to accept it." and no account is made. (4) The notice opens in a pop-up (see A20). After ticking the box, the Super Admin Overview opens with the greeting "Welcome back, Maria" (not "Dr."); the round avatar shows **MS** and "Super Admin". There is no menu for switching roles.
☐ Pass ☐ Fail

**A2. One account per role**
1. Open **Accounts** and press **Add account**. Make a *Program Chair* account (the employee number `chair1`, the department **Information Technology**), a *Dean* account (`dean1`, the same department) and a *Faculty Member* account for any teacher: once the teacher is chosen, the form shows **Username:** with their ID number, and there is no name or username to type. This guide calls that account `teacher1`. For each, type a temporary password or press **Suggest**, and write it down with the username.
2. Try to make a *Super Admin* account with the username `CHAIR1`, and another Faculty Member account for the same teacher.

*Expected:* (1) Each account is listed with its role and the status "Must choose a password"; `teacher1` has the teacher's name and ID number and shows its teacher, and `chair1` and `dean1` their department (the employee number is the username); the Role column says Program Chair and Dean. The yellow note "Only one account can manage accounts…" stays: only a Super Admin manages accounts, and there is one. (2) Both are refused with a red message (the username is taken, ignoring capitals; the teacher already has an account).
☐ Pass ☐ Fail

**A3. Signing in and choosing your own password**
1. Press **Sign Out**. Sign in as `teacher1` with a wrong password, then with its temporary password.
2. On *Choose your own password*, type the temporary password again twice and press **Save and continue**. Then type a new password twice and press it again.
3. Do the same for `chair1` and `dean1`.

*Expected:* (1) A wrong password shows "Wrong username or password."; the temporary one opens *Choose your own password*. (2) Reusing the temporary password is refused; the new one opens the person's own Overview, greeted by first name. (3) Each role lands on its own Overview: the Faculty page shows that person's own classes and details, and the Dean or Program Chair page its department view.
☐ Pass ☐ Fail

**A4. Sidebar pages per role**
1. For each role, compare the sidebar with the table in section 1.

*Expected:* Faculty Member sees only the Overview (their timetable opens from **View My Full Schedule** there). Dean and Program Chair have the same pages, with Departments (their own subject areas only) and without Accounts. The Super Admin sees all nine pages, including Accounts. Nobody has a Workload Management or Schedule History page (the load bars are on Faculty, the history is a window on Class Schedules). **Reset Data** is shown only to the Super Admin.
☐ Pass ☐ Fail

**A5. Faculty see only their own classes**
1. As Super Admin, generate a schedule (test B1).
2. Sign out, then sign in as `teacher1`. On the **Overview**, press **View My Full Schedule** (in **My week**).

*Expected:* Only that teacher's classes are shown. There are no Approve, Not yet, Reopen, Generate or Full Regenerate buttons, and no list of departments.
☐ Pass ☐ Fail

**A6. Staying signed in, and closing the browser**
1. While signed in, reload the page (F5).
2. Close the browser completely (every window), open it again and go back to the app.

*Expected:* (1) You are still signed in. (2) The *Sign in* screen appears. (If the browser is set to reopen your last tabs, it may keep you signed in; the server still ends the session after 15 minutes without activity, and after 12 hours in any case.)
☐ Pass ☐ Fail

**A7. Turning an account off and resetting a password**
1. As Super Admin, open **Accounts**, click `teacher1` and press **Turn off**. Sign out and sign in as `teacher1` with its password.
2. Sign in as Super Admin, click `teacher1` and press **Turn on**, then click it again and press **Reset password** and give a new temporary password. Sign in as `teacher1` with the old password, then with the new one.

*Expected:* (1) The status says "Turned off", and signing in says "This account is turned off. Ask a Super Admin." (2) After Turn on the status is "Active"; after the reset it is "Must choose a password". The old password no longer works; the new one works and leads to *Choose your own password*.
☐ Pass ☐ Fail

**A8. Nobody can lock the school out**
1. As Super Admin, click your own name in **Accounts** (marked "(you)") and press **Edit**.

*Expected:* Your own pop-up has only **Edit**, and its Role cannot be changed. Only a Super Admin manages accounts, so nobody but another Super Admin can remove `msantos`, and the last active Super Admin can never be removed.
☐ Pass ☐ Fail

**A9. Changing your own password**
1. As any role, open **Settings → Your account**. Enter a wrong current password and a new password twice, and press **Change password**.
2. Enter the right current password and the new password twice, and press it again. Sign out and sign in with the new password.

*Expected:* (1) "Your current password is not right." (2) "Your password has been changed." The new password works and the old one does not.
☐ Pass ☐ Fail

**A10. Accounts are kept when the data is replaced**
1. As Super Admin, open **Faculty** and rename the teacher linked to `teacher1`. Open **Accounts**.
2. Use **Reset Data** (standard sample) and open **Accounts** again. Sign in as `teacher1`.
3. As Super Admin, edit `teacher1` and choose one of the new teachers. Sign in as `teacher1` again.

*Expected:* (1) `teacher1` shows the new name (still linked). (2) Every account is still there. The new sample has new teachers, so `teacher1` says "Not linked", a yellow note lists it, and `teacher1` sees a message about the account instead of a schedule (never another teacher's). (3) `teacher1` sees the chosen teacher's Overview.
☐ Pass ☐ Fail

**A11. Nothing sensitive is kept in the browser** *(developer test: needs the browser's developer tools)*
1. As Super Admin, press **F12** and open **Application** (Chrome, Edge) or **Storage** (Firefox). Look at **Local Storage**, **Session Storage** and **Cookies** for this site.
2. In the **Console** tab, type `document.cookie` and press Enter.

*Expected:* (1) No accounts, passwords, hashes or school data: Local Storage holds at most `schedwiseai_course_view_v1` (which course each account last looked at), and the only cookie is `sid`, with **HttpOnly** ticked. (2) `''` (empty): page scripts cannot read the session cookie. The accounts, with a salt and a hash instead of each password, are kept by the server.
☐ Pass ☐ Fail

**A12. A faculty member's Overview: This week, the next class, My details, My week and My Full Schedule**
1. With a generated schedule, sign in as `teacher1` and look at the **Overview**.
2. In **My week** press **View My Full Schedule**, then **My Schedule**, then close the window (× or Esc). In the search box at the top, type the code of one of the teacher's subjects and pick it.

*Expected:* (1) The heading greets the teacher by first name, with today's date and no button beside them; while the schedule waits for review a note says "The current schedule is still pending review and may change." A large card shows the **Next class**: its day ("Today", "Tomorrow" or the weekday) and time, the class and section, the subject, the room (or Online) and its OrangeApps and ClassIn codes with **Copy** buttons; during a class it is titled **Class in progress** and says "Now, until …". **This week**, to the left of the next class, gives the number of classes, the hours out of the teacher's maximum, the load and how many classes fall on preferred days. **My details** follows, and **My week** comes last. **My week** shows Monday to Saturday with today marked *Today*; today's finished classes are grey and marked *Done*, the one in progress *Now* and the next one *Next*. On Sunday My week says "Today is Sunday, so there are no classes today." and the next class is "Tomorrow" (Monday). On a phone the whole next class is on the first screen, and the days without classes fold into one sentence ("No classes on …"). **My details** lists the ID number, employment, subject areas, maximum hours, preferred days, teaching time and unavailable times as the school has them, with a note on who changes them. (2) A window **My Full Schedule** opens on the Weekly Timetable with only this teacher's classes, in one column: the *Schedule status* card (the approval status), then the tabs with **Export CSV** and **Print / Save PDF** on their right (on paper only the grid, landscape); **My Schedule** lists each class with its OrangeApps and ClassIn codes and **Copy** buttons. The search result opens the same window on **My Schedule**. The sidebar has no Class Schedules page.
☐ Pass ☐ Fail

**A13. Each role sees only what its work needs** *(with a generated schedule)*
1. Sign in as `teacher1` and press **View My Full Schedule** on the Overview: the **Weekly Timetable**, then **Export CSV**.
2. Sign in as `chair1` and open **Faculty**, then **Settings**.

*Expected:* (1) The grid shows only `teacher1`'s classes, and the CSV holds only their rows. (2) **Faculty** is the list of teachers, with no tabs; Settings has only *Your account* and *About this prototype*.
☐ Pass ☐ Fail

**A14. Too many wrong passwords lock the username**
1. Sign out. Sign in as `chair1` with a wrong password five times.
2. Now type `chair1`'s right password.
3. Try a username that does not exist (for example `nobody`) with any password five times.
4. After five minutes (do other tests meanwhile), sign in as `chair1` with the right password.

*Expected:* (1) The first four say "Wrong username or password."; the fifth says "Too many wrong attempts for this username. Try again in 5 minutes." (2) Still refused with the same message, although the password is right. Other usernames can still sign in. (3) The same lock message after five tries, so the screen does not reveal whether a username exists. (4) The sign-in works. Pressing **Sign In** with an empty box only says "Enter your username and password." and does not count.
☐ Pass ☐ Fail

**A15. Turning on two-step sign-in** *(needs a phone with Google Authenticator, Microsoft Authenticator or a similar app)*
1. Sign in as `chair1` and open **Settings → Your account**. Under **Two-step sign-in** (marked *Off*), press **Turn on two-step sign-in**. Type a wrong password and press **Continue**, then press **Cancel**. Press **Turn on two-step sign-in** again, type `chair1`'s password and press **Continue**.
2. In the authenticator app, add an account by scanning the QR code on the screen. If you have a second app or phone, add it there too with **Enter a setup key**, typing the 32-letter key shown (the spaces do not matter; choose *Time based* if asked).
3. Type `123` and press **Confirm and turn on**. Then type the 6-digit code the app shows and press it again.

*Expected:* (1) **Turn on** first asks for your password, and no key is shown yet. The wrong password shows "Your password is not right." and still no key (it counts toward the lockout, like A14); Cancel leaves it *Off*. After the right password, numbered steps with a QR code and a new key in groups of four letters and digits appear. (2) The app adds **SchedWiseAI (chair1)** and shows a 6-digit code that changes every 30 seconds; the typed key gives the same codes as the scanned one. (3) `123` is refused with "Type the 6 digits the app shows." The right code turns it on: "Two-step sign-in is on…", and the label shows *On since* today's date.
☐ Pass ☐ Fail

**A16. Signing in with a code**
1. Sign out. Sign in as `chair1` with the right password.
2. Type a wrong code (for example `000000`), then the code the app shows now.
3. Sign out and, while the app still shows the same code, sign in again with that code.

*Expected:* (1) A *Two-step sign-in* screen asks for the 6-digit code; the password alone does not sign in. (2) The wrong code shows "Wrong code…"; the right code opens the Dean's or Program Chair's Overview. (3) "That code was already used. Wait for the next one…"; the app's next code works. Five wrong codes lock the username like wrong passwords (A14). **Use a different account** goes back to the first screen.
☐ Pass ☐ Fail

**A17. Turning two-step off: yourself, or for someone who lost their phone**
1. As `chair1`, in **Settings → Your account**, press **Turn off two-step sign-in**, type a wrong password and press **Turn off**. Then press **Cancel**.
2. Sign in as `msantos` and open **Accounts**. Click `chair1` and press **Turn off two-step**, then confirm.
3. Sign out and sign in as `chair1`.

*Expected:* (1) "Your password is not right." and two-step stays *On*. (2) `chair1`'s row had a blue **Two-step** label, which goes away, and a green message says "Turned off two-step sign-in for “chair1”." (3) Only the password is asked.
☐ Pass ☐ Fail

**A18. Signed out after 15 minutes without activity**
1. Sign in as any role and leave the computer untouched (no mouse, keyboard or scrolling) for 14 minutes.
2. When the *Still there?* box appears, press **Stay signed in**.
3. Leave it untouched again for 15 minutes.

*Expected:* (1) After 14 minutes a box says you will be signed out, counting down from about 60 seconds; moving the mouse does not close it. (2) The box closes and you stay signed in. (3) The warning comes again at 14 minutes, and at 15 the *Sign in* screen says "You were signed out after 15 minutes without activity." This also happens when the tab was hidden or the computer was asleep.
☐ Pass ☐ Fail

**A19. The security log** *(after A14 to A18)*
1. Sign in as `msantos`, open **Accounts** and scroll to the **Security log** card. Press **Show all N…**.
2. Choose **Failed sign-in** in the kind list, then **All kinds**. Type `chair1` in the search box.
3. Close the pop-up, press **More → Download the security log (CSV)** and open the file.
4. Use **Reset Data**, then look at the log again.

*Expected:* (1) The card shows the three newest entries; the pop-up shows them all, 25 a page, newest first, with when, who, what and details: sign-ins ("Password and two-step code" for `chair1`), the wrong passwords and the lockout from A14 (the made-up username shows "—" and "Unknown username (what was typed is not recorded)", because it might have been a password typed in the wrong box), the wrong code, two-step on and off, sign-outs (one "After 15 minutes without activity"), and earlier actions such as approvals and account changes. (2) The list narrows each time. (3) The file has every entry, with the columns When, Who, What and Details. (4) The log is still complete, with a new entry "Replaced all data with the standard sample". Only the Super Admin sees the log: the Dean, the Program Chair and the Faculty Member have no Accounts page.
☐ Pass ☐ Fail

**A20. The privacy notice (Data Privacy Act)**
1. As `msantos`, open **Settings**. Under **Privacy notice**, press **Read the privacy notice** and read it; close it.
2. Under *The school's Data Protection Officer*, type a name and a contact, and press **Save officer details**. Open the notice again.
3. Sign out. On the *Sign in* screen press **Privacy notice**.
4. Sign in as `chair1` and open **Settings**.
5. As `msantos`, open **Accounts → Security log → Show all…** and choose **Privacy** in the kind list.

*Expected:* (1) The card says when and by whom the notice was accepted at set-up (A1). The notice names the Data Privacy Act of 2012 (Republic Act No. 10173) and says, in plain sections, what is kept (including teachers' ID numbers) and what is not (contact details, health information), why, where (in the locked database file on this computer), who can see it, how long, people's rights (including complaining to the National Privacy Commission) and how it is protected. Before step 2 it says no Data Protection Officer has been named yet. (2) "Saved. The privacy notice now names …", and the notice shows the name and contact. (3) The same notice opens before signing in. (4) The Dean or Program Chair can read the notice but has no officer fields. (5) The acceptance at set-up and the change of officer are listed.
☐ Pass ☐ Fail

**A21. Starting the server, and when it is not running**
1. Close any SchedWiseAI server window. Double-click **`start-server.cmd`** in the SchedWiseAI folder and type the database password.
2. Close the server's window, then reload the app's page in the browser.
3. Double-click **`start-server.cmd`** again, type the password, and press **Try again** on the page.
4. With that window still open, double-click **`start-server.cmd`** once more.

*Expected:* (1) A window opens, asks for the database password (nothing shows while you type), then says "SchedWiseAI is running at http://localhost:8080", and the browser opens the app (the set-up screen on a new database, otherwise the sign-in screen). (2) "The SchedWiseAI server is not running", with the steps to start it. (3) The sign-in screen. (4) The second window asks for no password: "SchedWiseAI is already running with this database: open http://localhost:8080 in your browser. To start it again, close its window first." The first window keeps running. If Node.js is missing, the window says so and where to get it instead.
☐ Pass ☐ Fail

**A22. The server enforces the roles** *(developer test: needs the browser's developer tools)*
1. Sign in as `teacher1`, press **F12** and open the **Console**. Type each line and press Enter:
   `fetch("/api/data").then(r => r.json()).then(d => d.data.faculty.length)`
   `fetch("/api/accounts").then(r => r.status)`
   `fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: "{}" }).then(r => r.status)`
2. Sign in as `chair1` and type `fetch("/api/security-log").then(r => r.status)`.

*Expected:* (1) `1`: the server sends a teacher only their own teacher record, never the other teachers'. Then `403` twice: a teacher cannot list accounts or replace the data, whatever the page asks. (2) `403`: only the Super Admin reads the security log. (The automated server tests check every role this way.)
☐ Pass ☐ Fail

**A23. Two people editing at once**
1. Sign in as `chair1` in one browser (for example Chrome), and as `msantos` in another browser or a private window (Edge, or Chrome's *New Incognito window*), both at `http://localhost:8080`. In both, open **Subjects**.
2. As `chair1`, edit one subject's name and save. Without reloading, as `msantos`, edit another subject's name and save.
3. As `msantos`, make the same change again.

*Expected:* (2) `msantos` sees "Someone else saved changes first, so your last change was not saved. The newest data is shown now…", and the Subjects page now shows `chair1`'s change and not their own. Nothing is lost silently. (3) It saves: reload either browser and both changes are there.
☐ Pass ☐ Fail

**A24. Locking the database with a password** *(on a new database: see section 1, "To start again from nothing")*
1. Double-click **`start-server.cmd`**. Type a password of 11 characters; then a good one and a different one when asked to type it again; then a password of at least 12 characters, twice.
2. Use the app (set up the first Super Admin, A1), then close the server's window.
3. Open `data\schedwiseai.db` in DB Browser for SQLite (*File → Open Database Read Only…*), or in Notepad.

*Expected:* (1) The window explains that the database will be locked and that a forgotten password cannot be recovered. It refuses the short one ("Use at least 12 characters.") and the different one ("The two passwords do not match."), then starts. (2) Nothing is lost. (3) DB Browser says the file is not a database; Notepad shows only a first line `SCHEDWISEAI-LOCKED-DB 1` and unreadable characters, with no name, username or subject anywhere.
☐ Pass ☐ Fail

**A25. The database password at every start**
1. Double-click **`start-server.cmd`** and type a wrong password, then the right one.
2. As Super Admin, open **Accounts → Security log → Show all…** and choose **Data** in the kind list.
3. Close the window. Start again and type a wrong password five times.

*Expected:* (1) "That password is not right. Try again.", then the app starts and your data is there. (2) "The server started; the database was unlocked with its password (after 1 wrong password)", and "Locked the database file with a password" from A24. (3) After the fifth: "The password was wrong 5 times, so SchedWiseAI did not start. Nothing was changed." Starting again with the right password still works.
☐ Pass ☐ Fail

**A26. Changing the database password**
1. With SchedWiseAI running, open PowerShell in the SchedWiseAI folder and run `.\start-server.cmd --change-password`.
2. Close the server's window. Run `.\start-server.cmd --change-password` again. Type the current password, then a new one twice.
3. Double-click **`start-server.cmd`** and type the old password, then the new one.

*Expected:* (1) No password is asked: "SchedWiseAI is running with this database (http://localhost:8080). Close its window first, then change the password. Nothing was changed." (2) "The database password was changed. Start SchedWiseAI with the new one." (3) The old password is refused; the new one starts the app with all the data. The security log has "Changed the database password".
☐ Pass ☐ Fail

**A27. Looking inside with DB Browser: the unlocked copy** *(after A24; best after A15, so one account has two-step sign-in)*
1. Double-click **`unlocked-copy.cmd`** in the SchedWiseAI folder (SchedWiseAI may be running meanwhile). Type a wrong password, then the right one.
2. Open `data\schedwiseai-unlocked-copy.db` in DB Browser for SQLite. In **Browse Data**, look at the `faculty`, `accounts` and `sessions` tables; in **Execute SQL**, run `SELECT count(*) FROM subjects`.
3. Close DB Browser. Close SchedWiseAI's window if it is open, and start it again with `start-server.cmd`. As Super Admin, open **Accounts → Security log → Show all…** and choose **Data**.
4. Delete the copy, empty the Recycle Bin, and start SchedWiseAI again.

*Expected:* (1) "That password is not right. Try again.", then "Made an unlocked copy of the database: …\data\schedwiseai-unlocked-copy.db", a warning that it is NOT locked and should be deleted, and the window waits for a key. (2) DB Browser opens the copy: the teachers, subjects and accounts are there and the count matches the Subjects page. `password_hash` holds long random-looking text, never a password; the account with two-step sign-in shows "removed from this copy" as its key (the others show nothing); `sessions` is empty. `data\schedwiseai.db` itself still does not open in DB Browser. (3) The window warns that an unlocked copy of the database is on this computer, and the security log has "An unlocked copy of the database is on this computer: schedwiseai-unlocked-copy.db (made …)". (4) No warning, and no new line in the log.
☐ Pass ☐ Fail

**A28. Accounts made with the workbook** *(a workbook with about ten teachers: give most of them an **ID number**, leave one empty; a Dean or Program Chair account whose name is one of the teachers)*
1. As Super Admin, open **Class Schedules**, drop the workbook on the **Excel importer** card (or click the card to choose it), and in the window press **Replace my data with this file**. Read the question.
2. Press **Replace my data** and wait for the list. Tick **Show passwords**, then untick it. Press **Save as Excel** and open the file. Press **Print slips** and look at the preview (A4 and Letter); cancel it. Press **Close**.
3. Sign out. Sign in as one of the teachers with the username and temporary password of the list.
4. As Super Admin, upload the same workbook again, with one teacher added and one teacher's last name changed (the same ID number).
5. Upload it once more with two teachers' ID numbers swapped (press **Cancel** after reading the question).

*Expected:* (1) A ticked box "Make a sign-in account for the N teachers who have none"; the Dean or Program Chair is named as already signing in with another role. (2) A list "N accounts were made" opens by itself, with the ID number as username (from the name where there is none, like `msantos`) and the passwords as dots until **Show passwords** is ticked. The Excel file has the same four columns. The slips are ten on a sheet with cut lines, nothing else is on the paper, and no slip is cut. Closing does not ask, because the list was saved. (3) You must choose your own password, then see that teacher's own classes. (4) Only the new teacher gets an account ("1 already …" lines for the others); the changed name is listed and its account follows. The teacher of step 3 still signs in with the password they chose. (5) Two red lines say whose ID number is now somebody else's, and that the accounts are not moved. (6) After the upload, **Faculty > Add Faculty** offers the workbook's teachers, as E11 describes; the teachers already in Faculty are not offered.
☐ Pass ☐ Fail

**A29. A lost list, and accounts of people who left**
1. After A28, upload a workbook with a new teacher, and close the list without saving or printing it.
2. Open **Accounts**. Press **Make a new list for them**.
3. Try one of the old temporary passwords, then the new one.
4. Delete one of the teachers who has an account in **Faculty**, then look at **Accounts** and press **Delete 1 account that belongs to nobody**.
5. Type part of a name, a username and an ID number in the search box at the top, and pick an account under **Accounts**.

*Expected:* (1) It asks first, and says the passwords cannot be shown again. (2) It asks first; then a list with new passwords for exactly the teachers who have not chosen their own. (3) The old one is refused, the new one works. (4) The page says whose account is not linked; the question names it and says it cannot be undone; then the account is gone, and the security log says so. (5) The top bar's list has an **Accounts** group with the matching accounts (up to 5); picking one opens Accounts with that account's pop-up. The Accounts page itself has no search box.
☐ Pass ☐ Fail

**A30. One new teacher with an account**
1. As Super Admin, **Faculty → Add Faculty**: a name, an ID number, a subject area; leave **Make a sign-in account** ticked and save.
2. As Dean or Program Chair, add a teacher.
3. As Super Admin, open **Accounts** and press **Make the account** in the **To do** fold.

*Expected:* (1) The list opens with that one person. (2) There is no such box, and no account is made. (3) The note says one teacher has no account yet; the list opens with that person. In every case **Accounts → Security log** has a line saying who made how many accounts, and never a password.
☐ Pass ☐ Fail

**A31. A Dean and a Program Chair** *(after A2 and A3)*
1. As Super Admin, open **Accounts**, press **Add account** and open the **Role** list. Choose **Dean** and read the form, then press **Cancel**.
2. Sign in as `dean1`, then as `chair1`. Compare the sidebar, the Overview and **Class Schedules**.
3. As Super Admin, click `dean1` and press **Edit**, choose **Program Chair** and save; then make it a **Dean** again. (If `dean1` is signed in in a private window meanwhile, do something there.) Open **Accounts → Security log**.

*Expected:* (1) Four roles: Super Admin, Dean, Program Chair and Faculty Member. A Dean, like a Program Chair, is asked for the employee number and the department, and the form says "A Dean or Program Chair sees and changes only this department." (2) Under the name the sidebar says "Dean" for `dean1` and "Program Chair" for `chair1`, both with Information Technology; the pages, the Overview and the classes are the same for both (no Accounts; Departments shows only their own subject areas). (3) Both changes are saved, and the Role column says Program Chair, then Dean. `dean1` stays signed in, because the access is the same (another department signs them out: O5). The log has "Updated the account “dean1” (role: Program Chair)" and "… (role: Dean)".
☐ Pass ☐ Fail

**A32. Finding an account: search and filters** *(after A2 and A28, so there are several teacher accounts)*
1. Open **Accounts**. Read the line under the To do fold, then press **Filters**.
2. Choose **Program Chair** in the role list, then **Dean**, and press **Show results**.
3. Press **Clear filters**. In **Filters** choose **Information Technology** in the department list, then **Must choose a password** in the status list.
4. Press **Clear filters**. In **Filters** choose **Faculty Member**.
5. In **Filters** choose **Super Admin** and **Turned off**.
6. Make the window as narrow as a phone (or open the page on a phone).

*Expected:* (1) No search box (the one at the top finds accounts), **Filters** and "Showing N of N"; the pop-up has the lists *All roles*, *All departments* and *All statuses* (Active, Must choose a password, Turned off, Two-step on, Not linked to a teacher). (2) Only the Deans and Program Chairs card, with only the Program Chairs, then only the Deans; "Showing … of N" agrees, the **Filters** button shows how many are chosen, and **Clear filters** appears. (3) Everyone again; then only the Deans and Program Chairs of Information Technology; then only those of them who have not chosen their own password yet. (4) Only the Teachers card. (5) No card: "No account matches these filters." with **Clear filters**, which shows everyone again. (6) The search box and buttons wrap onto several lines, and the page does not scroll sideways.
☐ Pass ☐ Fail

**A33. One browser per account: signing in somewhere else signs the first one out** *(two browsers, or a normal and a private window)*
1. Sign in as `teacher1` in one browser. Open a second tab of the same browser on the app.
2. In another browser (or a private window), sign in as `teacher1` too. Watch the first browser for a few seconds.
3. In the first browser, sign in as `teacher1` again. Watch the second browser.
4. Sign in as `msantos` (the Super Admin) and open **Accounts → Security log**.

*Expected:* (1) Both tabs show the teacher's Overview: tabs of one browser share one sign-in. (2) The second browser opens as usual; within about 5 seconds the first browser's tab shows the *Sign in* screen (its other tab too, once you switch to it) with "You were signed out because your account was signed in on another device or browser. If that was not you, sign in and change your password." (3) The first browser works again, and within about 5 seconds the second one is at the *Sign in* screen with the same message. (4) Two *Sign-out* entries for `teacher1`: "Signed in on another device or browser". (An account with two-step sign-in on, as `chair1` after A15, signs the other browser out only once the right code is typed, not after the password alone.)
☐ Pass ☐ Fail

---

## B. Schedule generation and approval

*Start from a fresh Standard sample, signed in as Super Admin.*

**B1. Generate a schedule**
1. Open **Class Schedules** and press **Generate Schedule**.

*Expected:* A weekly timetable appears (Monday to Saturday, 7:00 AM to 8:30 PM). Classes have their real lengths (test B22) and are spread over the whole day, so some are in the evening (4:00 to 8:30 PM) too. On a wide screen the cards are on its right (on a narrow one, under it): **Schedule status** shows "Pending Review", **✓ Conflict-free** and a fitness score; then **How the AI did** and the **Excel importer**. There is no *What changed* card after a full generation. A notification says a new schedule was generated.
☐ Pass

**B2. The GA card (How the AI did)**
1. On **Class Schedules**, find the card **How the AI did**. Press **See the learning curve**; in the window press **How to read this chart**, then **Hide explanation**.
2. Sign in as a Faculty Member and press **View My Full Schedule** on the Overview.

*Expected:* (1) A pie of the class meetings on a day their teacher prefers and on other days, each with its number and share. The window **How the AI improved this schedule** gives the best schedule's score and the average of all candidates, first → last generation, how many generations ran, and a small chart with a best-score line (left scale) and an average line (right scale). The help text opens and closes. (2) A Faculty Member has no such card.
☐ Pass

**B3. Weekly Timetable and Faculty views**
1. Switch between **Weekly Timetable** and **Faculty** (a Dean or Program Chair sees this tab as **My Faculty**; a Faculty Member as **My Schedule**). In Faculty, choose different teachers.
2. In the Weekly Timetable, read the **Time** column and look at one class.

*Expected:* The grid shows every meeting once: one for a class with only lecture units or only lab units, two for a class with both. Its rows go every 30 minutes, from 7:00 AM to 8:00 PM, and the first row of each period also shows the period (7:00 AM P1, 8:30 AM P2 … 2:30 PM P6, 4:00 PM P7, 5:30 PM P8, 7:00 PM P9). Each card covers the rows of its own length (a 3-hour lab at 7:00 covers six rows, to 10:00 AM). Faculty shows a **Teacher** list, then "<name> · n classes, m meetings a week" and the teacher's week as a strip, Monday to Saturday, in the same class cards as a Faculty Member's **My week** (today marked "Today", "No classes" on a free day). Each card shows the 12-hour time such as "8:30-10:30 AM" or "11:30 AM-2:30 PM", the subject and section, and "Lab"/"Lecture" with the room or Online; clicking it opens its Class details. A class not placed yet is listed under the strip as "Not scheduled yet". Edit Assignment and the CSV export (one row per meeting) use the same 12-hour style, with the day, and join two times with " + ". A Faculty Member's **My Schedule** is the plain list it was, one row per class. Nothing is placed on Sunday.
☐ Pass

**B4. One class at a time per section, spread over the week**
1. In the **Weekly Timetable**, pick one section (for example BSIT-2A) and look at the day and time of each of its classes.
2. Open **Conflict Detection**.

*Expected:* No two meetings of that section overlap. The section's classes are on several days, not all on Monday. Conflict Detection shows **Section double-booking 0**.
☐ Pass

**B5. Each department approves its own classes** *(Standard sample, generated)*
1. As Super Admin, look at the **Schedule status** card.
2. Sign in as `chair1`, open **Class Schedules** and press **Approve** beside Information Technology.

*Expected:* (1) "0 of 1 departments approved"; Information Technology says "Waiting", and the Super Admin has no Approve button for it, because it has a Program Chair. (2) "1 of 1 departments approved" and **Approved · locked** "by All departments", with the date and time; the row says "Approved by" the Program Chair's name and the time. A notification says "Schedule approved: every department agreed." and the security log has "Information Technology approved the schedule". (B13 shows what locked means.)
☐ Pass

**B6. Not yet, with a reason** *(B5 done)*
1. As Super Admin, press **Reopen** beside Information Technology.
2. As `chair1`, press **Not yet**: **Send** cannot be pressed while the box is empty. Write a reason and press **Send**.
3. As Super Admin open **Overview**; then sign in as `teacher1` and open it too.
4. As `chair1`, press **Approve**.

*Expected:* (1) **Pending Review**, "0 of 1 departments approved". (2) The row says Not yet, with your reason, in red. (3) On the Super Admin's Overview, **Waiting for you** (under **Also here**) is open by itself, with "Information Technology says Not yet" with the reason, and **See answers**; the teacher is told nothing of it. (4) **Approved · locked** again.
☐ Pass

**B7. A change returns the schedule to Pending Review**
1. With the schedule rejected (B6), edit one class (see D1).

*Expected:* The status goes back to **Pending Review**.
☐ Pass 

**B8. Full Regenerate**
1. Press **Full Regenerate**.

*Expected:* A new schedule replaces the old one and the status is Pending Review. In the **Schedule history** window (Class Schedules) there is one more version.
☐ Pass 

**B9. A course's and a section's schedule** *(use Settings → Testing tools → Expanded multi-program sample, then Generate Schedule)*
1. On **Class Schedules → Weekly Timetable**, choose **Course: BSCS**. Then choose a **Section**, for example BSCS-2A.
2. Press **Print or download…** (right of the tabs), then **Download as a spreadsheet**.
3. Reload the page and open Class Schedules again. Then sign in as `chair1` and open Class Schedules.
4. Sign in as `teacher1` and press **View My Full Schedule** on the Overview.

*Expected:* (1) The Course list shows BSCS, BSIS and BSIT. With BSCS the grid shows only BSCS classes and the bar says "Showing 16 of 48 classes"; the Section list shows BSCS-1A to BSCS-4A in order. With a section, only that section's classes show (for example "Showing 4 of 48 classes"). (2) The file is named after the section (`timetable-BSCS-2A.csv`) and holds only its classes. (3) The Super Admin's choice is still there after the reload; `chair1` starts on All courses and keeps their own choice (each account remembers its own). (4) A Faculty Member has no Course or Section filter (they see only their own classes).
☐ Pass ☐ Fail

**B10. Printing section timetables for students**
1. With **Course: BSCS** and **All sections** chosen, press **Print or download…**, then **Print section timetables (4)**. Look at the print preview, then cancel or save it as a PDF.
2. Choose **Section: BSCS-2A** and press **Print or download… → Print BSCS-2A timetable**.
3. With a section chosen, press **Print or download… → Print this timetable** instead.

*Expected:* (1) Four pages, one per section (BSCS-1A to BSCS-4A), each headed "BSCS-1A — Class schedule" with "BSCS · 1st Semester · School year … · N classes", and a table with Monday to Saturday across and a row for each time a meeting starts down (column **Starts**); each meeting shows its whole time, "Lecture" or "Lab" (when the class has both), code, name, room (or Online) and teacher. No sidebar, buttons or other parts of the page are printed. (2) One page, for BSCS-2A only. (3) The weekly grid prints in landscape with only that section's classes, headed "BSCS-2A — Class schedule" with its semester, school year and approval status (see B12).
☐ Pass ☐ Fail

**B11. Each class's time on the Weekly Timetable** *(use Settings → Testing tools → Expanded multi-program sample, then Generate Schedule; Course: All courses)*
1. In the **Weekly Timetable**, find a day and period with two or more classes (the expanded sample always has some), and look at their cards.
2. Scroll the grid sideways to Saturday.
3. Choose one section (for example **Course: BSIT**, **Section: BSIT-2A**) and look at its cards.

*Expected:* (1) Every class card begins with its time, written as on the left of the grid (for example "8:30-10:30 AM" or "11:30 AM-2:30 PM"), and runs from the line of its start time to the line of its end time (a 7:00-10:00 AM lab starts on the **7:00 AM** line and ends on the **10:00 AM** line). Every time on the left is on its own line, and the last line is **8:30 PM**. Classes whose times overlap sit side by side, each as tall as its own length, so that day's column is wider. A moved class shows **Moved** next to its time, and clicking a card still opens Edit Assignment. (2) The grid scrolls sideways inside its white box; the rest of the page does not move. (3) One column a day, each card as tall as its meeting and showing its time.
☐ Pass ☐ Fail

**B12. Printing the weekly grid** *(Expanded multi-program sample, after Generate Schedule, as Super Admin; look at the print preview each time, then cancel or save it as a PDF)*
1. With **Course: All courses**, press **Print or download… → Print this timetable** (a Faculty Member: **Print / Save PDF**). Try A4 and Letter (short bond) paper in the preview.
2. Choose **Course: BSCS**, then **Section: BSCS-2A**, and print each.
3. In **Settings → Testing tools**, press **Teacher double-booking**, then print the grid again (undo it by generating again).
4. Print **Faculty**, and the **Reports** page.
5. Sign in as a Faculty Member and print their Weekly Timetable.

*Expected:* (1) Landscape paper, with the **Starts** column and Monday to Saturday all on the sheet and one row for each time a meeting starts; each meeting is a card with its whole time, class, teacher and room. A busy grid takes several pages: the day names repeat on each page, no card is cut in half and no card covers another. No sidebar, buttons, filters, banners or status line are printed. The heading is "Class schedule — all courses" with the school year and "Pending Review" (or "Approved"). (2) "BSCS — Class schedule" and "BSCS-2A — Class schedule", with the semester and only those classes; one section fits on one page. (3) The heading says "⚠ 1 conflict remaining in the schedule". (4) Both print upright, as before. (5) Landscape, headed "Class schedule — " and the teacher's name, with only their own classes and no note about conflicts.
☐ Pass ☐ Fail

**B13. An approved schedule is locked** *(Expanded multi-program sample, after Generate Schedule, as Super Admin)*
1. In **Settings → Testing tools**, press **Teacher double-booking**. Sign in as `chair1`, press **Approve** beside Information Technology on Class Schedules, read the question and press **Cancel**. Press **Approve** again and **OK**, then sign in as Super Admin again.
2. Look at the **Schedule status** card. Click a class in the **Weekly Timetable** and in **Faculty**, and look for **Full Regenerate**.
3. Open **Overview**, the **Schedule history** window (Class Schedules) and **Settings → Testing tools**, and press **Reset Data** in the sidebar.
4. On Class Schedules, choose a correct workbook (N3) in the **Excel importer** card.
5. Change a teacher's maximum units, add a room, and add an online subject for any section. Reload the page.
6. Sign in as `chair1` and look for the same things.

*Expected:* (1) A question that classes of Information Technology still have a conflict or wait for a place, ending "Approve anyway?". Cancel changes nothing. (2) **Approved · locked**, by whom and when, and **Unlock…**. Clicking a class opens only its **Class details** (no **Change time, room or teacher…** button), the line above the grid says "Locked: classes cannot be edited or removed", and there is no Full Regenerate. (3) Generate Schedule, every **Restore**, both samples and the test conflicts are off, and say "The schedule is approved and locked. Unlock it first (Class Schedules → Unlock)."; Reset Data asks nothing, changes nothing and says the same at the bottom of the screen. (4) The file is checked as usual, but in the window **Replace my data with this file** cannot be pressed, and the same line says why. (5) All are saved, and the schedule stays **Approved · locked**. **Schedule status** says "1 waiting to be placed" for the new subject (not "manually removed"), also after the reload, and the orange banner offers **Update affected classes** but no full regenerate. (6) The Dean or Program Chair sees **Approved · locked** and cannot unlock it; clicking a class shows its Class details without a Change button.
☐ Pass ☐ Fail

**B14. Unlock**
1. As Super Admin, press **Unlock…** on Class Schedules and **Cancel**; press it again and **OK**.
2. Look at the bell (also as `teacher1`) and, as Super Admin, at the security log (**Accounts**).
3. Edit a class (D1), press **Update affected classes**, then approve it again (B5).

*Expected:* (1) The question says that it goes back to Pending Review and that any class can be changed until it is approved again. Cancel changes nothing. After OK: **Pending Review**, classes open again, Full Regenerate is back, and every department is waiting again. (2) "Schedule unlocked: it is under review again and may change." for everyone; the log has "Schedule — Unlocked the approved schedule", with who and when. (3) Everything works as before the lock existed; approving locks it again.
☐ Pass ☐ Fail

**B15. Changing a locked schedule: you see it first** *(approved, no conflicts)*
1. In **Faculty → Edit**, press a time that shows one of a teacher's classes (it turns *Can't teach*, as in I1) and save. Press **Update affected classes** and read the window.
2. Press **Cancel**. Press **Update affected classes** again, then **Apply**.
3. Look at the **Schedule status** card, **See what changed** in the *What changed* card, the **Schedule history** window, the security log, and the bell of the teacher concerned and of another teacher.
4. Do steps 1 and 2 for a new online subject, for a deleted teacher who has classes, and for a deleted room that is in use.

*Expected:* (1) "Changes to the locked schedule" lists each class that would change (from → to) and how many do not change (for a new subject, a deleted teacher or a deleted room it also says why); the timetable behind it has not changed. (2) Cancel changes nothing. Apply makes exactly the changes that were shown; every other class is where it was. (3) Still **Approved · locked**, by All departments, as before; "What changed" lists the same classes; one more version; the log has "Changed the locked schedule: … class(es)" with the classes; everyone is told that the schedule was updated, and only the teacher concerned (and the staff) also "Schedule change for …". (4) Each time only the classes of that subject, teacher or room change.
☐ Pass ☐ Fail

**B16. A class that fits nowhere** *(approved and locked)*
1. Add an online subject for a section, with a **Fixed Day & Period** when that section already has a class. Press **Update affected classes**, read the window and close it. Reload the page.
2. Edit the subject, choose **No fixed time**, and press **Update affected classes** and **Apply**.

*Expected:* (1) "1 class cannot be placed without moving another one", with the reason (its fixed time, and the class that section already has then) and what would help; there is no Apply, and nothing changes. After the reload the subject is still "1 waiting to be placed" and the update is still offered. (2) The window shows only that class; Apply places it and the note is gone.
☐ Pass ☐ Fail

**B17. A new teacher: Give classes** *(approved and locked)*
1. **Faculty → Add Faculty**: a new name, subject area **General Education**; untick *Make a sign-in account*; **Save**. Read the question and press **Not now**.
2. In that teacher's row press **Give classes** (the calendar with a plus), read the window and close it.
3. **Delete** another teacher who teaches General Education. Press **Give classes** for the new teacher again. Untick a line, look at the numbers, untick them all, then tick them again and press **Apply**.
4. Look at Class Schedules, **Faculty** for that teacher, the **Schedule history** window, the bell and the security log. Press **Give classes** for the same teacher again.

*Expected:* (1) "… was added. Give them classes now? The schedule is approved, so only classes without a teacher, or whose teacher has left the list, can be theirs. …"; Not now changes nothing. (2) "The schedule is approved and locked, so a class keeps its teacher. …" and no Apply: no class is taken from a teacher who can keep it. (3) The window names the teacher's areas and maximum (no fair share) and lists only classes of the deleted teacher, "its teacher is no longer in the list", with their day, time and room, and the new teacher's hours before → after. The numbers below follow every tick, no other line appears, and Apply is off when nothing is ticked. (4) Exactly the ticked classes have the new teacher, at the same day, time and room; nothing else changed, and it is still **Approved · locked**. "Classes given to …" is at the top, the cards say **New teacher**, the history has "Gave classes (…)", and the new teacher has their own notification, which names nobody else. The log has "Changed the locked schedule: gave … to …". The list for the same teacher no longer has the classes they were given.
☐ Pass ☐ Fail

**B18. Give classes: nothing to give, and a schedule that is not locked**
1. Add a teacher with a subject area of their own (type it under *Add subject area*), and press **Give classes…** in the question.
2. Press **Give classes** for a teacher whose load is at their maximum, and for a busy one.
3. **Unlock…** the schedule. On **Class Schedules → Faculty** choose a teacher with few classes, press **Give classes…** and, if there is a list, **Apply**.

*Expected:* (1) "No other class needs their subject areas (…)." and no Apply. (2) The window says why there is nothing to give: no room for another class, or that the schedule is approved and a class keeps its teacher. (3) Now the list can also take classes from teachers over their maximum and from the busiest ones, up to a fair share; after Apply the status stays **Pending Review**.
☐ Pass ☐ Fail

**B19. The server keeps the lock too** *(developer test: needs the browser's developer tools; the schedule is approved)*
1. Sign in as Super Admin, press **F12**, open the **Console** tab, paste this line and press Enter:
   `fetch("/api/data").then(r => r.json()).then(d => { const g = d.data.result.genes[0]; g.slotId = (g.slotId + 1) % 54; return fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: JSON.stringify({ data: d.data, baseVersion: d.version }) }); }).then(r => r.json()).then(console.log)`
2. Reload the page.

*Expected:* The answer is `{error: "The schedule is approved and locked. Unlock it first (Class Schedules → Unlock).", scheduleLocked: true}` and the timetable is as it was: the server refuses it, whatever a page sends.
☐ Pass ☐ Fail

**B20. Platform codes on the printed section timetables** *(a generated schedule; the samples have made-up codes)*
1. On Class Schedules, **Weekly Timetable**, choose a **Course**. Press **Print or download…**: look under **Print section timetables**, press it, and look at the preview (or save it as PDF). Try **A4** and **Letter** paper.
2. In **Print or download…**, untick **Include platform codes on the section timetables** and print again.
3. Choose one **Section** and print it. Choose **All courses** again.

*Expected:* (1) **Include platform codes** is ticked. Each section's page has its timetable as in B10 and below it "<section> — Classes and platform codes": Code, Course, Units, Day, Time, Room, OrangeApps, ClassIn and Teacher, in week order, with the right codes (compare one with its subject's form). A missing code, and the day, time and room of a class that is not scheduled, show "—". The table is on the same page when it fits, otherwise whole on the next; nothing is cut off. (2) Only the timetable, and no code. (3) That section only. With All courses there is nothing to print by section, and no tick.
☐ Pass ☐ Fail

**B21. An approved department is locked before the whole schedule is**
1. As Super Admin, **Accounts → Departments…**: take BSCS out of Information Technology, type it beside Business Administration (after BSBA) and **Save departments**. In **Settings → Testing tools** load the **Expanded multi-program sample** and generate.
2. As `chair1`, press **Approve** beside Information Technology.
3. As Super Admin, click a BSIT class on the Weekly Timetable; press **Full Regenerate**; press **Reset Data** in the sidebar.
4. Press **Reopen** beside Information Technology. Put BSCS back into Information Technology (**Departments…**).

*Expected:* (1) Two departments are asked; Business Administration has no Program Chair, so the Super Admin answers it. (2) "1 of 2 departments approved". (3) "Information Technology approved this class. Reopen it first (Class Schedules)." after **Change time, room or teacher…** in the Class details, and no edit window. Full Regenerate asks "Departments that approved keep their classes. The others are built again. Continue?"; afterwards every BSIT and BSIS class is where it was, BSCS classes have moved and there are no conflicts. Reset Data changes nothing and says "Some departments have approved their classes. Reopen or unlock first (Class Schedules)." (4) The classes can be edited again.
☐ Pass ☐ Fail

---

**B22. Lecture and lab meetings** *(Standard sample, generated)*
1. In **Subjects**, pick a subject with both lecture units and lab units (for example `3 (5 hours)`: 2 lecture + 1 lab) and press **Edit**. Read the line under the units, then **Cancel**.
2. In the **Weekly Timetable**, find that class.
3. Click one of its cards. Under **Lab time** choose a time that covers its lecture, and press **Save Changes**.
4. Add a subject with **Lab units** `5`.

*Expected:* (1) "Meets: 2 hours online lecture + 3 hours lab". (2) Two cards: **Lecture** (Online, 2 hours) and **Lab** (a lab room, 3 hours), usually with the same teacher on any two times of the week. (3) "The lecture and the lab overlap. Choose another time." and nothing changes. (4) "The lab is 15 hours, longer than a school day (13.5 hours)."
☐ Pass ☐ Fail

---

---

**B23. A lower employment maximum previews a schedule repair** *(generated schedule; a Full-time teacher has more than 12 assigned hours)*
1. In **Faculty**, edit that teacher, choose **Part-time**, and press **Save**.
2. Read the employment-status and schedule preview. Press **Cancel**, then repeat and press **Apply status and schedule changes**.
3. Check the teacher's status and hours in **Faculty**, the moved classes in **Class Schedules**, and **Conflict Detection**.

*Expected:* Save opens a preview that names the current hours, the 12-hour maximum, the proposed remaining hours, and every affected class. Cancel leaves the old status and schedule intact. Apply saves the status and the exact displayed repair together; the teacher is at or below 12 hours and the repaired schedule has no new conflicts. If the whole schedule or a department is approved, its existing lock and exception rules still apply.
â˜ Pass â˜ Fail

**B24. An impossible workload repair is not applied** *(a status change whose excess classes have no legal replacement)*
1. Use a test schedule where all qualified alternatives are at their caps or unavailable for the affected class. Edit an over-12-hour Full-time teacher to **Part-time** and press **Save**.
2. Review the classes marked as unable to be placed. Close the preview and check the teacher's form and the schedule again.

*Expected:* The preview explains which class cannot be placed and disables **Apply status and schedule changes**. Closing it leaves the Full-time status and original assignments unchanged. The server also refuses a direct status-only save, so the limit cannot be bypassed through another role or browser request.
â˜ Pass â˜ Fail

## C. Conflicts

*Start with a generated, conflict-free schedule.*

**C1. A clean schedule**
1. Open **Conflict Detection**.

*Expected:* The page lists ten rule categories (teacher double-booking, room double-booking, section double-booking, unqualified teacher, teacher unavailable, room-type mismatch, fixed time not respected, room capacity, over the maximum hours, cannot be scheduled) and the total is 0.
☐ Pass

**C2. Create a conflict by hand and watch the count update**
1. In **Class Schedules**, click any class, press **Change time, room or teacher…** (see D1) and move it to a time when that teacher already has another class.
2. Save.

*Expected:* The header changes to **⚠ 1 conflicts remaining** straight away, with no regenerate needed. The Conflict Detection page and the sidebar badge show the same number.
☐ Pass 

**C3. Test conflicts (eight kinds)**
1. Open **Settings → Testing tools**. Under "Create test conflicts" press each button one at a time, then **Create all of them**.

*Expected:* Each button says exactly what it changed (for example, **Section double-booking** moves a class to a time when its section already has another class). After each one, Conflict Detection shows that kind counted, and only that kind goes up. The tool does not create an over-maximum conflict: the server now refuses any save that would leave a teacher above the maximum for their employment status. Earlier test conflicts are not undone by later ones.
☐ Pass

**C4. Update affected classes**
1. With conflicts present, open **Class Schedules**. Press **Update affected classes** in the orange banner.

*Expected:* Only the classes that broke a rule move. The **What changed** card on the right says how many classes the update moved; **See what changed** opens a window that lists each move (from → to) and how many classes stayed put. **Schedule status** returns to **✓ Conflict-free**.
☐ Pass

**C5. Banner when nothing was flagged**
1. Edit a teacher (E2) so that one of their classes becomes unqualified.
2. Open **Class Schedules**.

*Expected:* A banner "Conflicts found in this schedule" appears with the violation count and an **Update affected classes** button.
☐ Pass

**C6. Maximum hours come from the employment status**
1. In **Faculty**, edit a teacher whose load is below 12 hours. Look at **Maximum Teaching Hours (a week)**, choose **Part-time**, and look again. Save.
2. Reopen that teacher's form and choose **Full-time**. Save.

*Expected:* The maximum is not a box to type in: it reads "24, set by the employment status" and "12, set by the employment status". Both status changes save because the teacher remains within the applicable maximum. A status change that would put a teacher over the new maximum is covered in B22; it requires a repair preview and cannot save by itself.
☐ Pass

**C7. A subject that cannot be scheduled**
1. In **Subjects → Add Subject**, add a subject (**New subject…** with any code and name, and any section) with **Lab units** `1` (a laboratory class) and **99** enrolled students (more than any lab seats). Save.
2. Open **Class Schedules** and press **Update affected classes**. Then open **Conflict Detection**.
3. Edit the subject, set **Lecture units** to `3` and **Lab units** to `0` (now an online class), save, and press **Update affected classes** again.

*Expected:* After step 2 the header shows **⚠ 1 conflicts remaining**, not Conflict-free. The banner says "Some subjects cannot be scheduled", with no Update button (an update cannot help), and the class is not drawn in the grid. Conflict Detection shows **Cannot be scheduled: 1** and lists the subject with what to change ("No laboratory seats 99 students…"). After step 3 the class is placed and the schedule is **✓ Conflict-free** again.
☐ Pass ☐ Fail

**C8. Who and what causes each conflict, and fixing it by hand on the Weekly Timetable** *(Super Admin, a generated schedule)*
1. Open **Settings → Testing tools** and press **Create all of them**, then **Teacher double-booking** three more times. Open **Conflict Detection** and read the list of rules. Click **Faculty double-booking** (red); in its pop-up press **2**, then **Previous**.
2. Click **Faculty double-booking** again and click a sentence. On the Weekly Timetable, click one of the classes outlined in red, press **Change time, room or teacher…**, choose a free **Time Slot**, and press **Save Changes**. Then press **Back to Conflict Detection**, and afterwards open **Class Schedules** from the sidebar.
3. Approve the schedule (B5), open **Conflict Detection**, click another sentence, and click a class outlined in red.
4. Sign in as a Dean or Program Chair whose department has a conflict (A2), and open **Conflict Detection**.

*Expected:* (1) One line per rule: a green tick and *None*, or a red count; only a red line opens. Its pop-up has one sentence per conflict. It names the classes (subject code · section), the teacher, the room and the time, for example "… teaches IT101 · BSIT-1A and GE102 · BSIT-2A at the same time (Fri 5:30-7:00 PM)." The sentences of a rule add up to its count (three classes at the same time are one sentence that counts 2). A teacher or room deleted since is "a removed teacher" or "a removed room". Each sentence ends with **Show on the grid**. Eight sentences show at a time: "1–8 of N" with **Previous** (greyed), the page numbers and **Next**; **2** shows the next eight, and Previous goes back. A rule with eight or fewer has no page buttons. There is no **Update affected classes** box on this page. (2) Class Schedules opens on the **Weekly Timetable** with all courses shown. The conflict's classes have a red outline and *In conflict*, the first one is in view, and a red line above the grid repeats the sentence and says "Click a class outlined in red to move it to another time or room." The class's **Class details** open; its Change button opens the edit window, and after saving it is at its new time. Back on Conflict Detection, Faculty double-booking is one lower and that sentence is gone. From the sidebar, Class Schedules shows no red outline. (3) The red line says the schedule is approved, so press **Unlock…** first; clicking a red class shows its Class details without a Change button. (4) The counts are there, but the red lines do not open (no sentences, no links).
☐ Pass ☐ Fail

---

## D. Manual editing

**D1. Edit one class**
1. In the Weekly Timetable, click a class. Its **Class details** open (subject, section, teacher, room, when, class codes); press **Change time, room or teacher…**. A dialog "Edit Assignment" opens.
2. Change the **Time Slot** (a class with a lecture and a lab has **Lecture time (online)** and **Lab time**), then press **Save Changes**.

*Expected:* The class moves. The conflict count is recalculated at once and the status becomes Pending Review.
☐ Pass

**D2. Only suitable choices are offered**
1. Open the edit dialog for a laboratory class and for an online class.

*Expected:* **Faculty** lists only teachers with the needed specialization. **Room** for a lab class lists only labs with enough seats (with their capacity); for an online class it shows "Online class — no room needed". Times at which the meeting would run into one of the chosen teacher's unavailable periods are marked "— teacher unavailable". Only times at which the meeting ends by 8:30 PM are listed.
☐ Pass ☐ Fail

**D3. Fixed-time subjects**
1. Make a subject with a fixed day and period (F2), regenerate, then open its edit dialog.

*Expected:* The fixed time cannot be changed: it shows "📌 Fixed: <time> — change it in Subjects". With a lecture and a lab, the lecture is the fixed one; the lab time can still be chosen.
☐ Pass

**D4. Remove a class**
1. In the edit dialog, press **Remove**.

*Expected:* The class disappears from the grid. **Schedule status** shows "1 unscheduled (manually removed)". It is **not** counted as a conflict.
☐ Pass

---

## E. Faculty

**E1. Add a teacher**
1. Open **Faculty → Add Faculty**. Enter a name, tick at least one subject area (or type a new one in the box under them and press **Add**), choose some preferred days, and click one or two **Preferred time slots**. Leave **Times they can't teach** empty, then save.

*Expected:* The form starts with no subject area ticked. With sample data (no workbook uploaded yet) it also says teachers can be chosen from the school's workbook after one is uploaded with the Excel importer. The teacher appears in the list with 0 hours; their **Faculty Profile** shows the preferred periods under **Preferred Time Slots**, separately from **Unavailable Times**; the card shows the status **Underloaded** (or "No assignment yet" if no schedule exists). Preferred periods are a soft scheduling preference; they do not block other times.
☐ Pass ☐ Fail

**E2. Edit a teacher and see conflicts update**
1. With a generated schedule, edit a teacher who has classes. Untick their subject areas and tick only one they do not teach. Save.
2. Open **Class Schedules** and **Conflict Detection**.

*Expected:* The conflict count rises straight away ("Unqualified" rows), and the banner from C5 appears on Class Schedules. It does so too while a new subject waits to be placed (add one first, without updating), and each count matches its sentences on Conflict Detection.
☐ Pass ☐ Fail

**E3. Validation**
1. In the Add Faculty form, leave the name empty or leave every subject area unticked, then try to save. If the form opens with teachers from the workbook, press **Not in the school's data? Type the details instead** first.

*Expected:* The form does not save and the dialog stays open.
☐ Pass ☐ Fail

**E4. Delete a teacher who has classes**
1. Delete a teacher who is teaching in the current schedule. First press **Cancel** in the confirmation, then delete again and confirm.

*Expected:* The confirmation names the teacher and how many classes they teach; Cancel changes nothing. After confirming, the teacher is removed. The schedule is flagged ("… was removed — N class(es) need a new teacher") and the count shows conflicts. **Update affected classes** gives those classes a new teacher.
☐ Pass ☐ Fail

**E5. Profile and schedule links**
1. In the Faculty list, press **View Profile**, then **View Schedule** for a teacher.

*Expected:* The profile shows employment status, maximum hours (Full-time 24, Part-time 12), current load, specializations, preferred days, preferred time slots, teaching time and unavailable times. View Schedule opens Class Schedules on that teacher.
☐ Pass ☐ Fail

**E6. Form messages and limits**
1. Open **Add Faculty** and press **Save** after each of these: (a) leave the name empty; (b) type the name of an existing teacher in different capitals; (c) untick every subject area. (d) Look for a box to type the maximum teaching hours in.
2. Finally enter valid values and save.

*Expected:* Each time a red message says what is wrong and nothing is saved: "Enter the teacher's full name.", "Another teacher is already called … Names must be different, because a teacher's sign-in account is linked by name.", "Tick or add at least one subject area." (d) There is none: **Maximum Teaching Hours (a week)** reads 24 or 12 from the employment status and cannot be changed by hand. With valid values the teacher is saved and the dialog closes.
☐ Pass ☐ Fail

**E7. Teaching time**
1. With a generated schedule, edit a teacher whose **Teaching Time** in the Faculty list says *Any time* and who has a class before 4:00 PM. Under **Teaching time** tick only **Evening** and save.
2. Open **Class Schedules** and press **Update affected classes** in the banner.

*Expected:* (1) The form explains the three times (Morning 7:00-11:30 AM · Afternoon 11:30 AM-4:00 PM · Evening 4:00-8:30 PM; none ticked means any time). The Faculty list shows *Evening* for that teacher, the profile shows "Evening (4:00-8:30 PM)", and the conflict count rises straight away (the *Faculty unavailable* row: one per class outside the evening). (2) Only that teacher's daytime classes move, all into evening periods, and the schedule is conflict-free again.
☐ Pass ☐ Fail

**E8. Find teachers: cards, chips, search, filters and sorting**
1. With a generated schedule (for example from `SchedWiseAI-teaching-time-sample.xlsx`), open **Faculty**. Read the header, the chips and one card.
2. Click the **Evening** chip, then click it again.
3. Type part of a teacher's name in the search box at the top (for example `ana`) and pick one; close the profile. The Faculty page has no search box of its own.
4. Press **Filters**: choose **Part-time** under employment and **Sort: Most loaded first**, then **Show results**. Press **More → Download CSV (teachers shown)**.
5. In **Settings → Testing tools** press **Teacher over the maximum**, come back to **Faculty** and click the **Overloaded** chip.
6. Click a card.

*Expected:* (1) The header says how many teachers, with **More** and **Add Faculty** on the right. The chips are Everyone, Overloaded, Without classes (these two only once a schedule exists), one per employment status and one per teaching time, each with its count. Each card has initials, name, ID number · employment, "N of M hours" with the load bar, the subject areas as tags and the load status. (2) Only teachers whose teaching time includes the evening are shown, "Showing N of M" agrees, and the chip is highlighted; the second click shows everyone again. (3) The top bar lists matching teachers under **Faculty**; picking one opens their Faculty Profile. (4) Only part-time teachers, the busiest (largest share of their maximum) first; the CSV holds exactly the teachers shown. (5) Only the overloaded teacher is shown and the **Filters** pop-up's load status reads *Overloaded*. (6) The **Faculty Profile** opens with **See schedule**, **Give classes**, **Edit** and **Delete** at the bottom (a Dean's or Chair's shared teacher has only the first two). With a school-sized list (153 teachers) the page opens and filters without a noticeable delay.
☐ Pass ☐ Fail

**E9. ID numbers**
1. **Add Faculty**: type `a@b` as the ID number and save; then another teacher's number (in other capitals); then your own.
2. Look for it on the teacher's card, in the search box at the top, in the **Faculty Profile** and in **More → Download CSV**.
3. Edit the teacher and empty the field.
4. **More → Upload from a CSV file…** with the columns `name,idNumber,specializations` and a number that is already taken.
5. Sign in as a teacher and look at **My details** on the Overview.

*Expected:* (1) The first two are refused with the reason (which characters are allowed; whose number it is); the third is saved. (2) It is there in all of them. (3) It is saved as none; several teachers may have none. (4) Refused with the row and whose number it is; nothing is imported. (5) The ID number is the first line. A teacher chosen from the workbook (E11) gets the workbook's ID number automatically, and that box is read-only until the workbook is corrected and uploaded again.
☐ Pass ☐ Fail

**E10. Status: Full-time or Part-time** *(with a generated schedule)*
1. Open **Faculty** and read the line under each card's name. Point at a load bar.
2. **Edit** a full-time teacher (click the card, then **Edit**), choose **Part-time** as the employment status and save.
3. Click the **Part-time** chip, then press **More → Download CSV (teachers shown)**.

*Expected:* (1) The line under the name gives the ID number and the employment status, Full-time or Part-time; the load status (Balanced, Overloaded, …) is the pill at the card's corner. Pointing at the bar says the load status and why. (2) That teacher's card says Part-time at once. (3) Only part-time teachers are listed; the CSV has a *Load Status* column (Balanced, Overloaded, …) and an *Employment Status* column.
☐ Pass ☐ Fail

**E11. Add a teacher from the workbook: the ID number is automatic** *(after a workbook upload, A28 or N9, whose Faculty sheet has a teacher not yet in Faculty, with an ID number)*
1. Open **Faculty > Add Faculty**. Read the choice at the top, type part of a teacher's name or ID number in the filter box and choose the teacher.
2. Read the name and ID number boxes. Change a scheduling field (for example a preferred day), then save.
3. Open **Add Faculty** again and read the list. Delete the teacher you just added, then open **Add Faculty** once more. Reload the page and open it again.
4. Press **Not in the school's data? Type the details instead.** Add a teacher who is not in the workbook, with no ID number.
5. If the workbook has a teacher with no ID number, choose that teacher and save.

*Expected:* (1) The form opens with **Teacher from the school's workbook**, a filter box and a list of the workbook's teachers who are not in Faculty, sorted by name and shown "Last, First Middle - ID number" (or "no ID number"). (2) Picking one fills the last, first and middle names (or the whole name for an older workbook), the ID number, subject areas, employment status, preferred days, teaching time, times they can't teach and preferred time slots. The name and ID number boxes are grey and read-only, with a note that they come from the workbook; the scheduling fields stay editable. (3) The teacher is saved with the workbook's ID number and appears in the Faculty list. The list no longer offers them; the other workbook teachers remain. Deleting the teacher offers them again. The list is still there after a reload, because the workbook roster is saved with the school's data. (4) The typed form works as before; its optional ID box is labelled "ID number (if not in the workbook)". (5) A workbook row with no ID number fills an empty ID box that says the workbook has none, and the teacher is saved without an ID number. **More → Upload from a CSV file…** is unchanged.

☐ Pass ☐ Fail

---

## F. Subjects, rooms and platform codes

**F1. Add an online subject**
1. Open **Subjects → Add Subject**. Choose **New subject…** and type a code and a name, choose a section such as `BSIT-2A` from the list, set **Lecture units** `3` and **Lab units** `0`, choose the subject area, type the students, and save.

*Expected:* Under the units the form reads "3 hours a week in the teacher's load · Online: no room needed". The subject appears in the list, and is still there after you reload the page. If a schedule exists, a banner says the new subject needs to be placed (also after a reload). **Update affected classes** places it without moving other classes.
☐ Pass ☐ Fail

**F2. Subject with a fixed day and period**
1. Add or edit a subject and set **Fixed Day & Period** (for example Saturday, period 1). Regenerate.

2. Edit a subject with `2` lab units (6 hours) and set its fixed time to Saturday, period 7 (4:00 PM). Save.

*Expected:* (1) The class's first meeting (the lecture, if it has one) always starts at the chosen time, in every regenerate. (2) Refused: "The lab is 6 hours, so it cannot start at 4:00 PM: it would end after 8:30 PM."
☐ Pass ☐ Fail

**F3. Prerequisite check**
1. Edit a first-year subject and choose a fourth-year subject as its **Prerequisite**.

*Expected:* An orange line on the Subjects page says "1 prerequisite issue"; **See them** opens the list, which says the prerequisite is scheduled in a later year or semester.
☐ Pass ☐ Fail

**F4. Delete a subject**
1. Delete a subject that is in the current schedule, and confirm.

*Expected:* A confirmation names the subject and section first (Cancel changes nothing). After confirming, the subject and its class disappear and the other classes stay with the right subjects (none shift to another subject).
☐ Pass ☐ Fail

**F5. The curriculum board and filters**
1. Open **Subjects**. Read the columns and one card, then click a card.
2. Press **Filters** and choose a **School Year**, **Program** or **Category**.

*Expected:* (1) One column per year level (1st to 4th Year, with its count; an "Other" column only when a class has another year level). Each card is one subject of one program: code, Online or Laboratory, name, "N sections · H hours" and a pin when a section has a fixed time. The card opens a pop-up with the program, year level, category, units and hours, specialization and prerequisite, then one row per section (school year and semester, type, enrolled, fixed time) with Edit and Delete. (2) The board and "Showing N classes of M" change to match; **Clear filters** brings everything back. **More** holds Upload from a CSV file, Download CSV (classes shown) and Class codes.
☐ Pass ☐ Fail

**F6. Add a room**
1. Open **Rooms → Add room**. Enter a name and capacity. Save. Click its card.

*Expected:* The room has its own card (name, seats and, once there is a schedule, "X of Y hours" with a bar and *Not used*, *Has room*, *Busy* or *Almost full*). Its pop-up shows the week (taken periods shaded), the classes in it, and **Edit** and **Delete**. There is no room type to choose (all rooms are laboratories). A Dean or Program Chair sees the same cards and pop-up without Add, Edit or Delete; picking a room in the top bar's search opens its pop-up.
☐ Pass ☐ Fail

**F7. Delete a room that is in use**
1. Delete a room that has classes in the current schedule, and confirm.

*Expected:* A confirmation names the room and how many classes use it (Cancel changes nothing). After confirming, the schedule is flagged ("… was removed — N class(es) need a new room"). **Update affected classes** re-places only those classes.
☐ Pass ☐ Fail

**F8. Subject form messages**
1. Open **Add Subject**. Choose the subject and the section of a class already in the list and press **Save**. Then choose **New subject…**, type the same code in small letters and press **Save** again.
2. Choose **New section…** and type a new section name. Set **Lecture units** and **Lab units** to `0` and save; then set Lecture units to `2`, Lab units to `1` and **Enrolled Students** to `2.5` and save.

*Expected:* Red messages: "<code> is already offered to section <section>.", "Lecture units and Lab units together must be 1 to 10." (also under the units as you type), "Enrolled students must be a whole number." With 2 and 1 the line under the units reads "5 hours a week in the teacher's load · Laboratory: needs a lab room". Nothing is saved until the values are valid.
☐ Pass ☐ Fail

**F9. Room form messages**
1. Open **Add room**. Type the name of an existing room and save. Then use a new name with **Capacity** `-1` and save.

*Expected:* Red messages: "There is already a room called …" and "Capacity must be a whole number." Nothing is saved until the values are valid.
☐ Pass ☐ Fail

**F10. The platform codes of one class** *(a generated schedule)*
1. Edit a subject. In **OrangeApps code** type `  00123 ` (with the spaces), empty **ClassIn code**, and save. Edit it again.
2. Type 41 letters in **ClassIn code** and save. Then type the ClassIn code of another class.
3. Approve the schedule. Change a code of a class and save. Look at Class Schedules, the bell, and the security log (**Accounts**).

*Expected:* (1) Both boxes are optional. The code is `00123`: the spaces are gone and the zeros are there; the emptied one is gone. (2) "ClassIn code: A code can have at most 40 characters." and nothing is saved. For a code another class has, a note names that class and says to check that this is meant; saving works. (3) Still **Approved · locked**; no class moved and no update is asked for. The bell has "Platform codes changed for <teacher>: <class>." and the log "Schedule — Changed the codes of <class>"; neither shows a code.
☐ Pass ☐ Fail

**F11. A teacher reads the codes of their own classes** *(`teacher1` has classes)*
1. Sign in as `teacher1`. Look at the **Overview** (the next class's card) and **View My Full Schedule → My Schedule**. Press **Copy** beside a code and paste it into a text box.
2. Press **F12**, open the **Console** tab, paste this line and press Enter: `fetch("/api/data").then(r => r.json()).then(d => console.log(d.data.sections.filter(s => s.orangeAppsCode || s.classInCode).map(s => s.subjectCode + " " + s.sectionName)))`
3. As Super Admin, open **Class Schedules → Faculty** and choose the same teacher.

*Expected:* (1) The Overview's next class shows its OrangeApps and ClassIn code, and on My Schedule each of their classes does (a class without one shows nothing; the Overview keeps to the next class, so the other classes' codes are on My Schedule); Copy says "Copied" for a moment and the pasted text is exactly the code. (2) Only that teacher's own classes: the server sends no other class's codes. (3) The same codes.
☐ Pass ☐ Fail

**F12. Many codes at once: Class codes…** *(a generated schedule; needs Excel)*
1. As Super Admin, press **More → Class codes…** on **Class Schedules** (it is a button on **Subjects** too) and read the window. Press **Download list (.xlsx)** and open the file.
2. In Excel change one code, type `00077` over another, empty a third cell, and save. Press **Choose filled list (.xlsx)…**, choose it, read the result and press **Cancel**. Choose it again and press **Apply**.
3. Change a **Section** in a row with a code to `ZZ-9`, copy another row to the end of the list, save and choose the file. Then choose a photo renamed to `photo.xlsx`.
4. Approve the schedule and do step 2 with other codes. Look at the bell (also as a teacher concerned) and the security log.
5. Sign in as `chair1` and `teacher1`.

*Expected:* (1) The window says how many classes have both codes. The list has one row per class with its program, subject, section, teacher, day, time and codes. With **only classes without both codes** ticked (shown when there are any) it has only those. (2) It says how many codes are new, changed and as they were, and lists each change (class, platform, from → to). The emptied cell is not in it: an empty cell leaves the code as it is. Nothing changes until Apply; then exactly those codes, and `00077` keeps its zeros. (3) "Row …, Subject code: There is no class …", and "… is on row … already."; Apply cannot be pressed, and nothing changes. The photo "could not be read as an Excel workbook (.xlsx)". (4) The same, and it stays **Approved · locked**. Each teacher concerned has one notification about their own classes (everybody gets one notice instead when more than ten teachers are concerned), and the log has "Added or changed the codes of … class(es) (list …)". No code is in any of them. (5) The Dean or Program Chair has the window; the teacher does not.
☐ Pass ☐ Fail

**F13. The subject and the section come from the list**
1. Open **Subjects → Add Subject** and open **Subject Code**, then **Section Name**.
2. Choose a laboratory subject from the list (one with a lab unit), and look at the fields below it.
3. Choose **New subject…**, then that subject again. Choose **New section…**.
4. Close the form and press **Edit** on a subject in the list.

*Expected:* (1) The lists have the subject codes (with their names) and the sections already in the data, and **New subject…** / **New section…** at the end. (2) The subject name, Lecture units, Lab units, subject area, category, year level, semester, prerequisite and program are that subject's; they can still be changed. (3) **New subject…** shows a **New subject code** box and empties the name; choosing the subject again hides the box. **New section…** shows a **New section name** box. (4) The form shows that class's own subject, section and units.
☐ Pass ☐ Fail

---

## G. CSV import and export

Import works by **pasting** CSV text into a box. There is no file chooser.

**G1. Export**
1. On Faculty and Subjects press **More → Download CSV**, and on Rooms **More → Download rooms (CSV)**. Open one file in Excel or Google Sheets.

*Expected:* A `.csv` file downloads with a header row and one row per record. Commas inside names do not break columns.
☐ Pass ☐ Fail

**G2. Import with the example template**
1. On Faculty press **More → Upload from a CSV file…**, then **Load example template**, then **Import**.

*Expected:* The dialog closes and the new teacher appears. Repeat for Subjects and Rooms.
☐ Pass ☐ Fail

**G3. Bad rows are rejected**
1. Press **More → Upload from a CSV file…** on Faculty and press **Load example template**. In the data row, delete the specializations `"Programming;Databases"`, keeping the commas on both sides. Press **Import**.

*Expected:* A red message "Nothing was imported. Row 1: specialization is missing." and no teacher is added. Also try a blank name, and a subject with `lectureUnits` set to `abc` ("lectureUnits and labUnits must be whole numbers."). (Any subject area name is accepted, because every school has its own: a new name becomes a new subject area.)
☐ Pass ☐ Fail

**G4. Subject import with a fixed time**
1. Import the Subjects example (it includes `NSTP1` with `fixedDay` Sat and `fixedPeriod` 1).

*Expected:* NSTP1 appears and shows a fixed time on Saturday, period 1.
☐ Pass ☐ Fail

**G5. Spreadsheet formulas are not run**
1. Add a teacher named `=1+1` (or `+SUM(1,1)`). Press **More → Download CSV** on the Faculty page and open the file in Excel or Google Sheets.

*Expected:* The cell shows the text `=1+1`, not the number 2. (The exported file puts an apostrophe in front, which spreadsheets hide.) Delete the test teacher afterwards.
☐ Pass ☐ Fail

---

## H. Teaching load and departments

*Start with a generated schedule.*

**H1. The load bars on the Faculty page**
1. Open **Faculty** and look at the load bars on the cards. Hover a bar.
2. Look at the sidebar.

*Expected:* (1) Each teacher's card has "N of M hours" and a bar: as wide as their load % of their own maximum (full at 100% and over), coloured by their status (Overloaded red, Near capacity orange, Balanced green, Light load blue, Underloaded grey), with a dark mark at 80%, and the % beside it; hovering says the load status and why (for example "Balanced: …"). The line under the name says Full-time or Part-time (E10). A shared teacher of a Dean or Program Chair also has "… for other departments". (2) There is no Workload Management page.
☐ Pass ☐ Fail

**H2. The statuses agree**
1. Compare a few teachers' load status on Faculty (the pill on each card) with the Overview's *Teaching load* card (a sentence under its title, then the number of teachers in each status) and the Faculty Teaching Load report. Press **See Faculty** on that box.

*Expected:* Every page gives each teacher the same status, the bars agree with it, and the Overview's numbers are the Faculty page's statuses counted. **See Faculty** opens the Faculty page.
☐ Pass ☐ Fail

**H3. Departments**
1. Open **Departments** (Super Admin). In **Settings → Testing tools** press **Teacher over the maximum** and open it again. Click a card.
2. Press **Download CSV**.
3. Sign in as a Dean or Program Chair and open **Departments**.

*Expected:* (1) Three tiles (Subject areas, Average load, Need attention), then one card per subject area found in the data (the teachers' and the subjects'): its name, a pill (No qualified teacher, Overloaded teacher, Conflict, No classes or All good), "N teachers · M classes" and a load bar with the %. Areas with a problem come first; after the test button the overloaded teacher's area says *Overloaded teacher* and *Need attention* is 1 or more. The card opens a pop-up with each problem and **What to do**, then each teacher's hours and status. (2) The file has Specialization, Faculty, Sections, Teaching Load, Overloads and Conflicts. (3) The page is titled "Subject areas of <department>" and shows only the subject areas of their own classes.
☐ Pass ☐ Fail

**H4. The Overview, one next step** *(Super Admin, then a Dean or Program Chair)*
1. As Super Admin, open **Overview**. Read it from the top.
2. Sign in as a Dean or Program Chair whose department has not answered yet and open **Overview**. Choose a **Subject area** in the *Workload by subject area* card.
3. Approve on Class Schedules (B5) and open **Overview** again. Then, after a Super Admin reopens the department, answer **Not yet** with a reason and open it again.
4. Make the window as narrow as a phone.

*Expected:* (1) Four levels, top to bottom: the **This term's schedule** card with an amber left edge (the four steps as short bars: green done, amber now, grey later; the title, its sentences and its buttons, as before); **At a glance** with three tiles (Classes "for N teachers in M rooms", Conflicts, Near or over their maximum; "—" and "no schedule yet" before a schedule); the **Teaching load** card, always open, with **See Faculty →**; then **Also here** with **Waiting for you** (open by itself when something waits) and **Notifications** ("n new"), which open and close. (2) **Your next step** says "Approve <department>'s classes" with **Look over my classes** (opens Class Schedules); the tiles are Classes, Teachers and Problems; the filter sits in the card's header and narrows both its table and **Problems to fix** (the tile and the row say "in <area>"). (3) After approving: "The schedule is approved and locked" (or "Your classes are approved" while another department has not); after Not yet: "You answered Not yet" with your reason in quotes. (4) Nothing scrolls sideways; the tiles stack and the buttons stay full width.
☐ Pass ☐ Fail

---

## I. Unavailable times

**I1. Unavailable times are set by the school, not asked for** *(a generated schedule that is not approved)*
1. As `teacher1`, `chair1` and `msantos`, look at the **Overview**, at **Faculty** (not for `teacher1`) and at the Weekly Timetable (**Class Schedules**; for `teacher1`, **View My Full Schedule**).
2. As `msantos`, **Faculty → Edit** a teacher who has classes. In the day-and-period grid, press a time that shows one of their classes, and save.
3. Open **Class Schedules** and press **Update affected classes**, then **See what changed**.

*Expected:* (1) Leave and availability requests were removed on 2026-12-14: there is no **Request Availability Change / Leave** button, no *My requests*, no *Leave & Availability* tab, no Approve or Deny for a request and no "On leave" on the grid. (2) The grid's key has only *Can't teach* and *Current class*; the time you pressed turns red and says "Can't teach" over the class. (3) Before the update an orange banner says "Conflicts found in this schedule". After it the banner is gone, *What changed* says "This update moved 1 class; … stayed where they were.", and **See what changed** lists that class (from → to); the other classes stay where they were.
☐ Pass ☐ Fail

---

## J. History, reports and notifications

**J1. Schedule history**
1. Generate three schedules (Full Regenerate twice), and update one (B3). On **Class Schedules** press **More → Schedule history (4)…**.
2. Sign in as a Dean or Program Chair and open **Class Schedules**; sign in as a Faculty Member and press **View My Full Schedule** on the Overview.

*Expected:* (1) A window "Schedule history": a pie "How the saved versions were made" with Full generation 3 and Update 1, each with its number and share (only the kinds there are), and the saved versions, newest first, each with its type, date (as "Today, 2:15 PM"; pointing at it shows the full date and time), conflicts, fitness and generations, and the Best and Current marks. The list fits the window: every **Restore** is in view without scrolling sideways (on a computer screen). Press **Restore** on an older one. (2) Neither has the button; nobody has a Schedule History page.
☐ Pass ☐ Fail

**J2. Restore a version**
1. After Restore, open **Class Schedules** and **Conflict Detection**.

*Expected:* The older schedule is now current and its conflict count is checked against *today's* data. A notification says it was restored. If subjects were added after that version, a banner says how many need to be placed, and **Update affected classes** places them. (Restore is off while the schedule is approved: B13.)
☐ Pass ☐ Fail

**J3. Reports**
1. Open **Reports**.

*Expected:* Four tabs: Teaching load, Room use, Department summary (Subject area summary for a Dean or Program Chair) and Conflicts. One report shows at a time: Faculty Teaching Load, Room Utilization (with a room × day heat map), the summary table, and the Conflict Report (the total, the approval and a table of rules, those with 0 in grey). Press **CSV** on one report. The two charts have one bar per row with the full name on the left: no names overlap, even with many teachers (a long chart scrolls inside its box and prints whole).
☐ Pass ☐ Fail

**J4. Print or save as PDF**
1. On **Reports** press **Print or save as PDF** (or **Print or download… → Print this timetable** on Class Schedules). Choose "Save as PDF" in the print dialog.

*Expected:* The preview shows the report or timetable without the sidebar, menu or buttons. From Reports all four reports print, whichever tab is open.
☐ Pass ☐ Fail

**J5. Notifications**
1. Click the bell icon. Click one notification, then **Mark all read**.
2. With more than 3 notifications, press **See more…** in the bell.
3. Press **Clear** in the bell, then reload the page. Sign in with another account and open its bell.

*Expected:* (1) The bell lists the 3 newest. The red unread count drops as you read items, and goes to zero after Mark all read. (2) A window lists all of them, 10 a page, with the page buttons. (3) The bell says "No notifications." and stays empty after the reload; a new notification shows up in it as usual. The other account's bell is unchanged.
☐ Pass ☐ Fail

**J6. Search (Super Admin, Dean or Program Chair)**
1. Click the search box in the top bar and type part of a teacher's name. Use the arrow keys and press **Enter**.
2. Search for a subject code, then a room name, and click a result. Then type nonsense such as `qqq`, and press **Esc**.

*Expected:* Results appear as you type, grouped under Faculty, Subjects and Rooms. Enter opens the highlighted teacher's profile; a subject opens its edit form; a room opens its edit form (for a Dean or Program Chair, the Rooms page; a Dean or Program Chair finds only their own department's teachers and subjects). Nonsense shows "No matches for "qqq"." Esc clears the box and closes the list.
☐ Pass ☐ Fail

**J7. Search (Faculty Member)**
1. Sign in as a Faculty Member. The search box says "Search my classes...". Search for one of your subject codes, then for a subject only another teacher teaches.

*Expected:* Your own class is listed under "My classes", and choosing it opens **My Schedule**. Classes of other teachers are never listed.
☐ Pass ☐ Fail

**J8. Notifications are personal** *(needs two Faculty Member accounts, linked to two different teachers, A and B)*
1. Sign in as a Super Admin and, on a sample from Testing tools or the school's data, press **Generate Schedule** (or **Full Regenerate**). In Settings → Testing tools, press any test-conflict button.
2. Change a platform code of one of teacher A's classes (**Subjects → Edit**, as in F10).
3. Sign in as teacher B and open the bell.
4. Sign in as the Super Admin and open the bell. Note the red unread count.
5. Sign in as teacher A, open the bell and press **Mark all read**. Then sign in as the Super Admin again.
6. As the Super Admin, load a sample (Settings → Testing tools) or upload a workbook. Then sign in as teacher B and open the bell.

*Expected:* (3) Teacher B's bell lists the schedule news ("New schedule generated …") but not the code change of teacher A's class and not the test conflict. (4) The Super Admin sees every notification, including "Platform codes changed for …" (teacher A) and the test conflict. (5) Teacher A's bell lists the schedule news and the code change of their class, and nothing about other teachers or the test conflict. After Mark all read, teacher A's count is zero, but the Super Admin's unread count is the same as in step 4: each person has their own read marks. (6) Teacher B's bell shows none of the earlier notifications (they were about the old data); the Super Admin still sees them all.
☐ Pass ☐ Fail

**J9. The Overview's notifications, three and See more…** *(Super Admin)*
1. Make more than ten notifications: for example press a few buttons under **Settings → Testing tools → Create test conflicts**, and generate a schedule. Open **Overview** and press **Notifications** (under **Also here**; its row says how many are new).
2. Press **See more…**, then **2**, then **Next**, then **Previous**.
3. Make the window as narrow as a phone.

*Expected:* (1) The three newest notifications, and **See more…** below them. With three or fewer there is no See more…. (2) A window lists the ten newest with "1–10 of N" below them, **Previous** (greyed), the page numbers (the current one dark) and **Next**; Next and Previous move one page; on the last page **Next** is greyed. With many pages the numbers show the first and the last page and those beside the current one, with "…" between. (3) The page buttons wrap, and the page does not scroll sideways.
☐ Pass ☐ Fail

**J10. Live notifications** *(two browsers, or a normal and a private window: the Super Admin in one, a Faculty Member in the other)*
1. Leave the Faculty Member on the **Overview**. As the Super Admin, press **Generate Schedule** (or **Full Regenerate**).
2. Watch the teacher's window for 5 seconds without reloading.
3. As the teacher open **View My Full Schedule** and have the Super Admin generate again. Close the window after 10 seconds.
4. Leave a signed-in page open without touching it for 15 minutes.

*Expected:* (1)–(2) Within about 5 seconds the teacher's bell count goes up, a message "New notification: New schedule generated …" appears at the bottom, and the Overview shows the new schedule. (3) Nothing changes while the window is open; within 5 seconds after it closes, the new notification appears. (4) The page still signs out after 15 minutes ("15 minutes without activity"): the checks do not count as activity.
☐ Pass ☐ Fail

**J11. Back and Forward**
1. Open **Overview**, then **Class Schedules**, press its **Faculty** tab, then open **Reports**. Press the browser's **Back** button twice, then **Forward**.

*Expected:* Back opens Class Schedules, then Overview (the tab was not a step); Forward opens Class Schedules again. SchedWiseAI stays open the whole time.
☐ Pass ☐ Fail

---

## K. Saving, backup and reset

**K1. Data is kept after a reload**
1. Generate a schedule, then reload the page (F5).

*Expected:* You are still signed in, and the same schedule, faculty, subjects and history are shown. They come from the server: sign in from another browser on this computer and you see the same data (signing in there as the same account signs this browser out, see A33).
☐ Pass ☐ Fail

**K2. Download a password-protected backup**
1. Open **Settings → Backup and restore** (Super Admin). Press **Download backup**.
2. Type a password of 7 characters (twice), then two passwords that differ, pressing **Download protected backup** each time.
3. Type a password of at least 8 characters twice and press **Download protected backup**. Write the password down.
4. Open the downloaded file in Notepad and search it for a teacher's name.

*Expected:* (1) Nothing downloads yet; a pop-up asks for a backup password and says it cannot be recovered if forgotten. (2) Red messages ("…at least 8 characters", "…do not match"), and nothing downloads. (3) A file named `schedwiseai-backup-<date>.json` downloads, and a green message says it is protected with your password. (4) No name, subject or other data can be read: the file says `"kind": "password-protected backup"` and holds long strings of letters and digits.
☐ Pass ☐ Fail

**K3. Restore a password-protected backup**
1. Note one teacher's name. Press **Standard sample** under Testing tools to load different data.
2. Press **Restore from backup file…** and choose the file from K2. Type a wrong password and press **Open backup**.
3. Type the right password, press **Open backup**, and confirm.
4. If you have a backup downloaded before classes had their real lengths, restore it too.

*Expected:* (4) The confirmation and the message say "The timetable in this backup has the old 1.5-hour classes, so it is not restored. Generate the schedule again afterwards." The teachers, subjects and rooms are restored. (2) "Wrong password, or the file has been changed. Nothing was changed." and the teachers are still the sample's. (3) The confirmation shows the file name, date and counts. After you confirm, the original teachers, schedule and history are back, and a green message says "Restored …". You remain signed in with your role.
☐ Pass ☐ Fail

**K4. A wrong file is refused**
1. Press **Restore from backup file…** and choose a file that is not a backup (for example a photo or a `.csv`).

*Expected:* A red message such as "That file is not valid JSON…" or "…not a SchedWiseAI backup." Nothing changes. Also test cancelling the confirmation: "Restore cancelled. Nothing was changed."
☐ Pass ☐ Fail

**K5. Sample data**
1. Open **Settings → Testing tools** and load the **Expanded multi-program sample**. Then generate a schedule.

*Expected:* About 22 faculty (some part-time), 48 subjects across BSIT, BSCS and BSIS, and 10 labs. The schedule is generated and is conflict-free.
☐ Pass ☐ Fail

**K6. Reset Data**
1. As Super Admin, press **Reset Data** in the sidebar and confirm.
2. Upload a school's data (N3 and N4), then press **Reset Data** again and read the confirmation before confirming.

*Expected:* New sample data of the same kind replaces everything: no schedule and no history. Cancelling the confirmation changes nothing. With the school's data loaded, the confirmation names the uploaded file and suggests downloading a backup first; after confirming, the standard sample is loaded, the Overview shows "You are looking at sample data." again, and the **Excel importer** card on Class Schedules says "Currently loaded: sample data (standard sample)".
☐ Pass ☐ Fail

**K7. A changed backup is refused**
1. Make a copy of a backup file from K2 and open the copy in Notepad. In the long text after `"ciphertext":`, change one letter (for example an `A` to a `B`). Save.
2. Restore that changed copy with the right password.

*Expected:* "Wrong password, or the file has been changed. Nothing was changed." The app keeps working, and the original file from K2 still restores. (The integrity check catches any change to a locked file, so nobody can alter a backup and slip it back in.)
☐ Pass ☐ Fail

**K8. Damaged data is refused by the server** *(developer test: needs the browser's developer tools)*
1. As Super Admin, press **F12**, open the **Console** tab, paste this line and press Enter:
   `fetch("/api/data").then(r => r.json()).then(d => { d.data.notifications.unshift({ id: 1, message: {} }); return fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: JSON.stringify({ data: d.data, baseVersion: d.version }) }); }).then(r => r.json()).then(console.log)`
2. Reload the page.

*Expected:* (1) `{error: "Entry 1 of the notification list in the data is damaged."}`: the server checks everything it is sent (like a restored backup) and saves nothing. (2) The app works as before. If a page ever does fail to draw, a screen says "SchedWiseAI could not show this page" with **Try again** and **Sign out**, instead of a blank page.
☐ Pass ☐ Fail

---

**K9. A timetable from before classes had their real lengths** *(a database with a generated schedule saved by the version before)*
1. Close the server's window, update the app and start the server again. Sign in as Super Admin and open **Class Schedules**.

*Expected:* (1) The server's window says "The saved timetable had the old 1.5-hour classes, so it was removed. A copy of the database from before is at …\data\schedwiseai.db.before-class-lengths". Class Schedules has no timetable, a notification says to generate it again, and approvals start over. Teachers, subjects, rooms and accounts are unchanged. A browser tab left open from before the update is refused when it saves: "SchedWiseAI was updated. Reload this page, then do it again."
☐ Pass ☐ Fail

---

---

**K10. A backup cannot restore an over-limit schedule** *(developer test: needs the browser's developer tools and a generated schedule)*
1. As Super Admin, open the Console and run the following. It asks the server for the current schedule, changes one Full-time teacher who teaches more than 12 hours to Part-time, and submits that data as a restore. It does not print the teacher's name.
   `fetch("/api/data").then(r=>r.json()).then(d=>{const E=window.SchedEngine,h=E.hoursByTeacher(d.data.faculty,d.data.sections,d.data.result.genes),f=d.data.faculty.find(x=>x.employmentStatus==="Full-time"&&h[x.id]>12);if(!f)throw Error("Need a Full-time teacher above 12 hours");const copy=structuredClone(d.data);copy.faculty.find(x=>x.id===f.id).employmentStatus="Part-time";return fetch("/api/data",{method:"PUT",headers:{"X-SchedWiseAI":"1","Content-Type":"application/json"},body:JSON.stringify({data:copy,baseVersion:d.version,lock:{kind:"restore"}})});}).then(r=>r.json()).then(x=>console.log(x.error,x.overMaximum))`
2. Reload the page.

*Expected:* The server answers with an over-maximum error and `true`; the current status and schedule remain unchanged. A protected backup restore is one transaction, so it cannot replace the current data with a schedule above the employment-based limit.
â˜ Pass â˜ Fail

## L. Devices, browsers and performance

These must be checked by hand in real browsers.

**L1. Phone layout**
1. Make the browser window about 375 px wide, or press **F12** and turn on the device toolbar with a phone size. (The server answers only this computer, so a real phone cannot open it.)

*Expected:* The sidebar collapses behind a menu button. Tables scroll sideways inside their cards instead of stretching the page. Dialogs fit the screen and can be scrolled. There is no sideways scroll of the whole page.
☐ Pass ☐ Fail

**L2. Several browsers**
1. Repeat tests B1, C4 and K3 in at least two different browsers on this computer.

*Expected:* The same results in each.
☐ Pass ☐ Fail

**L3. Generation time**
1. Time **Generate Schedule** on the Standard sample and on the Expanded sample.

*Expected:* Each finishes in **under 5 seconds** (on a development laptop they took about 0.1 s and 0.5 s). The page does not freeze afterwards.
☐ Pass ☐ Fail

**L4. Keyboard use**
1. Without the mouse, use Tab and Enter to sign in, open a page, open a dialog and close it with Esc or its close button.

*Expected:* Controls can be reached and used. The focused control is visible. When a dialog opens, the cursor is already in its first box; **Esc** closes it and the focus goes back to the button that opened it.
☐ Pass ☐ Fail

**L5. Works without internet**
1. With the server running (`start-server.cmd`), switch the internet off (airplane mode or unplug the cable) and reload the page. Sign in and generate a schedule. As Super Admin, open **Class Schedules**, press **Download blank template** in the **Excel importer** card, then drop a filled workbook (N3) on the card.

*Expected:* The app loads fully styled in the Inter font and everything works as normal, including the template download and the upload check. Nothing needs the internet: the server and the libraries are on this computer.
☐ Pass ☐ Fail

**L6. Start-up speed**
1. Press **Ctrl+F5** on the app and count how long until the sign-in screen or Overview appears. Then press **F12** and look at the **Console** tab.

*Expected:* The first screen appears in **under 2 seconds** on a typical laptop (about 0.3 s on a development laptop). The console does **not** say "app.js is older than app.jsx". If it does, run M2.
☐ Pass ☐ Fail

---

## M. Automated tests

The engine, the workbook checker, the data checks, the account rules, the backup encryption and the server have their own tests that you can run in seconds.

**M1. Run the tests**
1. From the project folder run `node tests/engine.test.js`, `node tests/importer.test.js`, `node tests/datacheck.test.js`, `node tests/accounts.test.js`, `node tests/cipher.test.js` and `node tests/server.test.js`.
2. With the server running, also open `http://localhost:8080/tests/run.html`. It runs the five browser test files.

*Expected:* Lists of `ok` lines. The engine tests end with `96 passed, 0 failed`, the importer tests with `55 passed, 0 failed`, the data checks with `15 passed, 0 failed`, the accounts tests with `75 passed, 0 failed`, the encryption tests with `10 passed, 0 failed`, and the server tests with `161 passed, 0 failed` (they use temporary databases, never `data\schedwiseai.db`). The page in step 2 shows the same numbers for its five, but the engine one less (`95`): one engine test reads the files on disk, so it runs only in Node. A line starting `FAIL` shows which check broke.
☐ Pass ☐ Fail

**M2. The ready-compiled app is up to date**
1. With the server running, open `http://localhost:8080/tools/build.html`. Do this before the defense and after any change to `app.jsx`.

*Expected:* "✓ app.js is up to date with app.jsx." If it says *out of date*, press **Build app.js**, save the downloaded `app.js` into the project folder (replacing the old one) and open the page again: it should now say up to date.
☐ Pass ☐ Fail

---

## N. Setting up with a school's data

*Start from a fresh Standard sample, signed in as Super Admin, and generate a schedule (B1) so there is something to replace. The **Excel importer** card is on the right of **Class Schedules** (under the timetable on a narrow screen). The Dean, the Program Chair and the Faculty Member do not have it.* The tests use one small example school, built in N3.

**N1. Download the blank template**
1. Open **Class Schedules**. In the **Excel importer** card, press **Download blank template**. Open the file in Excel.
2. Drag the downloaded file onto the page beside the card and let it go. Open **Settings**.

*Expected:* (1) The card shows its title, "Currently loaded: sample data (standard sample)", an area "Drop the filled workbook (.xlsx) here — or click to choose it", and **Download blank template** and **Download current data**. A file `SchedWiseAI-template.xlsx` downloads and a green message says "Downloaded the blank template." It has five sheets: **Instructions**, **Faculty**, **Subjects**, **Rooms** and **Deans and Program Chairs** (optional: the Deans and Program Chairs, with a Position column, Dean or Program Chair; section O). Row 1 of each data sheet holds the column names (required ones end in `*`), and the rows under it start with `EXAMPLE`. The Instructions sheet explains every column, lists the nine periods (P1 7:00-8:30 AM to P9 7:00-8:30 PM), and says to upload the file on the Class Schedules page. The Faculty sheet's last column is **Teaching time** (Morning, Afternoon or Noon, Evening, several, Daytime, or empty for any time), and its line in the Instructions says the schedule never puts a teacher outside it. (2) The browser neither opens nor downloads the file, and nothing changes. Settings has no upload card, only a line in *Testing tools* that links to it.
☐ Pass ☐ Fail

**N2. A workbook with mistakes is refused**
1. In the template's **Faculty** sheet, copy the first `EXAMPLE` row to the row under the examples, remove the word `EXAMPLE` from its name, and change **Employment status** to `Volunteer`. In the **Subjects** sheet, copy the second `EXAMPLE` row the same way, remove `EXAMPLE` from its code, and empty its **Section** cell. Save it as an Excel workbook (`.xlsx`).
2. Drop the file on the card (or click the card and choose it).
3. Then drop a photo on the card, first as it is (`photo.jpg`), then renamed to `photo.xlsx`.

*Expected:* For the workbook, a window **Check the result: …** opens; the result starts with ✗ and says "fix the errors in the file, save it, and choose it again". The **Errors** list is grouped by sheet and shows "Row N, Employment status: Use Full-time or Part-time." and "Row N, Section: This cell is required.", where N is the row number Excel shows. **Replace my data with this file** cannot be pressed. For the photo, a red message in the card says "This is not an Excel workbook (.xlsx). Save it as .xlsx in Excel, then drop or choose it again."; renamed, the message ends "This file could not be read as an Excel workbook (.xlsx)." Nothing changes in any case: the Faculty page still shows the sample teachers.
☐ Pass ☐ Fail

**N3. Warnings explain but do not block**
1. Make a new copy of the template and fill it with this school (delete the `EXAMPLE` rows or leave them; they are skipped):
   - **Faculty:** `Ana Cruz` · Subject areas `Accounting` · Employment status `Contractual` · Academic rank `Dean`; and `Ben Lim` · `Programming` (leave status and rank empty).
   - **Subjects:** `ACC101` · Program `BSA` · `Financial Accounting` · Section `BSA-1A` · Lecture units `3` · Lab units `0` · Subject area `Accounting` · Students `40` · Year level `1` · Semester `1st`; `IT101` · `BSIT` · `Introduction to Computing` · `BSIT-1A` · `2` · `1` · `Programming` · `35` · `1` · `1st`; `NUR101` · `BSN` · `Nursing Care 1` · `BSN-1A` · `3` · `0` · `Nursing` · `30` · `1` · `1st`.
   - **Rooms:** `Lab 101` · Capacity `40`.
2. Save it as `Our-School.xlsx` and choose it in the card.

*Expected:* The window **Check the result: Our-School.xlsx** says "✓ 2 teachers · 3 subjects · 1 room". There are no errors. **Warnings (1)** says "Row 4, Subject area: No teacher has the subject area 'Nursing', so NUR101 (BSN-1A) will show as Cannot be scheduled." (the row number may differ if you kept the examples). **Notes** (closed until you open them) list the defaults used, for example "1 teacher has no employment status: Full-time used.", and "1 teacher was Contractual: Part-time used." **Replace my data with this file** can be pressed.
☐ Pass ☐ Fail

**N4. Replace asks first, and offers a backup**
1. With the result of N3 shown, press **Replace my data with this file**. Read the dialog, then press **Cancel**.
2. Press **Replace my data with this file** again, then **Download a backup first**.
3. Press **Replace my data**. Then reload the page (F5).

*Expected:* The dialog "Replace your data?" says the faculty, subjects and rooms will be replaced by the 2 teachers, 3 subjects and 1 room in Our-School.xlsx, and that the schedule and its saved versions will be cleared. Cancel changes nothing. *Download a backup first* asks for a backup password inside the dialog (as in K2); after it, a locked backup downloads, a green message shows, and the dialog stays open. After **Replace my data**, the windows close, a message says "Your school's data is in: 2 teachers, 3 subjects, 1 room. Press Generate Schedule to build their timetable.", and Class Schedules shows no schedule and a **Generate Schedule** button, with the card on its right. Faculty lists only Ana Cruz and Ben Lim; the Schedule history window is empty; the bell has "Uploaded school data from Our-School.xlsx: 2 teachers, 3 subjects, 1 room."; the card says "Currently loaded: your school's data, uploaded <date and time> from Our-School.xlsx". After the reload all of this is still there. (Restoring the backup from step 2 brings the sample back; see K3.)
☐ Pass ☐ Fail

**N5. Generate from the uploaded data**
1. On Class Schedules press **Generate Schedule**. Then open **Conflict Detection**.
2. Edit **Ana Cruz** on the Faculty page, tick **Nursing** as well as Accounting, and save. On Class Schedules press **Full Regenerate**.

*Expected:* (1) ACC101 is placed as an online class with Ana Cruz, and IT101 in Lab 101 with Ben Lim. Under *Subjects that cannot be scheduled*, NUR101 is listed with what to change ("No teacher has the Nursing specialization. Add one in Faculty, …"), so the schedule is not conflict-free. (2) All three subjects are placed (NUR101 with Ana Cruz) and the schedule is conflict-free.
☐ Pass ☐ Fail

**N6. Edit the data in Excel and upload it again**
1. In the **Excel importer** card on Class Schedules press **Download current data**, and open the file.
2. Change Ana Cruz's **Employment status** from `Part-time` to `Full-time`. If a teacher has preferred time slots, confirm the **Preferred time slots** column contains them. Save, choose the file in the card, and replace (N4).

*Expected:* The file is named `SchedWiseAI-data-<date>.xlsx` and has the same sheets with the current teachers, subjects and room (and the Deans and Program Chairs, with their employee numbers and positions), in the template's layout. The check shows "✓ 2 teachers · 3 subjects · 1 room" with no errors and no warnings. After replacing, Ana Cruz is Full-time with a maximum of 24 hours (12 before) and still teaches Accounting and Nursing; the other teacher, the subjects and the room are unchanged (the schedule is cleared, as in N4).
☐ Pass ☐ Fail

**N7. The forms use the school's subject areas**
1. Open **Faculty → Add Faculty**. Look at the subject areas. Type `accounting` in the box under them and press **Add**. Close the form with Esc.
2. Edit **Ana Cruz** and look at Employment Status and Academic Rank. Press **Save** without changing anything. Edit **Ben Lim** and look at Academic Rank.
3. Open **Subjects → Add Subject**. Look at **Program** and **Subject area**. Choose **New subject area…** and type `Midwifery`; choose **New subject…** and type the code `MID101` and a name (existing workbook names are suggested, and a new name remains allowed); choose **New section…** and type `BSM-1A`; save. Open **Faculty → Add Faculty** again.
4. Open **Departments**.

*Expected:* (1) The list shows the school's areas, Accounting, Nursing and Programming, and none is ticked; typing `accounting` ticks the existing Accounting instead of adding a second one. (2) Ana Cruz shows Part-time (the file said Contractual) and Dean, and still has Dean after saving; Employment Status offers Full-time and Part-time only; Ben Lim's rank shows "— (none)". (3) Program lists BSA, BSIT and BSN first and starts on BSA; Subject area lists the school's areas and **New subject area…**; the Subject Name field suggests existing workbook names but permits a new one; MID101 is saved with Midwifery, and Add Faculty now lists Midwifery too. (4) Departments lists exactly the school's areas, including Midwifery.
☐ Pass ☐ Fail

**N8. The sample-data reminder**
1. With the school's data loaded, open **Overview**.
2. Open **Settings → Testing tools → Standard sample** and confirm. Open **Overview** again and press **Set up with your school's data →**.
3. Sign in as `chair1` and `teacher1` in turn and look at their overviews.

*Expected:* With the school's data there is no reminder. With the sample loaded, the Super Admin overview shows "You are looking at sample data." and the link opens Class Schedules with the **Excel importer** card in view and its drop area outlined in yellow (it has the keyboard focus); the card says "Currently loaded: sample data (standard sample)". The Dean, the Program Chair and the Faculty Member never see it.
☐ Pass ☐ Fail

**N9. Workbooks saved by Google Sheets and LibreOffice**
1. Open `Our-School.xlsx` from N3 in **Google Sheets** (upload it to Google Drive and open it) and use **File → Download → Microsoft Excel (.xlsx)**. Choose the downloaded copy in the card.
2. Open `Our-School.xlsx` in **LibreOffice Calc** and use **File → Save As**, type *Excel 2007-365 (.xlsx)*. Choose that copy in the card.
3. Do not replace; just compare each result with N3.

*Expected:* Both copies give the same result as in N3: "✓ 2 teachers · 3 subjects · 1 room", the same warning and the same notes. If you do not have one of the programs, test the other and write which one you skipped under Notes.
☐ Pass ☐ Fail

**N10. Generate waits for the school's data** *(use a browser, or a private window, that has never opened the app)*
1. Create the first Super Admin (A1). Look at the **Overview**, then open **Class Schedules** and **Conflict Detection**.
2. On Class Schedules press the yellow **Upload school data** button.
3. Make a Dean or Program Chair account (A2), sign in with it, and look at its Overview, Class Schedules and Conflict Detection.
4. Sign in as the Super Admin, load **Settings → Testing tools → Standard sample**, and open the Overview and Class Schedules. Reload the page.

*Expected:* (1) There is no Generate Schedule button anywhere. The Overview shows **Upload school data** instead, and its banner says "You are looking at sample data. Upload your school's workbook to generate a schedule." Class Schedules and Conflict Detection say "Upload your school's workbook first. The AI builds the schedule from your teachers, subjects and rooms.", with an **Upload school data** button and "Just trying it out? Load a sample in Settings → Testing tools." (2) The **Excel importer** card comes into view, its drop area outlined in yellow (it has the keyboard focus). (3) The Dean or Program Chair (department Information Technology) has no Generate Schedule button: the Overview's *Schedule* box says "There is no schedule yet. A Super Admin generates it for the whole school.", and Class Schedules and Conflict Detection say so too. (4) **Generate Schedule** is back on the Overview and Class Schedules, still there after the reload, and it builds a schedule. (After an upload, N4 and N5 show the same.)
☐ Pass ☐ Fail

**N11. The ID number column**
1. Download the blank template and read the line about **ID number** on the Instructions sheet.
2. In a filled workbook, type `08-2003` in the ID number column of one teacher, so that Excel makes a date of it (it shows Aug-03), and upload it.
3. Format the column as **Text**, type `00123` for one teacher and the same number for two others (one in capitals, one not, if it has letters), and upload it.
4. Correct it and upload. Then **Download current data**.
5. Upload a workbook from before this column existed.

*Expected:* (1) It says the number may be empty, must be different for every teacher, and becomes the username. (2) An error names the row and what Excel shows ("Excel changed this ID number into a date …"). (3) An error names both rows; 00123 keeps its zeros. (4) The numbers are in the Faculty list and in the downloaded workbook. (5) It uploads as before; the teachers have no ID number.
☐ Pass ☐ Fail

**N12. A school-sized upload with accounts** *(about 130 teachers)*
1. Upload it with **Make a sign-in account** ticked.

*Expected:* The list opens within a few seconds, with one account per teacher and different usernames; the schedule can then be generated as before.
☐ Pass ☐ Fail

**N13. The platform codes' columns**
1. Download the blank template. Read the line about **OrangeApps code and ClassIn code** on the Instructions sheet and look at the last two columns of **Subjects**.
2. In a filled workbook type `00123` in **OrangeApps code** for one subject and upload it. Edit that subject.
3. **Download current data** and open it.
4. Upload a workbook from before these columns existed, and read "Replace your data?".

*Expected:* (1) It says that they may be empty and how they can be entered later. (2) It uploads, with the zeros; the subject's form shows `00123`. (3) The two columns are there, with the codes. (4) It uploads as before, and the question says how many classes have platform codes now that are not in this file (it says nothing about the made-up codes of a sample).
☐ Pass ☐ Fail

**N14. A new workbook deletes the old accounts**
1. Load the Standard sample. Open **Accounts** and press **Make their accounts** (every teacher gets one); keep the list. Make sure `chair1` exists.
2. Choose `Our-School.xlsx` (N3) in the card and press **Replace my data with this file** in the window. Read the question. Untick the box that deletes accounts, and press **Cancel**.
3. Do it again with the box ticked, and press **Replace my data**. Look at **Accounts** and the security log. Sign in with one of the deleted accounts.
4. Upload `Our-School.xlsx` once more.

*Expected:* (2) A ticked box "Delete the accounts of the 9 teachers who are not in this file", naming them; no Super Admin, Dean or Program Chair account is in it (the file has no Deans and Program Chairs sheet, so `chair1` and `dean1` stay). (3) Those nine accounts are gone, with one line in the security log naming them; the sign-in is refused. Ana Cruz and Ben Lim have their new accounts. (4) "2 already have an account and keep it"; there is no box to delete accounts.
☐ Pass ☐ Fail

**N15. Lecture units and Lab units, and a workbook from before them**
1. Upload `Our-School.xlsx` (N3). Open **Subjects** and look at IT101 and ACC101. Edit IT101, then press **Cancel**.
2. Choose a workbook made before 2026-12-13 (its Subjects sheet has the columns Units and Class type) in the card. Open **Notes** in the window.

*Expected:* (1) IT101 reads "3 (5 hours)" and Laboratory; ACC101 "3 (3 hours)" and Online. The form shows Lecture units `2`, Lab units `1` and "5 hours a week in the teacher's load · Laboratory: needs a lab room". (2) The file is accepted. A note says "The columns 'Units' and 'Class type' are from an older template: a Laboratory class's units are read as lab units (3 hours each), an Online class's as lecture units (1 hour each)." So a 3-unit Laboratory class from that file still counts 9 hours.
☐ Pass ☐ Fail

---

## O. Departments and their Deans and Program Chairs

*Use a computer or a database you can fill freely: start from a fresh Standard sample, signed in as Super Admin. The tests use one small school with two departments and one program that is in none, built in O2.*

**O1. The departments and their programs**
1. Open **Accounts** and press **More → Departments…**. Read the list.
2. Type `BSN` beside **Pharmacy** and press **Save departments**. Empty **Pharmacy** again, empty the name of **Physical Therapy**, and press it again.
3. Press **Cancel**.

*Expected:* (1) Ten departments: Information Technology (BSIT, BSCS, BSIS), Nursing (BSN), Medical Technology, Business Administration (BSBA), Tourism Management, Hospitality Management (BSHM), Nutrition and Dietetics, Pharmacy, Physical Therapy and Radiologic Technology; those without a code say "no program yet". The department of `chair1` and `dean1` shows "1 Dean and 1 Program Chair" instead of **Remove**. (2) "The program BSN is in two departments (Nursing and Pharmacy)." Then "Every department needs a name." Nothing is saved.
☐ Pass ☐ Fail

**O2. A workbook that names its Deans and Program Chairs**
1. Download the blank template (N1) and fill it with this school, as in N3:
   - **Faculty:** `Ben Lim` · Subject areas `Programming`; `Nina Reyes` · `Nursing`; `Gina Santos` · `General Education`; `Ana Cruz` · `Accounting` (leave Employment status empty: Full-time).
   - **Subjects** (year level 1, semester 1st; `Laboratory`: Lecture units `2` and Lab units `1`; `Online`: Lecture units `3` and Lab units `0`): `IT101` · Program `BSIT` · Section `BSIT-1A` · `Programming` · `Laboratory` · 35 students; `IT102` · `BSIT` · `BSIT-1A` · `Programming` · `Online` · 35; `GE101` · `BSIT` · `BSIT-1A` · `General Education` · `Online` · 35; `NUR101` · `BSN` · `BSN-1A` · `Nursing` · `Laboratory` · 30; `NUR102` · `BSN` · `BSN-1A` · `Nursing` · `Online` · 30; `GE101` · `BSN` · `BSN-1A` · `General Education` · `Online` · 30; `ACC101` · `BSA` · `BSA-1A` · `Accounting` · `Online` · 40.
   - **Rooms:** `Lab 101` · Capacity `40`.
   - **Deans and Program Chairs:** `2001-15` · `Ines Tan` · `Information Technology` · Position `Dean`; `2003-08` · `Nora Diaz` · `Nursing` · Position empty (a Program Chair).
2. Save it as `Two-Departments.xlsx`, choose it in the **Excel importer** card on Class Schedules and press **Replace my data with this file**. Read the window, press **Replace my data**, and save the list that opens.
3. Open **Accounts** and look at the Dean and the Program Chair. Press **Departments…**.
4. Sign out. Sign in as `2003-08` with the temporary password of the list, and choose your own password.

*Expected:* (2) "✓ 4 teachers · 7 subjects · 1 room · 1 Dean and 1 Program Chair". The window has two ticked boxes: "Make a sign-in account for the 1 Dean and 1 Program Chair who have none" and "Make a sign-in account for the 4 teachers who have none". The list says "6 accounts were made", with the position (Dean, Program Chair) and the department beside each of the two. (3) The username of each is the employee number, the Role column says Dean for Ines Tan and Program Chair for Nora Diaz, and the column *Teacher / Department* shows Information Technology and Nursing. Below the list of departments an orange line says that BSA (1 class) is in no department, so only the Super Admin sees its classes. (4) The sidebar says "Program Chair" and "Nursing".
☐ Pass ☐ Fail

**O3. A workbook with bad rows, and one without Deans and Program Chairs**
1. In a copy of `Two-Departments.xlsx`, add these rows to **Deans and Program Chairs** and choose the file: an empty Employee No. with `No Number` · `Nursing`; `2003-08` · `Twice` · `Nursing`; `X-1` · `Wrong` · `Nursng`; `X-2` with an empty name · `Nursing`; `X-3` · `Head Nurse` · `Nursing` · Position `Registrar`; and `08-2003` · `By Date` · `Nursing`, typed so that Excel makes a date of it: the template keeps the Employee No. column as Text, so first set that one cell to **General** (**Home → Number Format → General**), then type `08-2003` (Excel shows Aug-03).
2. Delete the **Deans and Program Chairs** sheet, save and choose the file. Read "Replace your data?" and press **Cancel**.

*Expected:* (1) ✗, and under **Errors → Deans and Program Chairs** (a file whose sheet is still called Deans and Program Heads or Chairs says that name) exactly one line for each bad row, with the row number Excel shows: the Employee No. is missing; it is also in another row; the Department “Nursng” is not in the list of departments; the Name is missing; the Position “Registrar” is not Dean or Program Chair; Excel changed this Employee No. into a date. The file cannot replace the data. (2) "✓ 4 teachers · 7 subjects · 1 room", and the window says nothing about Deans and Program Chairs: an older workbook works as before.
☐ Pass ☐ Fail

**O4. Deans and Program Chairs from Excel…**
1. Open **Accounts** and press **More → Deans and Program Chairs from Excel…**, then **Download template (.xlsx)**. Fill one row, `2009-01` · `Paz Uy` · `Pharmacy` · Position `Dean`, and copy the row of Nora Diaz (`2003-08`) with the department `Pharmacy` and the position `Dean`. Choose the file and read the window.
2. Press **Make 1 account** and save the list. Press **Deans and Program Chairs from Excel…** again and choose the same file.
3. Choose `Two-Departments.xlsx` there. Look at the security log.

*Expected:* (1) "1 new account (1 Dean) · 1 already has one", Paz Uy with `2009-01`, Dean and Pharmacy, and two orange lines: the list names another department, and another position, than the account of Nora Diaz (now Program Chair), which is kept as it is. (2) One account was made. The second time: "Everyone in the list already has an account." and nothing to make. (3) The workbook's Deans and Program Chairs sheet is read the same way. The log says who made which accounts, and has no password.
☐ Pass ☐ Fail

**O5. One Dean's or Program Chair's account by hand**
1. **Accounts → Add account**, Role *Program Chair*, Last name `Uson`, First name `Rita`: press **Create account** with the employee number `12`; with `2003-08`; with `2010-02` but no department; then with the department **Physical Therapy** and a suggested password.
2. With that Dean or Program Chair signed in elsewhere (a private window), click their name, press **Edit**, choose another department and save. Do something in the private window.
3. Press **Departments…** and look at that department.

*Expected:* (1) Each is refused in plain words (3 to 32 letters or numbers; already the username of Nora Diaz; choose the one department), then the account is made: its username is the employee number. (2) The form says "After this change they must sign in again."; in the private window they have to sign in again, and then see the new department's data. (3) It shows "1 Program Chair" and cannot be removed.
☐ Pass ☐ Fail

**O6. A Dean or Program Chair sees only their own department** *(as Super Admin press **Generate Schedule** first)*
1. Sign in as `2003-08` (Nursing) and go through every page. Search for `IT101`, `Ben Lim` and `Gina`. Open the bell.
2. Press **More → Download CSV** on Faculty and Subjects, **Print or download… → Download as a spreadsheet** on Class Schedules, the **CSV** of each report, and **Class codes… → Download list (.xlsx)**, and look into the files.
3. Sign in as `2001-15` (Information Technology) and do the same.
4. Sign in as `2009-01` (Pharmacy, which has no program), then as Super Admin.

*Expected:* (1) The sidebar has Overview, Faculty, Subjects, Class Schedules, Rooms, Departments, Conflict Detection and Reports, and no Accounts (Departments is titled "Subject areas of Nursing" and lists only Nursing's areas); Class Schedules has no **Schedule history** (its **More** menu holds only **Class codes…**). The Overview's heading says "Nursing ·" and the date, and *Problems to fix* (under **Also here**, press it to open) ends with "Nursing has 3 classes (BSN) and 1 teacher, plus 1 shared with other departments." Everywhere there are only the 3 classes of BSN-1A and the teachers Nina Reyes and Gina Santos, who is marked **Shared**; nowhere Ben Lim, Ana Cruz, IT101, IT102, ACC101, BSIT-1A or BSA-1A, on no page, in no count and in no search result ("No matches"). The bell has the news about the schedule. (2) The files hold only the same. (3) The same for Information Technology: IT101, IT102 and GE101 of BSIT-1A, Ben Lim and Gina Santos. (4) The Overview says that Pharmacy has no program yet. The Super Admin sees all 7 subjects and 4 teachers, and every page as before.
☐ Pass ☐ Fail

**O7. A Dean or Program Chair changes only what is theirs**
1. As `2003-08`, look for **Generate Schedule**, **Full Regenerate**, **Reopen**, **Unlock…**, **Upload rooms (CSV)** (Rooms, under **More**) or **Upload from a CSV file…** (Faculty and Subjects, under **More**), **Add room** and **Reset Data**. Open **Rooms**.
2. On **Faculty**, look at the buttons of Nina Reyes and of Gina Santos. Press **Edit** on Nina Reyes and look at the subject areas.
3. On **Subjects** press **Add Subject** and look at **Program**; close it. Edit **NUR102**, change its name and save.
4. On **Class Schedules** click the class of Gina Santos (GE101), press **Change time, room or teacher…** and open **Time Slot**; then do the same for NUR101.
5. Move GE101 to a free time and save. As Super Admin, look at Class Schedules.

*Expected:* (1) None of them is there; on Class Schedules **Approve** and **Not yet** are beside Nursing only, and the other departments show their answer without a name or reason. Rooms lists Lab 101 to read, and says that only a Super Admin changes the rooms. (2) Nina Reyes has Edit and Delete; Gina Santos has neither, only the profile (without ID number), her schedule and **Give classes**. General Education is not offered for Nina Reyes, and the form says that only a Super Admin can give a teacher an area that other departments need too. (3) Only BSN. The name is saved. (4) The time when Gina Santos teaches BSIT-1A cannot be chosen: "teaches for another department"; for NUR101 neither can the time when IT101 is in Lab 101: "laboratory used by another department". Neither says which class it is. (5) Saved: **Pending Review**, and exactly that class has moved; the classes of BSIT-1A and BSA-1A are where they were.
☐ Pass ☐ Fail

**O8. A Dean's or Program Chair's update moves only their own classes**
1. As `2003-08`, **Faculty → Edit** Nina Reyes, press the time of NUR101 in the day-and-period grid (it turns *Can't teach*) and save. On **Class Schedules** press **Update affected classes**.
2. As Super Admin, look at Class Schedules, its **Schedule history** window, the bell and the security log. Compare the classes with O7.
3. As `2003-08`, add an online subject `NUR103` for BSN-1A with the subject area Nursing and a **Fixed Day & Period** when BSN-1A already has a class, and press **Update affected classes**. Delete NUR103 afterwards.

*Expected:* (1) After the update the *What changed* card's **See what changed** lists NUR101, and the schedule is conflict-free. (2) Only NUR101 has another time. One more version; the bell says "Schedule updated (Nursing): 1 class(es) moved, …"; the log says that `2003-08` updated the schedule, with the class. (3) A window says that the class cannot be placed without moving another one, why, and that a Super Admin can; nothing has changed.
☐ Pass ☐ Fail

**O9. Notices go to whom they concern**
1. As Super Admin, change a platform code of NUR101 (Nina Reyes's class) and of GE101 (Gina Santos's) in **Subjects → Edit**, as in F10.
2. Look at the bell as `2003-08`, as `2001-15` and as Super Admin.

*Expected:* `2003-08` sees "Platform codes changed for Nina Reyes: NUR101 · …", and nothing about Gina Santos, who is shared. `2001-15` sees neither. The Super Admin sees both.
☐ Pass ☐ Fail

**O10. An approved schedule and a Dean or Program Chair**
1. Approve the schedule (B5): each department's Dean or Program Chair presses **Approve** beside their own, the Super Admin beside each without one. As `2003-08`, open **Overview** and **Class Schedules** and click a class.
2. Add an online subject `NUR104` for BSN-1A with the subject area Nursing. Press **Update affected classes**, read the window and press **Apply**.
3. As Super Admin look at the **Schedule status** card, the bell and the security log.

*Expected:* (1) **Approved · locked** by All departments; no Unlock; the class shows its Class details without a Change button. The Overview's **Your next step** says "The schedule is approved and locked". (2) "Changes to the locked schedule": 1 class changes, how many of Nursing do not change, and "No other department's class changes." (3) Still **Approved · locked**; "Schedule updated (Nursing): …" in the bell; "Changed the locked schedule: 1 class (NUR104 …)" by `2003-08` in the log.
☐ Pass ☐ Fail

**O11. The server keeps the departments apart** *(developer test: needs the browser's developer tools)*
1. Sign in as `2003-08`, press **F12** and open the **Console**. Type each line and press Enter:
   `fetch("/api/data").then(r => r.json()).then(d => d.data.sections.map(s => s.sectionName).join())`
   `fetch("/api/data").then(r => r.json()).then(d => { d.data.rooms[0].capacity = 99; return fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: JSON.stringify({ data: d.data, baseVersion: d.version }) }); }).then(r => r.json()).then(console.log)`
   `fetch("/api/data").then(r => r.json()).then(d => { d.data.sections[0].program = "BSIT"; return fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: JSON.stringify({ data: d.data, baseVersion: d.version }) }); }).then(r => r.json()).then(console.log)`
   `fetch("/api/data").then(r => r.json()).then(d => { d.data.sections = []; d.data.result = null; return fetch("/api/data", { method: "PUT", headers: { "X-SchedWiseAI": "1", "Content-Type": "application/json" }, body: JSON.stringify({ data: d.data, baseVersion: d.version }) }); }).then(r => r.json()).then(console.log)`
   `fetch("/api/departments").then(r => r.status)`
2. As Super Admin, open **Accounts → Security log → Show all…** and choose **Refused**. Look at Rooms and Subjects.

*Expected:* (1) `BSN-1A` only, whatever the page shows. The second and third answers say why they are refused, with `outsideDepartment: true`; the fourth is refused too (an incomplete copy never deletes anything); the last is `403`. (2) One line for each of the second and third, with `2003-08`, the department and the reason. Nothing has changed: Lab 101 has its 40 seats and every subject is there.
☐ Pass ☐ Fail

**O12. A Dean's or Program Chair's name in parts** *(as Super Admin)*
1. **Accounts → Add account**, Role *Dean*. Look at the name boxes. Type Last name `Dela Cruz` and Middle name `Lopez` only, an unused employee number, a department and a suggested password, and press **Create account**. Then add First name `Ana` and press it again.
2. Reload the page and press **Edit** beside that Dean.
3. Press **Edit** beside an account that was made with one whole name before this change (for example `chair1` of an older database), and press **Save changes** without typing in the name boxes.
4. Change the Role of that Dean to *Super Admin* in Edit and save; open Edit again.
5. **Deans and Program Chairs from Excel… → Download template**: read the sheet's first row and examples. Fill in one row with a Last name, First name and Middle name and choose the file. Then choose `Two-Departments.xlsx`, whose sheet has the older single Name column.

*Expected:* (1) Instead of Full name there are three boxes, Last name, First name and Middle name, as in Add Faculty; below them "Shown as …". The first press is refused: "Enter the person's first name." Then the account is made and the list shows `Dela Cruz, Ana Lopez`, the way teachers are listed. (2) The three boxes are filled in again. (3) The form shows "Now: " and the whole name, with empty boxes; saved, the name is unchanged. (4) A Super Admin has one Full name box, with `Ana Lopez Dela Cruz` in it. (5) The columns are Employee No., Last name, First name, Middle name, Department and Position, with examples `Dela Cruz / Ana` and `Ramos / Jose` (no "Dr."). The new account is listed Last, First Middle. The older file still makes its accounts, each with its one whole name.
☐ Pass ☐ Fail

---

## End-to-end scenarios

Run these after the individual tests. Each should work from start to finish without errors.

**S1. Planning a semester (Super Admin)**
1. Load the Standard sample. Add one teacher and two subjects. Generate. Check Conflict Detection. Approve it (B5). Export the timetable to CSV and print it to PDF. Download a backup (choose its password).

*Expected:* Every step succeeds and the final schedule is conflict-free and **Approved · locked**.
☐ Pass ☐ Fail

**S2. A teacher can no longer teach at one time (mid-semester)**
1. Approve a generated schedule. In **Faculty → Edit**, press a time that shows one of a teacher's classes (it turns *Can't teach*) and save. On **Class Schedules** press **Update affected classes**, then **Apply**.

*Expected:* Only that class moves, to another time and with the same teacher; the schedule stays **Approved · locked**, and that teacher's bell says "Schedule change for …".
☐ Pass ☐ Fail

**S3. Moving to another computer**
1. Download a backup (choose its password). On another computer with SchedWiseAI (or here, with a second, empty server: `node server\server.js --port 8081 --db test.db`, then open `http://localhost:8081`), create the first Super Admin account (backups do not contain accounts). Restore the file with its password. Check faculty, subjects, schedule and history.

*Expected:* Everything matches the original. The accounts are only the ones made there; make the others on the Accounts page.
☐ Pass ☐ Fail

**S4. Every role in one session**
1. Sign in with each role's test account in turn. Confirm each sees only its allowed pages and actions.

*Expected:* No role can reach a page or button outside the table in section 1.
☐ Pass ☐ Fail

**S5. After the schedule is approved (Super Admin)**
1. Approve a generated schedule. Add a new teacher and give them classes (B17). Mark a teacher's class time as *Can't teach* and apply the update (B15). Delete a teacher who has classes and apply the update. Open Conflict Detection after each.

*Expected:* After each step only the classes in the window have changed, there are no conflicts, the schedule is still **Approved · locked**, and the Schedule history window has one more version. The teachers concerned, and nobody else among the teachers, are told what changed for them.
☐ Pass ☐ Fail

---

## Quality characteristics (ISO/IEC 25010)

If your study evaluates the system against the ISO/IEC 25010 product quality model, this shows which tests give evidence for each characteristic. The tests are only part of the evidence (for usability and satisfaction you would also use your questionnaire).

| Characteristic | What it asks | Tests that give evidence |
|---|---|---|
| **Functional suitability** | Does it do what it should, correctly and completely? | B (B13–B18: an approved schedule changes only where a change is about, and a new teacher's fair share), C, D, E, F, G, H, I, J, M, N, O (each department's Dean or Program Chair with their own department), S1, S2, S5 |
| **Performance efficiency** | Is it fast enough? | L3, L6, K5 |
| **Compatibility** | Does it work in different environments? | L2, L1, L5, N6 and N9 (workbooks from Excel, Google Sheets and LibreOffice) |
| **Usability** | Can people learn and use it? Is it accessible? | A1, A3, B9, B10 (a course's schedule; printed section timetables for students), B11 (each class's time on the weekly grid), B12 (the weekly grid on paper), B15, B17, F12 and O10 (a change is shown before it is made), C8 (each conflict named, and fixed on the same page), O3 (each bad row of the Deans and Program Chairs named), B20 (codes for students on paper), E3, E6, F8, F9, F11 (a code copied with one click), G3, I1, J6, J7, L1, L4, N1, N2 (each mistake named by sheet, row and column), N8, A28 (accounts for everyone with the upload), A32 (finding an account with the search and filters), E10, J9 (notifications five at a time), and respondent feedback |
| **Reliability** | Does it keep working, and keep data? | K1, K3, K4, K7, K8 (the server refuses damaged data), A21 (a clear page when the server is not running), A24 and A25 (nothing lost across a locked restart), A23 (two people editing never overwrite each other silently), O7, O8 and O11 (a Dean's or Program Chair's save never changes or wipes another department's data), B13 and B14 (an approved schedule is safe from accidents), C2 (live recount), C7, M1, N2 and N4 (nothing changes until the file is valid and you confirm; a backup is offered first) |
| **Security** | Is access limited to the right people? | A1–A11, A13–A19, A22, A24–A31, A33 (A33: one signed-in browser per account, the other one signed out with the reason and a log line; A31: a Dean has exactly a Program Chair's access; A28–A30: accounts made for teachers with random first passwords, shown once and never stored readable; A24–A26: the database file locked with a password, unreadable without it, with the starts logged; A27: an unlocked copy for DB Browser only with that password, without two-step keys or sessions, warned about and logged at every start while it exists; own accounts and passwords, the role set by the account, passwords stored only as salted hashes, turned-off accounts, no lock-out; A11: nothing sensitive in the browser; A22: the server enforces each role, whatever the page asks; A13: each role sees only what its work needs, from one permission table with automated tests; A14–A19: the sign-in lockout, optional two-step sign-in with an authenticator app, the idle sign-out and the security log), A20 (the privacy notice under the Data Privacy Act), B13 and B19 (the lock on an approved schedule, kept by the server for every role), O1–O11 (a Dean or Program Chair receives and changes only their own department, enforced by the server, with each refusal in the security log), K2, K3 and K7 (backups locked with a password; a wrong password or a changed file is refused), M1 (the two-step codes and the backup encryption checked against the published test values), I9, J7, J8, S4, N8 (role limits; J8: teachers see only their own notifications; F11: and only their own classes' codes); G5, K7 and N2 (harmful or wrong file contents are neutralised or refused) |
| **Maintainability** | Can it be changed and tested easily? | M1, M2 (automated engine and importer tests and the build check; the code is documented in the README) |
| **Portability** | Can it run elsewhere? | K2, K3, S3, L2, N6 (the data can be taken out to Excel and brought back) |

**Be honest about security:** every person now signs in with their own password, passwords are stored only as salted PBKDF2-SHA256 hashes, and the role comes from the account. Guessing passwords is limited by the lockout, a stolen password is not enough when two-step sign-in is on, a computer left alone signs out after 15 minutes, sensitive actions are recorded in the security log, backup files are encrypted with a password, and a privacy notice explains what is kept under the Data Privacy Act. A server on the computer checks every request against the role, sends each role only what it may see, and alone writes the database, so the browser's developer tools can no longer read other people's data, clear the lockout or erase the log. The database file is locked with a password, and an approved schedule is locked on the server for every role. What remains: the server answers only that one computer; while it runs, the data is unlocked in its memory; an unlocked copy made for DB Browser is readable until it is deleted; and until a schedule is approved, the server checks who may replace the school's data, not which part of it (a Dean's or Program Chair's save is checked part by part, always). Describe it in your paper as server-enforced access control on one computer, not as protection against someone who controls the machine.

---

## Known limits (do not report these)

Please read the README section *Limitations and known issues*. Examples: the server answers only the computer it runs on (people sign in on that computer, not from their own devices); a forgotten password can only be reset by a Super Admin (a Super Admin's by another Super Admin); when two people edit at once, the second person's change is refused and must be made again (A23); and a teacher sees others' changes after reloading the page.

---

## Results sheet and defect log

**Tester**: ____________________ **Role(s) tested**: ____________________ **Date**: ____________

**Browser and version**: ____________________ **Device / screen**: ____________________

| Section | Tests | Passed | Failed | Notes |
|---|---:|---:|---:|---|
| A. Sign-in, accounts, access, security, privacy and the server | 33 | | | |
| B. Generation, approval and the locked schedule | 24 | | | |
| C. Conflicts | 8 | | | |
| D. Manual editing | 4 | | | |
| E. Faculty | 11 | | | |
| F. Subjects, rooms and platform codes | 13 | | | |
| G. CSV | 5 | | | |
| H. Teaching load and departments | 4 | | | |
| I. Unavailable times | 1 | | | |
| J. History, reports, notifications, search | 11 | | | |
| K. Saving, backup, reset | 10 | | | |
| L. Devices and performance | 6 | | | |
| M. Automated tests and build check | 2 | | | |
| N. Setting up with a school's data | 15 | | | |
| O. Departments and their Deans and Program Chairs | 12 | | | |
| End-to-end scenarios | 5 | | | |
| **Total** | **164** | | | |

**Defect log**

| # | Test ID | Steps you did | Expected | What happened | Severity (High / Medium / Low) |
|---|---|---|---|---|---|
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

*Severity:* **High** = data lost, a crash, or a wrong schedule. **Medium** = a feature does not work as described but there is a workaround. **Low** = wording, layout or a small annoyance.
