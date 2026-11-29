# Password-protected backups and a privacy notice — design

**Date:** 2026-11-29. **Status:** approved in chat ("go ahead with the backups and privacy notice"). **Branch:** `backup-privacy`

## Why

The user wants SchedWiseAI to meet the Data Privacy Act of 2012 (Republic Act No. 10173) and wants the data secured.

A server with a database was discussed. It is waiting for the adviser's OK; the defense is on 2026-12-09.

These two parts are needed either way:
- **Backup files.** They hold every teacher's details, requests and schedules as plain text. They leave the computer (USB drives, cloud folders), so they are the easiest place for personal data to leak.
- **A privacy notice.** The Act gives people the right to be informed. The app said nothing about what it keeps, why, or who sees it.

## Approaches considered (backups)

1. **Always encrypt, with a password typed for each backup (chosen).** It is simple to explain. Every file that leaves the computer is protected, and old plain backups still restore.
2. **Optional password.** People would skip it, and an unprotected file of personal data is exactly the risk.
3. **Encrypt with a key kept in the browser.** A backup could then only be restored in the same browser, which defeats the purpose of a backup.

## Design

### Password-protected backups

- **Download backup** (Settings, and "Download a backup first" before replacing data) asks for a backup password: at least 8 characters, typed twice.
  - The screen says the password cannot be recovered, and that it should not be kept with the file.
  - The file is saved encrypted; nothing is saved without a password.
- **The file** is still `schedwiseai-backup-<date>.json`, containing:
  - `app`, `kind: "password-protected backup"`, `formatVersion: 1`;
  - the key settings: PBKDF2-SHA256, 600,000 rounds, and a random 16-byte salt;
  - a random 16-byte IV, the ciphertext (base64) and a MAC.
  - No names or other data are readable in it.
- **Encryption:**
  - PBKDF2-SHA256 makes a 32-byte master key. From it, HMAC-SHA256 (as in HKDF-Expand) makes two keys: one to encrypt, one to check.
  - The data is encrypted with AES-256 in CTR mode.
  - HMAC-SHA256 covers the settings, the salt, the IV and the ciphertext (encrypt-then-MAC). A wrong password or any change to the file is caught before anything is decrypted.
  - The code is plain JavaScript in a new `cipher.js` (`window.SchedCipher`), like the password hashing, because a page served over plain http has no `crypto.subtle`. It is tested against the FIPS-197 and SP 800-38A AES values and the RFC 4231 HMAC values, and against `crypto.subtle` where the browser has it.
- **Restore** recognises a protected file and asks for its password.
  - A wrong password, or a changed file, says "Wrong password, or the file has been changed. Nothing was changed."
  - The right password leads to the same checks and confirmation as before (`parseBackup`).
  - Backups made before this change (plain) still restore. They are not password-protected, which the confirmation says.
- **The security log** records "Downloaded a password-protected backup" and restores ("password-protected" or "not password-protected").

### Privacy notice (RA 10173)

- **Where it appears:**
  - It is a modal with plain sections: who is responsible, what is kept, why, where, who can see it, how long, your rights, how it is protected.
  - It is linked from the set-up screen, the sign-in screen and Settings.
- **The notice states what is really kept:**
  - teachers' names, subject areas, employment status, rank, maximum units, preferred days, teaching time, unavailable times, requests with the reason written, decisions, and assigned classes and rooms;
  - for accounts: name, username, role, the password's scrambled form, the two-step key if on, and the security log.
- **It states what is not kept:** contact details, ID numbers and health information.
- **The rights:** to be informed, to access, to object, to correct, to erase or block, to data portability, and to damages, and to complain to the National Privacy Commission.
- **The Data Protection Officer:**
  - The notice names the school's Data Protection Officer (name and contact). An Administrator fills these in under Settings (permission `editPrivacyNotice`, Administrator only); until then the notice says no officer has been named yet.
  - The details are stored in `schedwiseai_privacy_v1`, apart from the school's data, like the accounts, so resets, uploads and restores keep them. They are not in backups.
- **Set-up:** the first Administrator must tick "I have read the privacy notice…" before creating the account. When and by whom is saved, and logged as "Privacy".
- **Changes to the officer's details** are logged as "Privacy". The security log gets a "Privacy" kind.
- **Minimising sensitive information (my call):** the request form's **Reason** field gets a hint: "Keep it short. Do not write health or other sensitive details." Leave reasons can be sensitive personal information under the Act.

## Decided while building (my calls)

- **The privacy notice states what is really kept.** The request form has a required **Reason**, so the notice says reasons are kept instead of claiming they are not. The hint under the field asks for no health or other sensitive details.
- **Set-up checks the fields first, then the tick box.** A 7-character password is reported as such, not hidden behind "tick the box". The account is only built in memory until the box is ticked, and is saved only then.
- **The backup password follows the account password rules** (`checkPassword`: 8–128 characters, not only spaces), typed twice.
- **A plain backup restored says so.** The confirmation warns that anyone with the file can read it, and suggests downloading a new, protected backup.

## Checked

- **Automated tests:**
  - `tests/cipher.test.js` (new, 10 tests) was written first and seen failing, since `cipher.js` did not exist. It now passes in Node and in the browser. It covers AES-256 against FIPS-197, AES-256-CTR against NIST SP 800-38A F.5.5 and against `crypto.subtle` (with a counter that wraps around), HMAC-SHA256 against RFC 4231 and against `crypto.subtle`, base64, the right and wrong password, a change to any part of the file, the salt and IV being new for each file, the 600,000 rounds, and telling locked files from plain ones.
  - `tests/accounts.test.js`: the new `editPrivacyNotice` check was seen failing, then passing. 28 tests.
  - Totals: engine 53, importer 20, accounts 28, encryption 10.
- **In the app** (temporary accounts with random passwords made in the page; downloads caught in the page, so no file was saved):
  - 15 checks were written first and seen failing on the old build, then passed on the final build:
    - privacy (8): set-up refuses without the tick; the notice opens from set-up; acceptance is recorded and logged; the notice's content; the Administrator names the officer; the sign-in link; read-only for other roles; the Reason hint;
    - backups (7): a password is asked first; short or mismatched passwords are refused; the locked file has nothing readable and is logged; restore asks for the password and a wrong one changes nothing; the right one restores and is logged; a plain backup still restores and says so; "Download a backup first" asks for a password too.
  - One more check, written after the fix: field errors come before the tick-box message at set-up.
  - Two-step regression (password first, QR, code, turn off) still passes, and there are no console errors.
- **Independent proof that the file is standard:** a backup downloaded from the app was opened using only the browser's own `crypto.subtle` (PBKDF2, HMAC verify, AES-CTR decrypt), with none of `cipher.js` involved. The check passed, and the 9 teachers came back.
- **Seen on screen:** the set-up screen (link and tick box), the Privacy notice card, the notice pop-up, the backup password pop-up and the restore password pop-up with the wrong-password message, at desktop width. The notice and the backup pop-up were also seen at phone width, with no sideways scrolling.

## Non-goals

- Encrypting the data stored in the browser. That was discussed, and depends on the server decision.
- A per-user consent at first sign-in. The notice is always available, and the set-up acknowledgement covers the school.
- Recovering a forgotten backup password: impossible by design.
