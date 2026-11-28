# Generate a schedule only from data someone put in — design

**Date:** 2026-11-28 · **Status:** approved in chat (option "Workbook or chosen sample") · **Branch:** `workbook-first`

## Why

On a first visit the app shows built-in sample data, and **Generate Schedule** works on it, so a schedule can be made without the school's workbook ever being uploaded. A schedule should come only from data someone chose to put in.

## Approaches considered

1. **Workbook or chosen sample (chosen).** The sample the app starts with cannot be scheduled. Generating unlocks when an Administrator or IT staff member uploads the school's workbook, or loads a sample on purpose (Settings → Testing tools, or Reset Demo Data) for a demonstration or a test. The testing guide keeps working.
2. **Workbook only.** Samples can never be scheduled; every test that generates a schedule would first need a workbook.
3. **Start empty.** No built-in sample at all; every page would need rechecking with no data before the defense.

## Design

- **Rule:** `canGenerateFrom(datasetKind, sampleChosen)`: true for the school's own data (`datasetKind: "school"`) or a sample chosen on purpose. `sampleChosen: true` is saved when Testing tools or Reset Demo Data load a sample; a first visit has none. Data and backups saved before this change count as the starting sample unless they hold the school's data. Backups keep the flag.
- **Locked while the rule is false:** every Generate Schedule and Full Regenerate button (the Administrator, Chair and IT overviews, Class Schedules, Conflict Detection, and "or full regenerate" in the update banner). The generate action itself refuses too, so no path gets round it. **Update affected classes** is not locked: it only changes a schedule that already exists.
- **What shows instead:**
  - Class Schedules and Conflict Detection (no schedule yet), for Administrator and IT: "Upload your school's workbook first. The AI builds the schedule from your teachers, subjects and rooms." with an **Upload school data** button (opens the card at the top of Class Schedules) and "Just trying it out? Load a sample in Settings → Testing tools."
  - The same places for a Department Chair: "An Administrator or IT staff member needs to upload the school's workbook first."
  - Overview hero: **Upload school data** instead of Generate Schedule (Administrator, IT), or a short "Waiting for the school's workbook" note (Chair).
  - The sample-data banner on the Administrator and IT overviews adds "Upload your school's workbook to generate a schedule."

## Non-goals

- Locking manual edits (Add Faculty, Import CSV and so on) or Update affected classes.
- Changing what a first visit shows: it is still the standard sample, for looking around.

## Checked

- **The rule:** 8 cases pass (starting sample, chosen sample, school data, nothing set), checked first while it did not exist yet.
- **In the app**, with temporary accounts, on a first visit:
  - No Generate button anywhere.
  - The Administrator's Overview shows Upload school data and the banner line.
  - Class Schedules and Conflict Detection show the note. Its button opens the card; from Conflict Detection it goes to Class Schedules first.
  - The Chair sees the waiting note and the "Administrator or IT staff member" message, with no buttons.
- **Unlocking:**
  - Loading the Standard sample in Testing tools brings Generate Schedule back. It stays after a reload and built a schedule (18 classes, 0 conflicts).
  - Uploading the 14-teacher sample workbook unlocks it too.
- **Backups:** they keep the flag. An older backup loads, and stays locked as designed. A damaged value is refused.
- **Phone width:** the page fits with no sideways scrolling, and the card opens in view. No console errors.
- **Automated tests:** unchanged and passing: engine 53, importer 20, accounts 16.
