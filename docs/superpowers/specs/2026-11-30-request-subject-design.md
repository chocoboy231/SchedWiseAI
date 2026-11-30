# The subject of a request — short design

**Date:** 2026-11-30. **Branch:** `request-subject` (from `main` 72747b4). Piece 4 of four (order: 1 grid lines, 4 this, 2 ID numbers and accounts, 3 locked schedule and new teachers).

**Why:** the user's words: "Faculty Request Issue - Add a dropdown where they can pick the subject they want a request for", and, about approving it: "it still does the same as it is now. im just adding an option for it because it doesnt have it". Today a request names only times, so whoever reads it has to work out which class it is about.

**Approaches:**
1. **Extra information only** (the user's answer). The teacher picks one of their classes; approving, denying, undoing and the update work exactly as today, by times.
2. Acting on the subject (only that class moves; its time stays open for the teacher's other classes). Not asked for.

**Design:**
- **Request Availability Change / Leave** gets a **Subject** dropdown. It lists the teacher's own classes in the current schedule in week order, written "IT302 · BSIT-3A (Tue 7:00-8:30 AM)". The first choice, and the default, is **All my subjects** ("All their subjects" when an Administrator or Chair files it for a teacher). Choosing another teacher sets it back to all. Without classes there is only that choice, with a line saying that classes appear here once a schedule exists.
- The request keeps the subject's id and its text ("IT302 · BSIT-3A"), so it stays readable when the subject is deleted later.
- The subject is shown: in **Faculty → Leave & Availability**, in the pending lists on the Administrator's and Chair's Overview, in the teacher's own lists (Overview and My Schedule), in the notification about the new request and about the decision, and in the security log's line about the decision. A request for all subjects looks as it does today.
- The server checks it: it must be one of that teacher's classes in the current schedule; it writes the text itself.
- The database gets two columns, `requests.subject_id` and `requests.subject_text`. *(My call:)* a database made before this version gets them when it is opened, with nothing else changed.
- Approving, denying, undoing, ending and **Update affected classes** do not change.

**Checked by:** tests written first (the texts in `engine.js`, the data check, the server's rules, an older database opened by this version), and an in-app check of the form and of every place that shows a request, as a Faculty Member, a Chair and an Administrator. That approving works by times as before is checked by the existing tests and by an in-app run.

**Checked (2026-11-30):**
- Tests first: they failed before the code existed, each for the right reason. (One of mine passed by accident, because unknown fields are kept in `extra`; it now checks the columns themselves and was seen failing.) Suites now: engine 57, importer 20, datacheck 7, accounts 28, cipher 10, server 82, and `tests/run.html`; `app.js` rebuilt and up to date.
- In a real browser (headless Edge) on a throwaway server: 23 of 23. The dropdown holds exactly the teacher's classes in week order; a request with and without a subject; My Schedule, the teacher's, Chair's and Administrator's Overview, Leave & Availability, both notifications and the security log; filing for a teacher and changing the teacher; approving and **Update affected classes** work by times as before; a deleted subject leaves the request readable; no schedule yet.
- A locked database made by the version before (72747b4): opens with the same password, keeps everything, takes a request with a subject, and keeps it after a restart. The old version still opens and saves the upgraded file.
