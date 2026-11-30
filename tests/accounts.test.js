/* =====================================================================
   SchedWiseAI — sign-in and account tests  (tests/accounts.test.js)
   ---------------------------------------------------------------------
   Tests for accounts.js: password hashing, the account rules (usernames,
   passwords, roles, the last administrator), teacher links, and who may
   see and has read each notification.

   RUN WITH NODE (from the repository folder, Node 19 or newer):
       node tests/accounts.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html

   Password hashing is asynchronous, so these tests may return a promise.
   They never touch the app's saved data or who is signed in.
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../accounts.js"); }
  const A = window.SchedAccounts;

  // ---------------- tiny test runner (awaits async tests) ----------------
  const tests = [];
  function test(name, fn) { tests.push({ name, fn }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || "assertion failed"); }
  function eq(actual, expected, msg) {
    if (actual !== expected) throw new Error((msg || "values differ") + " — expected " + expected + ", got " + actual);
  }
  function show(line) {
    if (inNode) console.log(line);
    else { const el = document.getElementById("out"); if (el) el.textContent += line + "\n"; else console.log(line); }
  }
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  const text = s => new TextEncoder().encode(s);

  // Two existing accounts made once (hashing takes a moment) and reused.
  let ADMIN, IT;
  async function base() {
    if (!ADMIN) {
      ADMIN = (await A.makeAccount({ name: "Maria Santos", username: "msantos", role: "admin", password: "first-admin-pass" }, [])).account;
      IT = (await A.makeAccount({ name: "Jun Reyes", username: "jreyes", role: "it", password: "it-staff-pass" }, [ADMIN])).account;
    }
    return [ADMIN, IT];
  }

  // ====================================================================
  // 1. HASHING
  // ====================================================================
  test("sha256 matches the standard test vectors", () => {
    eq(hex(A.sha256(text("abc"))), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    eq(hex(A.sha256(text(""))), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    eq(hex(A.sha256(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1", "two blocks");
  });

  test("pbkdf2Sha256 matches the standard test vectors", () => {
    eq(hex(A.pbkdf2Sha256(text("password"), text("salt"), 1, 32)), "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
    eq(hex(A.pbkdf2Sha256(text("password"), text("salt"), 2, 32)), "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43");
    eq(hex(A.pbkdf2Sha256(text("password"), text("salt"), 4096, 32)), "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a");
  });

  test("hashPassword gives the same result with and without the browser's crypto", async () => {
    const salt = "00112233445566778899aabbccddeeff";
    const plain = await A.hashPassword("Pässwörd 1", salt, 1000, { pureJs: true });
    eq(plain, hex(A.pbkdf2Sha256(text("Pässwörd 1"), A.fromHex(salt), 1000, 32)), "the fallback is plain PBKDF2");
    if (typeof crypto !== "undefined" && crypto.subtle) eq(await A.hashPassword("Pässwörd 1", salt, 1000), plain, "Web Crypto gives the same hash");
  });

  // ====================================================================
  // 2. MAKING ACCOUNTS AND CHECKING PASSWORDS
  // ====================================================================
  test("makeAccount stores a salted hash, never the password", async () => {
    const [admin] = await base();
    const r = await A.makeAccount({ name: "Ana Cruz", username: "ACruz", role: "faculty", facultyName: "Ana Cruz", password: "teach-well-2026", mustChangePassword: true }, [admin]);
    assert(r.account, r.error);
    const acc = r.account;
    eq(acc.username, "acruz", "usernames are stored in small letters");
    eq(acc.role, "faculty"); eq(acc.facultyName, "Ana Cruz"); eq(acc.mustChangePassword, true); eq(acc.disabled, false);
    eq(acc.iterations, A.ITERATIONS);
    assert(/^[0-9a-f]{32}$/.test(acc.salt) && /^[0-9a-f]{64}$/.test(acc.hash), "salt and hash are hex");
    assert(!JSON.stringify(acc).includes("teach-well-2026"), "the password itself is not stored");
    const twin = (await A.makeAccount({ name: "Ana Twin", username: "atwin", role: "chair", password: "teach-well-2026" }, [admin, acc])).account;
    assert(twin.salt !== acc.salt && twin.hash !== acc.hash, "the same password gets a different salt and hash");
    eq(twin.facultyName, null, "only Faculty Member accounts are linked to a teacher");
    eq(await A.verifyPassword(acc, "teach-well-2026"), true, "right password");
    eq(await A.verifyPassword(acc, "teach-well-2025"), false, "wrong password");
    eq(await A.verifyPassword(acc, ""), false, "empty password");
  });

  test("withNewPassword replaces the salt and hash", async () => {
    const [admin] = await base();
    const next = await A.withNewPassword(admin, "a-brand-new-pass", true);
    assert(next.salt !== admin.salt && next.hash !== admin.hash, "new salt and hash");
    eq(next.mustChangePassword, true); eq(next.id, admin.id); eq(next.username, admin.username);
    eq(await A.verifyPassword(next, "a-brand-new-pass"), true);
    eq(await A.verifyPassword(next, "first-admin-pass"), false, "the old password no longer works");
  });

  test("makeAccount refuses missing names, unknown roles and unlinked teacher accounts", async () => {
    const [admin] = await base();
    const make = over => A.makeAccount(Object.assign({ name: "Ben Lim", username: "blim", role: "chair", password: "chair-pass-123" }, over), [admin]);
    assert((await make({ name: "  " })).error, "a name is needed");
    assert((await make({ role: "boss" })).error, "unknown role");
    assert((await make({ role: "faculty", facultyName: "" })).error, "a teacher account must name its teacher");
    assert((await make({ username: "MSantos" })).error, "username taken, ignoring capitals");
    assert((await make({ password: "short" })).error, "password too short");
    assert((await make({})).account, "a correct account is made");
  });

  // ====================================================================
  // 3. RULES
  // ====================================================================
  test("usernames: 3 to 32 letters, digits, dots, dashes or underscores, unique ignoring capitals", async () => {
    const [admin] = await base();
    eq(A.checkUsername("ana.cruz_2-b", [admin]), null);
    assert(A.checkUsername("ab", [admin]), "too short");
    assert(A.checkUsername("a".repeat(33), [admin]), "too long");
    assert(A.checkUsername("ana cruz", [admin]), "no spaces");
    assert(A.checkUsername("añ@cruz", [admin]), "no other characters");
    assert(A.checkUsername(" MSANTOS ", [admin]), "already used, ignoring capitals and spaces around");
    eq(A.checkUsername("msantos", [admin], admin.id), null, "an account may keep its own username");
  });

  test("passwords: 8 to 128 characters and not the username", () => {
    eq(A.checkPassword("eight-ch", "ana"), null);
    assert(A.checkPassword("seven-c", "ana"), "too short");
    assert(A.checkPassword("x".repeat(129), "ana"), "too long");
    assert(A.checkPassword("Ana.Cruz1", "ana.cruz1"), "same as the username");
    assert(A.checkPassword("        ", "ana"), "only spaces");
  });

  test("findByUsername ignores capitals and spaces around", async () => {
    const [admin, it] = await base();
    eq(A.findByUsername([admin, it], "  JReyes "), it);
    eq(A.findByUsername([admin, it], "nobody"), null);
  });

  test("there is always an active Administrator, and nobody can lock themselves out", async () => {
    const [admin, it] = await base();
    const list = [admin, it];
    assert(A.checkChange(list, admin.id, admin.id, { kind: "delete" }), "cannot delete your own account");
    assert(A.checkChange(list, admin.id, admin.id, { kind: "disable" }), "cannot turn off your own account");
    assert(A.checkChange(list, admin.id, admin.id, { kind: "role", role: "it" }), "cannot change your own role");
    assert(A.checkChange(list, it.id, admin.id, { kind: "delete" }), "the only Administrator cannot be deleted");
    assert(A.checkChange(list, it.id, admin.id, { kind: "disable" }), "the only Administrator cannot be turned off");
    assert(A.checkChange(list, it.id, admin.id, { kind: "role", role: "chair" }), "the only Administrator keeps the role");
    eq(A.checkChange(list, admin.id, it.id, { kind: "delete" }), null, "another account can be deleted");
    const second = Object.assign({}, admin, { id: "acc-second", username: "admin2", disabled: false });
    eq(A.checkChange([admin, it, second], second.id, admin.id, { kind: "delete" }), null, "with two Administrators one may go");
    const off = Object.assign({}, second, { disabled: true });
    assert(A.checkChange([admin, it, off], off.id, admin.id, { kind: "disable" }), "a turned-off Administrator does not count");
    eq(A.managerCount([admin, it, off]), 2, "active Administrator and IT accounts");
  });

  // ====================================================================
  // 4. TEACHER LINKS AND SAVED ACCOUNTS
  // ====================================================================
  test("teacher accounts are linked by name, ignoring capitals and extra spaces", () => {
    const faculty = [{ id: 3, name: "Ana  Cruz" }, { id: 4, name: "Ben Lim" }];
    eq(A.linkedFaculty({ role: "faculty", facultyName: " ana cruz" }, faculty), faculty[0]);
    eq(A.linkedFaculty({ role: "faculty", facultyName: "Carla Diaz" }, faculty), null, "no teacher with that name");
    eq(A.linkedFaculty({ role: "chair", facultyName: "Ben Lim" }, faculty), null, "only Faculty Member accounts are linked");
  });

  test("renaming a teacher keeps their account linked", () => {
    const accounts = [{ id: "a", role: "faculty", facultyName: "Ana Cruz" }, { id: "b", role: "faculty", facultyName: "Ben Lim" }];
    const next = A.relinkAfterRename(accounts, "ana  cruz", "Ana M. Cruz");
    eq(next[0].facultyName, "Ana M. Cruz"); eq(next[1].facultyName, "Ben Lim");
    eq(accounts[0].facultyName, "Ana Cruz", "the old list is not changed");
  });

  test("damaged saved accounts are dropped, good ones kept", async () => {
    const [admin, it] = await base();
    const kept = A.normalizeAccounts([admin, null, { username: 5 }, Object.assign({}, it, { role: "boss" }), Object.assign({}, it, { hash: "xyz" }), it]);
    eq(kept.length, 2); eq(kept[0].id, admin.id); eq(kept[1].id, it.id);
    eq(A.normalizeAccounts("not a list").length, 0);
    eq(A.normalizeAccounts([admin, admin]).length, 1, "a repeated id is kept once");
  });

  test("a Faculty Member sees schedule news and their own requests, nothing else", () => {
    const list = [
      { id: 1, message: "New schedule generated — no rule conflicts, awaiting approval.", audience: "all" },
      { id: 2, message: "New leave request from Ana Cruz: Mon 7:00-8:30 AM.", facultyId: 3 },
      { id: 3, message: "New leave request from Ben Lim: Tue 7:00-8:30 AM.", facultyId: 4 },
      { id: 4, message: "Uploaded school data from Our-School.xlsx: 2 teachers, 3 subjects, 1 room." },
      { id: 5, message: "Leave Request for Ben Lim was approved.", read: false },   // saved before notifications said who they are for
    ];
    const seen = (role, facultyId) => list.filter(n => A.canSeeNotification(n, role, facultyId)).map(n => n.id).join(",");
    eq(seen("faculty", 3), "1,2", "teacher 3 sees the schedule news and their own request");
    eq(seen("faculty", 4), "1,3", "teacher 4 sees the schedule news and their own request");
    eq(seen("faculty", null), "1", "a Faculty Member account with no linked teacher sees only schedule news");
    for (const role of ["admin", "chair"]) eq(seen(role, null), "1,2,3,4,5", role + " sees every notification");
    eq(seen(null, null), "", "nobody signed in sees nothing");
    eq(A.canSeeNotification(null, "admin", null), false, "a missing notification is not shown");
  });

  test("each person has their own read marks", () => {
    const n = { id: 1, message: "Schedule approved.", audience: "all", readBy: [] };
    assert(A.isUnreadFor(n, "acc-ana") && A.isUnreadFor(n, "acc-admin"), "a new notification is unread for everyone");
    const read = A.markReadFor(n, "acc-ana");
    assert(!A.isUnreadFor(read, "acc-ana"), "read once the teacher reads it");
    assert(A.isUnreadFor(read, "acc-admin"), "still unread for the administrator");
    eq(n.readBy.length, 0, "the original is not changed");
    eq(A.markReadFor(read, "acc-ana"), read, "reading it again changes nothing");
    assert(!A.isUnreadFor({ id: 2, message: "old", read: true }, "acc-ana"), "an old notification marked read stays read");
    assert(A.isUnreadFor({ id: 3, message: "old", read: false }, "acc-ana"), "an old unread notification is unread");
    eq(A.markReadFor({ id: 4, message: "old" }, "acc-ana").readBy.join(), "acc-ana", "an old notification gets its first read mark");
  });

  test("after the school's data is replaced, earlier notifications stay with the staff", () => {
    const before = [
      { id: 1, message: "New schedule generated — no rule conflicts, awaiting approval.", audience: "all", readBy: ["acc-ana"] },
      { id: 2, message: "New leave request from Ana Cruz: Mon 7:00-8:30 AM.", facultyId: 0 },
      { id: 3, message: "Test conflict(s) added: 1. Conflicts now: 1." },
    ];
    const after = before.map(A.forStaffOnly);
    eq(after.filter(n => A.canSeeNotification(n, "faculty", 0)).length, 0, "no teacher sees them (teacher 0 may now be someone else)");
    eq(after.filter(n => A.canSeeNotification(n, "admin", null)).length, 3, "the staff still see all of them");
    eq(after[0].readBy.join(), "acc-ana", "read marks are kept");
    eq(after[1].message, before[1].message, "the message is kept");
    eq(before[1].facultyId, 0, "the old list is not changed");
    eq(after.filter(n => A.canSeeNotification(n, "it", null)).map(n => n.id).join(), "1", "IT staff keep the old schedule news, never the old request");
  });

  // ====================================================================
  // 5. WHAT EACH ROLE MAY SEE AND DO (the permission table)
  // ====================================================================
  test("each role sees only the pages it needs", () => {
    const pages = role => A.PAGES.filter(p => A.canSeePage(role, p)).join(" ");
    eq(pages("admin"), "dashboard faculty workload subjects schedules history rooms departments conflicts reports accounts settings");
    eq(pages("chair"), "dashboard faculty workload subjects schedules history rooms conflicts reports settings");
    eq(pages("faculty"), "dashboard schedules settings");
    eq(pages("it"), "dashboard accounts settings");
    eq(pages(null), "", "nobody signed in sees no page");
    eq(A.canSeePage("admin", "no-such-page"), false, "an unknown page is never shown");
  });

  test("each role may do only what it needs", () => {
    const who = action => A.ROLE_KEYS.filter(r => A.can(r, action)).join(" ");
    eq(who("editSchedule"), "admin chair", "generate, update and edit the schedule");
    eq(who("approveSchedule"), "admin chair");
    eq(who("decideRequests"), "admin chair", "IT staff do not decide teachers' requests");
    eq(who("seeRequestNotices"), "admin chair", "notices about teachers' requests");
    eq(who("seeWholeTimetable"), "admin chair", "a Faculty Member sees only their own classes");
    eq(who("search"), "admin chair faculty");
    eq(who("uploadData"), "admin it");
    eq(who("backup"), "admin it");
    eq(who("testingTools"), "admin it");
    eq(who("makeTestConflicts"), "admin", "breaking the schedule on purpose: only for those who see Conflict Detection");
    eq(who("resetData"), "admin it");
    eq(who("manageAccounts"), "admin it");
    eq(who("manageAdmins"), "admin");
    eq(who("viewSecurityLog"), "admin it", "the security log is for the Administrator and IT staff");
    eq(who("editPrivacyNotice"), "admin", "only the Administrator names the school's Data Protection Officer");
    eq(A.can("admin", "no-such-action"), false, "an unknown action is never allowed");
    eq(A.can(undefined, "search"), false, "nobody signed in may do nothing");
  });

  test("only an Administrator can create, change or remove an Administrator account", async () => {
    const [admin, it] = await base();
    const admin2 = Object.assign({}, admin, { id: "acc-admin2", username: "admin2" });
    const chair = Object.assign({}, it, { id: "acc-chair", username: "chair1", role: "chair" });
    const list = [admin, admin2, it, chair];
    for (const kind of ["edit", "password", "disable", "delete"]) assert(A.checkChange(list, it.id, admin.id, { kind }), "IT staff cannot " + kind + " an Administrator account");
    assert(A.checkChange(list, it.id, admin.id, { kind: "role", role: "chair" }), "IT staff cannot change an Administrator's role");
    assert(A.checkChange(list, it.id, chair.id, { kind: "role", role: "admin" }), "IT staff cannot make someone an Administrator");
    eq(A.checkChange(list, it.id, chair.id, { kind: "role", role: "faculty" }), null, "IT staff can change other roles");
    eq(A.checkChange(list, it.id, chair.id, { kind: "password" }), null, "IT staff can reset other passwords");
    eq(A.checkChange(list, admin.id, admin2.id, { kind: "password" }), null, "an Administrator can reset another Administrator's password");
    eq(A.checkChange(list, admin.id, chair.id, { kind: "role", role: "admin" }), null, "an Administrator can make someone an Administrator");
    assert(A.checkChange(list, chair.id, it.id, { kind: "password" }), "a Department Chair does not manage accounts");
    eq(A.canGiveRole("it", "admin"), false); eq(A.canGiveRole("it", "chair"), true);
    eq(A.canGiveRole("admin", "admin"), true); eq(A.canGiveRole("chair", "faculty"), false);
    eq(A.canManageAccount("it", "admin"), false); eq(A.canManageAccount("it", "faculty"), true);
    eq(A.canManageAccount("admin", "admin"), true); eq(A.canManageAccount("faculty", "faculty"), false);
  });

  test("IT staff see schedule news and data notices, never a teacher's request", () => {
    const list = [
      { id: 1, message: "New schedule generated — no rule conflicts, awaiting approval.", audience: "all", readBy: [] },
      { id: 2, message: "New leave request from Ana Cruz: Mon 7:00-8:30 AM.", facultyId: 3, readBy: [] },
      { id: 3, message: "Uploaded school data from Our-School.xlsx: 2 teachers, 3 subjects, 1 room.", readBy: [] },
      { id: 4, message: "Leave Request for Ben Lim was approved.", read: false },   // saved before notices said who they are for
      A.forStaffOnly({ id: 5, message: "Leave Request for Ana Cruz was approved.", facultyId: 3, readBy: [] }),   // after the data was replaced
    ];
    const seen = role => list.filter(n => A.canSeeNotification(n, role, null)).map(n => n.id).join(",");
    eq(seen("it"), "1,3", "IT staff: the schedule news and the upload only");
    eq(seen("admin"), "1,2,3,4,5"); eq(seen("chair"), "1,2,3,4,5");
  });

  // ====================================================================
  // 6. SECURITY: two-step codes, the sign-in lockout and the security log
  // ====================================================================
  test("SHA-1 and HMAC-SHA1 match the standard test values", () => {
    eq(hex(A.sha1(text(""))), "da39a3ee5e6b4b0d3255bfef95601890afd80709");
    eq(hex(A.sha1(text("abc"))), "a9993e364706816aba3e25717850c26c9cd0d89d");
    eq(hex(A.sha1(text("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))), "84983e441c3bd26ebaae4aa1f95129e5e54670f1", "two blocks");
    eq(hex(A.hmacSha1(new Uint8Array(20).fill(0x0b), text("Hi There"))), "b617318655057264e28bc0b6fb378c8ef146be00", "RFC 2202 case 1");
    eq(hex(A.hmacSha1(text("Jefe"), text("what do ya want for nothing?"))), "effcdf6ae5eb2fa2d27416d5f184df9c259a7c79", "RFC 2202 case 2");
    eq(hex(A.hmacSha1(new Uint8Array(80).fill(0xaa), text("Test Using Larger Than Block-Size Key - Hash Key First"))),
      "aa4ae5e15272d00e95705637ce8a3b55ed402112", "RFC 2202 case 6: a key longer than a block");
  });

  test("base32 matches the standard examples and reads keys typed with spaces", () => {
    eq(A.base32Encode(text("")), ""); eq(A.base32Encode(text("f")), "MY"); eq(A.base32Encode(text("fo")), "MZXQ");
    eq(A.base32Encode(text("foobar")), "MZXW6YTBOI", "RFC 4648 example, without the = padding");
    eq(hex(A.base32Decode("mzxw 6ytb oi")), hex(text("foobar")), "small letters and spaces are fine");
    eq(hex(A.base32Decode("MZXW6YTBOI======")), hex(text("foobar")), "padding is ignored");
    eq(A.base32Decode("MZ1W"), null, "1 is not a base32 letter");
  });

  test("the six-digit codes match the published TOTP test values (RFC 6238)", () => {
    const seed = text("12345678901234567890");
    const at = (seconds, digits) => A.hotp(seed, Math.floor(seconds / 30), digits);
    eq(at(59, 8), "94287082"); eq(at(1111111109, 8), "07081804"); eq(at(1111111111, 8), "14050471");
    eq(at(1234567890, 8), "89005924"); eq(at(2000000000, 8), "69279037"); eq(at(20000000000, 8), "65353130");
    eq(A.totpCode(A.base32Encode(seed), 59000), "287082", "the six digits an authenticator app shows");
  });

  test("a code is accepted within 30 seconds of the clock, and only once", () => {
    const secret = A.base32Encode(text("12345678901234567890")), now = 1111111111000;
    const code = A.totpCode(secret, now);
    const r = A.checkTotp(secret, code, now, null);
    eq(r.ok, true, "the current code"); eq(r.step, 37037037);
    eq(A.checkTotp(secret, A.totpCode(secret, now - 30000), now, null).ok, true, "the code from 30 seconds ago (a slow clock)");
    eq(A.checkTotp(secret, A.totpCode(secret, now + 30000), now, null).ok, true, "the code 30 seconds ahead (a fast clock)");
    eq(A.checkTotp(secret, A.totpCode(secret, now - 90000), now, null).ok, false, "too old");
    eq(A.checkTotp(secret, code, now, 37037037).ok, false, "a code already used cannot be used again");
    eq(A.checkTotp(secret, code.slice(0, 3) + " " + code.slice(3), now, null).ok, true, "a space in the middle is fine");
    eq(A.checkTotp(secret, "12a456", now, null).ok, false); eq(A.checkTotp(secret, "12345", now, null).ok, false);
    const s1 = A.newTotpSecret(), s2 = A.newTotpSecret();
    assert(/^[A-Z2-7]{32}$/.test(s1) && s1 !== s2, "a new random 32-letter key each time");
    eq(A.otpauthUri("JBSWY3DPEHPK3PXP", "msantos"),
      "otpauth://totp/SchedWiseAI:msantos?secret=JBSWY3DPEHPK3PXP&issuer=SchedWiseAI&algorithm=SHA1&digits=6&period=30");
  });

  test("five wrong attempts lock a username for five minutes", () => {
    const now = 1000000;
    let g = {};
    for (let k = 1; k <= 4; k++) { const r = A.afterFailedSignIn(g, "MSantos", now); g = r.guard; eq(r.locked, false, "attempt " + k); }
    eq(A.signInStatus(g, " msantos ", now).failures, 4, "capitals and spaces do not matter");
    eq(A.signInStatus(g, "msantos", now).waitMs, 0, "not locked yet");
    const fifth = A.afterFailedSignIn(g, "msantos", now);
    eq(fifth.locked, true, "the fifth wrong attempt locks it");
    eq(A.signInStatus(fifth.guard, "msantos", now + 1000).waitMs, 299000, "for five minutes");
    eq(A.signInStatus(fifth.guard, "jreyes", now).waitMs, 0, "other usernames are not affected");
    const later = now + 300000;
    eq(A.signInStatus(fifth.guard, "msantos", later).waitMs, 0, "free again after five minutes");
    eq(A.afterFailedSignIn(fifth.guard, "msantos", later).locked, false, "and the count starts again");
    const cleared = A.afterSignIn(g, "msantos");
    eq(A.signInStatus(cleared, "msantos", now).failures, 0, "a successful sign-in clears the count");
    const unknown = A.afterFailedSignIn({}, "nobody-has-this-name", now).guard;
    eq(A.signInStatus(unknown, "nobody-has-this-name", now).failures, 1, "unknown usernames count too (nothing is revealed)");
  });

  test("the lockout record keeps no typed text, and old records are dropped", () => {
    const now = 1000000, day = 24 * 3600 * 1000;
    const g = A.afterFailedSignIn({}, "My-Secret-Pass9", now).guard;   // a password typed into the username box
    assert(!JSON.stringify(g).toLowerCase().includes("my-secret-pass9"), "only a scrambled form of the username is kept");
    eq(A.signInStatus(g, "my-secret-pass9", now).failures, 1, "and it still counts");
    const next = A.afterFailedSignIn(g, "jreyes", now + day + 1).guard;
    eq(Object.keys(next).length, 1, "a record with no lock and no wrong attempt for a day is dropped");
    eq(A.signInStatus(next, "jreyes", now + day + 1).failures, 1);
    const locked = [1, 2, 3, 4, 5].reduce(x => A.afterFailedSignIn(x, "msantos", now).guard, {});
    eq(A.signInStatus(A.afterFailedSignIn(locked, "jreyes", now + 1000).guard, "msantos", now + 1000).waitMs, 299000, "a lock in force is kept");
  });

  test("the security log keeps the newest 500 entries, newest first", () => {
    let log = [];
    for (let i = 0; i < 505; i++) log = A.addSecurityEvent(log, { kind: "Sign-in", who: "user" + i, detail: "" }, 1700000000000 + i * 1000);
    eq(log.length, 500); eq(log[0].who, "user504", "newest first"); eq(log[499].who, "user5", "the oldest are dropped");
    eq(new Set(log.map(e => e.id)).size, 500, "every entry has its own id");
    eq(log[0].at, new Date(1700000000000 + 504000).toISOString()); eq(log[0].kind, "Sign-in");
  });

  test("saved accounts keep their two-step settings, and a damaged key drops the account", async () => {
    const [admin] = await base();
    const on = Object.assign({}, admin, { totpSecret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP", totpLastStep: 37037037, twoStepSince: "2026-11-29T08:00:00.000Z" });
    const kept = A.normalizeAccounts([on])[0];
    eq(kept.totpSecret, on.totpSecret); eq(kept.totpLastStep, 37037037); eq(kept.twoStepSince, on.twoStepSince);
    eq(A.normalizeAccounts([admin])[0].totpSecret, null, "two-step is off unless set");
    eq(A.normalizeAccounts([Object.assign({}, on, { totpSecret: "not a key!" })]).length, 0, "a damaged key is not quietly ignored");
  });

  // ---------------- accounts made for teachers (with the workbook, or all at once) ----------------
  const teacher = (id, name, idNumber) => Object.assign({ id, name }, idNumber ? { idNumber } : {});
  const acc = (username, role, name, facultyName, more) => Object.assign({ id: "acc-" + username, username, name, role, facultyName: facultyName || null, disabled: false }, more || {});

  test("a username from an ID number: small letters, spaces and slashes as dashes; none when it cannot be one", () => {
    [["2023-0145", "2023-0145"], ["WCC/19 001", "wcc-19-001"], ["Ñ-77", "n-77"], ["a_b.c", "a_b.c"], ["7", ""], ["12", ""], ["", ""], ["x".repeat(40), ""]]
      .forEach(([id, want]) => eq(A.usernameFromId(id), want, JSON.stringify(id)));
    eq(A.usernameFromId(null), ""); eq(A.usernameFromId(undefined), "");
  });

  test("a username from a name: first letter and last name, without titles, accents or letters after the name", () => {
    [["Maria Santos", "msantos"], ["Dr. Maria Santos", "msantos"], ["Engr. Jose P. Rizal Jr.", "jrizal"], ["Santos, Maria", "msantos"], ["Dela Cruz, Juan Miguel", "jdelacruz"],
     ["Juan Cruz, PhD", "jcruz"], ["Juan Cruz, MBA, LPT", "jcruz"], ["José Peña", "jpena"], ["Maria Reyes-Cruz", "mreyescruz"], ["Ma. Teresa O'Neill", "moneill"], ["Madonna", "madonna"],
     ["Li", "li"], ["  anna   lim ", "alim"], ["Dr.", "dr"], ["王小明", "teacher"], ["", "teacher"]]
      .forEach(([name, want]) => eq(A.usernameFromName(name), want, JSON.stringify(name)));
  });

  test("a teacher's username: the ID number, else the name; a number is added when it is taken or too short", () => {
    const taken = new Set(["msantos", "2023-0145"]);
    eq(A.teacherUsername(teacher(1, "Ana Lim", "2024-0001"), taken), "2024-0001");
    eq(A.teacherUsername(teacher(2, "Maria Santos", "2023-0145"), taken), "msantos2", "the ID number and the name are taken");
    taken.add("msantos2");
    eq(A.teacherUsername(teacher(3, "Mark Santos"), taken), "msantos3");
    eq(A.teacherUsername(teacher(4, "Li"), taken), "li2", "two letters are too few for a username");
    eq(A.teacherUsername(teacher(5, "Ben Uy", "7"), taken), "buy", "the ID number is too short for a username");
    const long = A.teacherUsername(teacher(6, "X " + "y".repeat(60)), taken);
    eq(A.checkUsername(long, []), null, long); assert(long.length <= 32, long);
    eq(taken.size, 3, "the set is not changed");
  });

  test("who needs an account: not those who have one (turned off too), nor those who sign in with another role", () => {
    const faculty = [teacher(1, "Ana Cruz"), teacher(2, "Ben Uy"), teacher(3, "Cara Diaz"), teacher(4, "Dan Yu")];
    const accounts = [acc("acruz", "faculty", "Ana Cruz", "ANA  cruz"), acc("buy", "faculty", "Ben Uy", "Ben Uy", { disabled: true }), acc("chair", "chair", "cara diaz"), acc("admin", "admin", "Someone Else")];
    const p = A.teacherAccountPlan(faculty, accounts);
    eq(p.need.map(t => t.name).join(), "Dan Yu"); eq(p.linked.map(t => t.name).join(), "Ana Cruz,Ben Uy");
    eq(p.otherRole.map(x => x.teacher.name + ":" + x.role).join(), "Cara Diaz:chair");
    eq(A.teacherAccountPlan([], accounts).need.length, 0);
    // A teacher who has both: the Faculty Member account counts.
    eq(A.teacherAccountPlan([teacher(3, "Cara Diaz")], accounts.concat(acc("cdiaz", "faculty", "Cara Diaz", "Cara Diaz"))).linked.length, 1);
  });

  test("a changed name with the same ID number is followed only when the names share a word", () => {
    const before = [teacher(1, "Maria Reyes", "2023-01"), teacher(2, "Juan Cruz", "2023-02"), teacher(3, "Ana Lim", "2023-03"), teacher(4, "Ben Uy"), teacher(5, "Jo Go", "2023-05")];
    const after = [teacher(0, "Maria Reyes-Cruz", " 2023-01 "), teacher(1, "Dina Go", "2023-02"), teacher(2, "Ana Lim-Uy", "2023-03"), teacher(3, "Benjamin Uy"), teacher(4, "JO  GO", "2023-05")];
    const r = A.renamesByIdNumber(before, after);
    eq(JSON.stringify(r.follow), JSON.stringify([{ from: "Maria Reyes", to: "Maria Reyes-Cruz" }, { from: "Ana Lim", to: "Ana Lim-Uy" }]));
    eq(JSON.stringify(r.differ), JSON.stringify([{ idNumber: "2023-02", from: "Juan Cruz", to: "Dina Go" }]));
    // Rows shifted by one in the file: every old name is still there, so nothing is followed, even with a first name in common.
    const maria = k => "Maria " + ["Santos", "Reyes", "Cruz", "Lim"][k];
    const shifted = A.renamesByIdNumber([0, 1, 2, 3].map(k => teacher(k, maria(k), "10" + k)), [0, 1, 2, 3].map(k => teacher(k, maria(k), "10" + (k + 1) % 4)));
    eq(shifted.follow.length, 0, JSON.stringify(shifted.follow)); eq(shifted.differ.length, 4);
    const same = A.renamesByIdNumber(before, before); eq(same.follow.length + same.differ.length, 0);
    const none = A.renamesByIdNumber([teacher(1, "A B")], [teacher(1, "C D")]); eq(none.follow.length + none.differ.length, 0, "no ID numbers");
  });

  test("a name is not followed onto a teacher who is already in the list under that name", () => {
    // "Maria Reyes" is still in the list; another row has that old ID number and a similar name.
    const r = A.renamesByIdNumber([teacher(1, "Maria Reyes", "1001"), teacher(2, "Maria Cruz", "1002")], [teacher(1, "Maria Reyes", "1009"), teacher(2, "Maria Cruz", "1001")]);
    eq(r.follow.length, 0, JSON.stringify(r)); eq(r.differ.length, 1);
  });

  test("what an upload means for the accounts: who gets one, who keeps one, whose account follows, and who is in the file no more", () => {
    const before = [teacher(1, "Maria Reyes", "01"), teacher(2, "Juan Cruz", "02"), teacher(3, "Ana Lim", "03"), teacher(4, "Ben Uy", "04"), teacher(5, "No Account", "05")];
    const after = [teacher(0, "Maria Reyes-Cruz", "01"), teacher(1, "Dina Go", "02"), teacher(2, "Ana Lim", "03"), teacher(3, "Cara Chair"), teacher(4, "No Account-Uy", "05")];
    const accounts = [acc("a1", "faculty", "Maria Reyes", "Maria Reyes"), acc("a2", "faculty", "Juan Cruz", "Juan Cruz"), acc("a3", "faculty", "Ana Lim", "Ana Lim"), acc("a4", "faculty", "Ben Uy", "Ben Uy"),
      acc("a6", "faculty", "Long Gone", "Long Gone", { disabled: true }), acc("ch", "chair", "Cara Chair")];
    const p = A.uploadAccountsPlan(before, after, accounts);
    eq(p.need.map(t => t.name).join(), "Dina Go,No Account-Uy"); eq(p.linked.map(t => t.name).join(), "Maria Reyes-Cruz,Ana Lim"); eq(p.otherRole.length, 1);
    eq(JSON.stringify(p.follow), JSON.stringify([{ from: "Maria Reyes", to: "Maria Reyes-Cruz" }]), "only names that have an account");
    eq(JSON.stringify(p.differ), JSON.stringify([{ idNumber: "02", from: "Juan Cruz", to: "Dina Go" }]));
    eq(p.gone.map(a => a.username).join(), "a2,a4", "turned-off accounts are not mentioned");
    eq(accounts[0].facultyName, "Maria Reyes", "the list given is not changed");
  });

  test("relinking can also carry the person's own name, when it was the teacher's", () => {
    const accounts = [acc("mreyes", "faculty", "Maria Reyes", "Maria Reyes"), acc("x", "faculty", "Nickname", "Maria Reyes"), acc("chair", "chair", "Maria Reyes")];
    const plain = A.relinkAfterRename(accounts, "Maria Reyes", "Maria Reyes-Cruz");
    eq(plain.map(a => a.facultyName + "/" + a.name).join(), "Maria Reyes-Cruz/Maria Reyes,Maria Reyes-Cruz/Nickname,null/Maria Reyes", "as before");
    const both = A.relinkAfterRename(accounts, "Maria Reyes", "Maria Reyes-Cruz", { personToo: true });
    eq(both.map(a => a.facultyName + "/" + a.name).join(), "Maria Reyes-Cruz/Maria Reyes-Cruz,Maria Reyes-Cruz/Nickname,null/Maria Reyes");
    eq(accounts[0].name, "Maria Reyes", "the list given is not changed");
  });

  test("a temporary password: three groups of four, only easily read letters and digits, each from the random source", () => {
    const abc = "abcdefghjkmnpqrstuvwxyz23456789";
    let asked = 0; const counting = n => { eq(n, abc.length); return asked++ % n; };
    const p = A.newTempPassword(counting);
    eq(p, "abcd-efgh-jkmn"); eq(asked, 12);
    eq(A.checkPassword(p, "msantos"), null);
    assert(!/[01ilo]/.test(abc), "no letters that look alike");
  });

  // ---------------- run ----------------
  (async () => {
    show("\nAccounts tests");
    let passed = 0, failed = 0; const t0 = Date.now();
    for (const t of tests) {
      const t1 = Date.now();
      try { await t.fn(); passed++; show("  ok   " + t.name + "  (" + (Date.now() - t1) + " ms)"); }
      catch (e) { failed++; show("  FAIL " + t.name + "\n         " + e.message); }
    }
    show("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
    window.__accountsTestResult = { passed, failed };
    if (inNode) process.exit(failed ? 1 : 0);
  })();
})();
