# Overview: "One next step" (Super Admin, Dean, Program Chair)

Date: 2026-12-17. Approved by the user from the clickable preview `downloads/overview-proposals.html`, proposal A, with their tweaks.

## Why

Most users are not tech-savvy. Today's Overviews show several boxes of the same weight side by side, so it is not obvious what to do first. Proposal A puts **the one thing to do next** at the top, with one amber button, and gives the rest a clear order of importance so the page reads clean and professional.

## Goals

- One big "next step" card at the top, with one main (amber) button.
- A clear hierarchy, in four levels:
  1. **Next step**: the biggest card, an amber left edge and a soft shadow.
  2. **At a glance**: three number tiles under a small grey label. Each tile has a label with a small coloured icon, the number, and one short line under it.
  3. **Detail card**: always open, with a header row (icon chip, title, one-line summary, link on the right), a thin line, then the content. This is **Teaching load** for the Super Admin and **Workload by subject area** for a Dean or Program Chair. The user asked for these to be cards, not folded rows, "so it's easy to find".
  4. **Also here**: quieter rows that open and close (the `Accordion` from Class Schedules), with no shadow and smaller icons.
- Keep the app's colours, Inter, its icons and its wording style (AGENTS design rule).

## Non-goals

- The Faculty Member's Overview does not change.
- No new data, server call or permission. Every number comes from what the Overviews compute today (`computeAllDepartments`, `computeLoadBuckets`, `E.scheduleStage`, approvals).
- The README is not edited.

## Approaches considered

- **A: One next step (chosen).** One hero card, numbers, one detail card, folded rows. It is the calmest choice for non-tech-savvy users and the closest to today's flow.
- B: To-do list. A ticked checklist of the term's steps. It is clear step by step, but it repeats the hero's job and makes a long list for Deans and Chairs.
- C: School at a glance. Department cards and a week strip. It shows the most, but it is busier, which is the opposite of the goal.

## The pages

### Super Admin

1. **Heading:** "Welcome back, <first name>" with today's date, as now. The sample-data banner stays above when it shows.
2. **Next step card:** today's `ScheduleCard`, restyled. The four steps become four short bars (green when done, amber now, grey later), each with its name and, for steps already done, when. Under the bars are the stage's title, its sentences, and its buttons, which are exactly the same as today for every stage (upload, generate, review, rejected, approved, needs update). Only the look changes.
3. **At a glance:** three tiles.
   - *Classes*: the number of classes, with "for N teachers in M rooms".
   - *Conflicts*: the schedule's conflicts. Green "nothing clashes" at 0, red otherwise. It shows "—" with "no schedule yet" before one is generated.
   - *Near or over their maximum*: Overloaded plus Near capacity. Orange when above 0, with "teachers to keep an eye on" (or "everyone has room" at 0).
4. **Teaching load card:** the existing sentence (`E.loadSentence`) as the summary line, the coloured bar, and the six groups with their counts in three columns, plus "See Faculty →". Before a schedule exists, it shows today's sentence "Generate a schedule to see each teacher's load."
5. **Also here:**
   - *Waiting for you*: today's content (department answers and problems, with "See answers" and "Open departments"). It opens by itself when something waits, and the count shows on its row.
   - *Notifications*: the three newest, with "See more…" as today. It is closed, and its row says "n new" when there are unread ones.

### Dean and Program Chair

1. **Heading:** as now (name, department, date).
2. **Next step card** (new, same look as the Super Admin's): one title, one sentence and the buttons, depending on the state of their department:
   - No schedule yet: "No schedule yet". A Super Admin generates it for the whole school. No button.
   - Their part waits for an answer: "Approve <department>'s classes", with "Look over my classes" (opens Class Schedules) as the amber button.
   - They answered Not yet: "You answered Not yet". It quotes their reason, with the button "Open Class Schedules".
   - The schedule needs an update: today's "Needs an update" text, with "Update affected classes" as the amber button.
   - Their part is approved or locked: "Your classes are approved", with "Open Class Schedules" as a plain button.

   Approving and Not yet stay on Class Schedules (not on the Overview), as today, so there is one place to approve.
3. **At a glance:** *Classes* (in <department>), *Teachers* (own, plus "n shared with other departments"), and *Problems* (the problems found, green "nothing to fix" at 0).
4. **Workload by subject area card:** today's table, with the Load % shown as a small bar plus the number, and "See My Faculty →". The **Subject area** filter moves from the page heading into this card's header (my call: it filters this table and the problems, so it belongs with them).
5. **Also here:** *Problems to fix* holds today's list or the green "No problems found", plus the department sentence. It opens by itself when there are problems.

## Constraints

- `app.jsx` → rebuild `app.js`. Engine and `app.jsx` must not share a top-level `const`.
- Build on the calmer Class Schedules branch (`worktree-calmer-schedules`, f70e8e6). It has the `Accordion` component and is what Railway runs now. `main` does not have it yet.
- The phone layout: the tiles stack, the Teaching load key becomes two columns, and the buttons go full width as they do today.
- `docs/TESTING_GUIDE.md` is updated for the moved filter and the new boxes.

## Left to the builder

- Exact spacing and shadow values. Follow the preview.
- Shared small components (tile, detail card, section label) are allowed if they keep the file's style.
