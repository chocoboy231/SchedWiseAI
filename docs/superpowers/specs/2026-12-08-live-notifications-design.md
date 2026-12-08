# Live notifications, a leave that keeps the schedule, and four smaller fixes (design, 2026-12-08)

**Why:** the user's list the day before the defense (2026-12-09). Agreed in chat, with two changes: the check runs every
5 seconds, and the bell gets a Clear button; "only 3, then See more…" is about the notifications. Built on branch
`worktree-live-notifications`; main stays the presented version until the user checks it.

## What gets built

1. **Live.** Every 5 seconds (while the page is shown, and at once when it is shown again) the browser asks
   `GET /api/live/<the version it has>`. Same version: the answer is only `{ version }`. Newer: the same answer as
   `GET /api/data`, cut to the role in exactly the same way. When nothing of this person's waits to be saved and no
   window is open, the screen takes the newest data (`applyData`, as after a refused save); otherwise it waits for the
   next check. A new notification this person may see pops up as a toast. Asking is **not activity**: the server's
   15-minute sign-out still comes.
   *My call:* the whole data comes in, not only the bell, because a bell that names a new request the Leave &
   Availability tab does not show yet is worse than no bell. It is the same mechanism, so it is not more code.
2. **Notifications.** The bell shows the 3 newest; **See more…** opens a window with all of them (10 a page). The
   Super Admin's Overview box does the same (it showed 5 a page). **Clear** in the bell hides the notifications shown
   now from this person's bell and the window, and marks them read.
   *My call:* what was cleared is kept in this browser (like the course choice), not on the server, so it needs no new
   table and never touches the shared notifications a Super Admin saves.
3. **Leave.** Approving a leave changes nothing in the timetable: no blocked times, no "Update affected classes".
   Until its last day, the teacher's classes at the leave's times show **"On leave <dates> · room free"** on the Weekly
   Grid (an online class only "On leave <dates>": it has no room); after the last day nothing is left, so the following weeks are the normal schedule. An availability change
   works as before. A leave approved before this change keeps its old effect until it is ended (End Leave puts its
   classes back).
   *My calls:* the leave form now asks for both dates (a leave without an end could not end by itself); the server
   still accepts older requests without dates (they show until ended).
4. **Reset Demo Data → Reset Data**; its confirmation still says it loads the sample data.
5. **Reports chart:** horizontal bars with the full name on the left, so names never run into each other with many
   teachers or rooms; on screen a scroll box, on paper the whole list. The same chart on Departments.
6. **Back and Forward:** a change of page goes into the browser's history (a tab inside a page does not); Back opens
   the previous page. A page this role may not see is never opened that way.

## Not built (named, not needed now)

Live data while a window is open or a change is unsaved (it waits); the teacher's "Next class" card during a leave;
booking the free room; dated weeks on the Weekly Grid.

## Checks

Server tests: `/api/live` answers (same version, newer version per role, signed out) and is not activity. Engine
tests: which leave covers a class, and until when. The rest in a browser on a throwaway server with a temporary
database, two people signed in at once.
