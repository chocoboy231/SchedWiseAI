# Security: lockout, idle sign-out, security log, two-step sign-in — design

**Date:** 2026-11-29 · **Status:** approved in chat. The user picked the sign-in lockout, idle sign-out and security log, plus "something about email authenticator and 2FA". Two-step sign-in is optional for everyone. **Branch:** `security`

## Why

The app already had salted PBKDF2 password hashes, per-person accounts, the tested permission table, and sign-out when the browser closes. Four gaps remained:

- Passwords could be guessed without limit.
- A computer left signed in stayed signed in.
- Nothing recorded sign-ins or sensitive actions.
- There was no second step after the password.

## Approaches considered (two-step)

1. **Authenticator app (TOTP, RFC 6238) (chosen).** Each person links Google or Microsoft Authenticator once. Signing in then needs the password and the 6-digit code the app shows, which changes every 30 seconds. It works offline, and no server is needed.
2. **Email codes.** These are impossible without a server to send mail. An email service would need internet, an outside account, and a secret key stored in the browser where anyone could read it.

## Design

- **Sign-in lockout:**
  - Five wrong attempts for a username lock it for 5 minutes.
  - Wrong passwords and wrong two-step codes both count, and unknown usernames are counted too, so the screen still reveals nothing about which usernames exist.
  - A successful sign-in clears the count.
  - The record is kept in this browser (`schedwiseai_signin_guard_v1`).
- **Idle sign-out:**
  - After 14 minutes with no mouse, keyboard, touch or scrolling, a warning counts down the last minute, with a **Stay signed in** button. Then the app signs out.
  - The sign-in screen says why.
  - The idle time is measured by the clock, so a hidden tab whose timers are slowed still signs out on time.
- **Security log** (Accounts page, Administrator and IT; permission `viewSecurityLog`):
  - **Recorded:** sign-ins, failed sign-ins (and why), lockouts, sign-outs (by hand or idle), password changes and resets, two-step on and off, account changes, schedule approvals and rejections, request decisions, data uploads, samples and resets, and backups downloaded or restored.
  - **Each entry:** when, who, what and details.
  - **Viewing:** a filter by kind, a search, and Export CSV.
  - **Storage:** kept apart from the school's data (`schedwiseai_security_log_v1`, newest 500), like the accounts, so Reset Demo Data and uploads do not erase it.
- **Two-step sign-in (optional):** Settings → Your account → Two-step sign-in.
  - **Turning it on:** asks for the current password first, then shows a QR code and the same key as 32 letters, then asks for a current code to confirm.
  - **Turning it off:** needs the current password.
  - **At sign-in:** after the right password comes a code step. Codes from 30 seconds before or after are accepted for clock drift, and a code is never accepted twice.
  - **Lost phone:** on the Accounts page, an Administrator or IT staff member can turn off a person's two-step sign-in. IT cannot do this for Administrators (canManageAccount).
- **Code:** in `accounts.js`, tested:
  - SHA-1 and HMAC-SHA1 in plain JavaScript (the browser's crypto is missing on plain http);
  - base32;
  - HOTP/TOTP;
  - the lockout rules;
  - the security log.

## Non-goals

- Email or SMS codes (no server).
- Backup codes (an Administrator or IT staff member resets two-step instead).
- Protection against someone with the browser's developer tools on this computer (see Limits in the README).

## Decided while building (my calls)

- **No typed text is kept for unknown usernames.** People sometimes type their password into the username box:
  - the lockout record stores only a SHA-256 form of each username, and forgets one with no lock and no wrong attempt for a day;
  - the security log writes "—" and "Unknown username (what was typed is not recorded)".
- **Attempts while locked are refused without being logged**, so nobody can push the real entries out of the 500 by pressing Sign In over and over.
- **Pressing Sign In with an empty box** only asks for both, and does not count.
- **A wrong current password in Settings** (change password, turn off two-step) counts toward the same lockout; the fifth in a row signs the person out. Otherwise a computer left signed in would allow unlimited guessing.
- **Turning two-step on asks for the password first** (added later the same day, when the user asked for it). The new key is made and shown only after the right password. Without this, someone at a computer left signed in could tie the account to their own phone, and the owner would need an Administrator to undo it. A wrong password here counts toward the lockout, like the other Settings forms.
- **While the idle warning shows, only "Stay signed in" (or closing the box) continues.** Moving the mouse does not dismiss it, so the warning is always seen. The first movement after the 15 minutes have passed signs out instead of counting as activity.
- **The QR code** (added after the user said "yes download it"):
  - The library is qrcode-generator 1.4.4 (MIT), `vendor/qrcode.min.js`, 20,387 bytes from cdnjs. Its SHA-512 matched the hash cdnjs publishes. The minified file has no notice in it, so the license is in `vendor/qrcode-generator-LICENSE.txt`.
  - It is loaded only on the setup step, like SheetJS, so normal page loads do not change.
  - It is drawn in the browser as one SVG path with a 4-square white border, holding the `otpauth://` link from `otpauthUri`. The key is never sent to an online QR service.
  - If the library cannot be loaded, only the key is shown, and the instructions then do not mention a QR code.

## Checked

- **Automated (tests/accounts.test.js):** 28 tests (was 20), written first and seen failing, then passing:
  - SHA-1, HMAC-SHA1, base32 and TOTP against the published test values;
  - the 30-second window and single use of a code;
  - the lockout rules, including no typed text and forgetting old records;
  - the security log;
  - two-step fields in saved accounts.

  Three full runs: engine 53, importer 20, accounts 28, no failures.
- **In the app** (29 in-page checks with temporary accounts; random passwords made in the page; this browser's storage restored afterwards):
  - 28 were written first and seen failing on the old build, then passed: lockout (4), code step (6), idle (2), Settings two-step (6), Accounts page and log (5), audit entries (3), IT (1), and an empty box (1).
  - One check was written after the code: five wrong current passwords in Settings sign out and lock.
- **Seen on screen:** the code step, the setup key and the *On since* state, the idle warning, and the log at desktop and phone width. No page scrolls sideways at 375 px.
- **QR code (in the app):**
  - Two checks were written first and seen failing (the QR is shown; it matches square for square). A guard, "not loaded at start", held before and after.
  - Painted into a canvas, the on-screen QR matches the library's version-8 code (49 × 49 squares) for the exact setup link, square for square, white border included.
  - The library is fetched once, even after Cancel and a second Turn on.
  - With the file hidden (the server returned 404), only the key showed and the setup still worked. The file was put back with the same hash.
  - At phone width the QR (192 px) stacks above the key.
  - This browser cannot read QR codes. The user scanned the QR with a real phone on 2026-11-29 and it worked (testing guide A15).
- **Password before turning on (in the app):**
  - Three checks were written first and seen failing on the old build: the password is asked first with no key shown; a wrong password shows no key and counts toward the lockout; the right password shows the QR code and the key and clears the count.
  - Five checks for what already worked passed before and after: Cancel; the QR matching square for square; turning on with a code; a wrong and a right password when turning off.
  - Five wrong passwords at this step sign the person out and lock the username.
  - Seen at desktop and phone width.
