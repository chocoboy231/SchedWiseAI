/* =====================================================================
   SchedWiseAI — sign-in and account tests  (tests/accounts.test.js)
   ---------------------------------------------------------------------
   Tests for accounts.js: password hashing, the account rules (usernames,
   passwords, roles, the last administrator), teacher links, who may see
   and has read each notification, and departments.js: for every department,
   what its chair gets and may change, and what they cannot reach.

   RUN WITH NODE (from the repository folder, Node 19 or newer):
       node tests/accounts.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html

   Password hashing is asynchronous, so these tests may return a promise.
   They never touch the app's saved data or who is signed in.
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../engine.js"); require("../accounts.js"); require("../departments.js"); require("./ten-departments.js"); }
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
  let ADMIN, TEACHER;
  async function base() {
    if (!ADMIN) {
      ADMIN = (await A.makeAccount({ name: "Maria Santos", username: "msantos", role: "admin", password: "first-admin-pass" }, [])).account;
      TEACHER = (await A.makeAccount({ name: "Jun Reyes", username: "jreyes", role: "faculty", facultyName: "Jun Reyes", password: "teacher-pass-12" }, [ADMIN])).account;
    }
    return [ADMIN, TEACHER];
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

  test("a Dean's or Program Chair's name in parts (panel item 1): built First Middle Last; others keep one whole name", async () => {
    const [admin] = await base();
    const make = over => A.makeAccount(Object.assign({ username: "2026-0101", role: "dean", department: "d1", password: "dean-pass-1234" }, over), [admin]);
    const dean = (await make({ name: "ignored", lastName: " Dela  Cruz ", firstName: "Ana", middleName: "Lopez" })).account;
    eq([dean.name, dean.lastName, dean.firstName, dean.middleName].join("|"), "Ana Lopez Dela Cruz|Dela Cruz|Ana|Lopez");
    eq("middleName" in (await make({ lastName: "Ramos", firstName: "Jose", middleName: " " })).account, false, "an empty middle name is left out");
    eq((await make({ lastName: "", firstName: "Ana" })).error, "Enter the person's last name.");
    eq((await make({ lastName: "Cruz", firstName: "" , middleName: "L" })).error, "Enter the person's first name.");
    eq((await make({ lastName: "x".repeat(60), firstName: "y".repeat(30) })).error, "The name can have at most 80 characters.");
    const whole = (await make({ name: "Maria Santos" })).account;
    eq([whole.name, "lastName" in whole].join(), "Maria Santos,false", "an account named in one piece, as before");
    const admin2 = (await A.makeAccount({ name: "Ben Lim", lastName: "Lim", firstName: "Ben", username: "blim", role: "admin", password: "admin-pass-1234" }, [admin])).account;
    eq([admin2.name, "lastName" in admin2].join(), "Ben Lim,false", "a Super Admin keeps one Full name");
    const [kept] = A.normalizeAccounts([dean]);
    eq([kept.lastName, kept.firstName, kept.middleName].join("|"), "Dela Cruz|Ana|Lopez", "the parts survive a reload");
    eq("lastName" in A.normalizeAccounts([Object.assign({}, dean, { role: "admin" })])[0], false, "only a Dean or Program Chair keeps parts");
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
    const [admin, teacher] = await base();
    eq(A.findByUsername([admin, teacher], "  JReyes "), teacher);
    eq(A.findByUsername([admin, teacher], "nobody"), null);
  });

  test("there is always an active Administrator, and nobody can lock themselves out", async () => {
    const [admin, teacher] = await base();
    const off = Object.assign({}, admin, { id: "acc-second", username: "admin2", disabled: true });
    const list = [admin, teacher, off];
    assert(A.checkChange(list, admin.id, admin.id, { kind: "delete" }), "cannot delete your own account");
    assert(A.checkChange(list, admin.id, admin.id, { kind: "disable" }), "cannot turn off your own account");
    assert(A.checkChange(list, admin.id, admin.id, { kind: "role", role: "dean" }), "cannot change your own role");
    const last = "SchedWiseAI needs at least one active Super Admin account. Add or turn on another Super Admin first.";
    for (const change of [{ kind: "delete" }, { kind: "disable" }, { kind: "role", role: "chair" }])
      eq(A.checkChange(list, off.id, admin.id, change), last, "the only active Administrator (a turned-off one does not count): " + change.kind);
    eq(A.checkChange(list, admin.id, teacher.id, { kind: "delete" }), null, "another account can be deleted");
    const second = Object.assign({}, off, { disabled: false });
    eq(A.checkChange([admin, teacher, second], second.id, admin.id, { kind: "delete" }), null, "with two Administrators one may go");
    eq(A.managerCount([admin, teacher, off]), 1, "only the active Super Admins manage accounts");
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

  // The Accounts page's search and filters (filterAccounts). Made-up people, numbers and departments.
  const FILTER_DEPTS = [{ id: "it", name: "Information Technology" }, { id: "nursing", name: "Nursing" }];
  const FILTER_TEACHERS = [{ id: 3, name: "Ana Cruz", idNumber: "90000101" }, { id: 4, name: "Ben Lim", idNumber: "90000102" }];
  const FILTER_LIST = [
    { id: "a1", name: "Maria Santos", username: "msantos", role: "admin" },
    { id: "a2", name: "Jun Reyes", username: "jreyes", role: "it", twoStep: true },        // of the removed IT role, kept until a Super Admin changes it
    { id: "a3", name: "Dina Dean", username: "90000201", role: "dean", department: "nursing" },
    { id: "a4", name: "Carl Chair", username: "90000202", role: "chair", department: "it", mustChangePassword: true },
    { id: "a5", name: "Old Chair", username: "90000203", role: "chair", department: null, disabled: true, mustChangePassword: true },
    { id: "a6", name: "Ana Cruz", username: "90000101", role: "faculty", facultyName: "Ana Cruz", mustChangePassword: true },
    { id: "a7", name: "Ben Lim", username: "blim", role: "faculty", facultyName: "Ben Lim", twoStep: true },
    { id: "a8", name: "Gone Teacher", username: "gone", role: "faculty", facultyName: "Gone Teacher", disabled: true },
    { id: "a9", name: "Lost Dean", username: "90000204", role: "dean", department: "law" },   // a department no longer in the list
  ];
  const shownFor = filter => A.filterAccounts(FILTER_LIST, filter, { faculty: FILTER_TEACHERS, departments: FILTER_DEPTS }).map(a => a.name).join(", ");
  const EVERYONE = "Ana Cruz, Ben Lim, Carl Chair, Dina Dean, Gone Teacher, Jun Reyes, Lost Dean, Maria Santos, Old Chair";

  test("filterAccounts with no filter lists everyone, by name", () => {
    eq(shownFor({}), EVERYONE); eq(shownFor(null), EVERYONE); eq(shownFor({ text: "", role: "", department: "", status: "" }), EVERYONE, "empty means any");
    eq(shownFor({ text: "   ", role: null }), EVERYONE, "spaces only, or null, is no filter");
    eq(FILTER_LIST[0].name, "Maria Santos", "the list itself is not sorted");
    eq(A.filterAccounts([{ name: "Same", username: "b", role: "admin" }, { name: "Same", username: "a", role: "admin" }], {}, {}).map(a => a.username).join(), "a,b", "the same name: by username");
  });

  test("filterAccounts: the role filter", () => {
    eq(shownFor({ role: "dean" }), "Dina Dean, Lost Dean");
    eq(shownFor({ role: "chair" }), "Carl Chair, Old Chair", "the Program Chairs only");
    eq(shownFor({ role: "faculty" }), "Ana Cruz, Ben Lim, Gone Teacher");
    eq(shownFor({ role: "admin" }), "Maria Santos");
    eq(shownFor({ role: "it" }), "", "the removed IT role is no filter: such an account shows under any role");
  });

  test("filterAccounts: the department is a Dean's or Program Chair's; none is a missing or removed one", () => {
    eq(shownFor({ department: "nursing" }), "Dina Dean");
    eq(shownFor({ department: "it" }), "Carl Chair", "not Jun Reyes, and not teachers (their accounts have no department)");
    eq(shownFor({ department: "none" }), "Lost Dean, Old Chair", "the page says No department for both");
  });

  test("filterAccounts: the status filter says what the Status column says", () => {
    eq(shownFor({ status: "active" }), "Ben Lim, Dina Dean, Jun Reyes, Lost Dean, Maria Santos");
    eq(shownFor({ status: "password" }), "Ana Cruz, Carl Chair", "a turned-off account is Turned off, even when its password is not chosen yet");
    eq(shownFor({ status: "off" }), "Gone Teacher, Old Chair");
    eq(shownFor({ status: "twoStep" }), "Ben Lim, Jun Reyes");
    eq(shownFor({ status: "notLinked" }), "Gone Teacher", "only a Faculty Member account can be not linked");
  });

  test("filterAccounts: the search finds a name, username, ID number or department, in any capitals", () => {
    eq(shownFor({ text: "  NURS " }), "Dina Dean", "a Dean's department");
    eq(shownFor({ text: "information" }), "Carl Chair", "not Jun Reyes: only a Dean's or Program Chair's account has a department");
    eq(shownFor({ text: "9000010" }), "Ana Cruz, Ben Lim", "Ben Lim's username is blim: found by the teacher's ID number");
    eq(shownFor({ text: "blim" }), "Ben Lim");
    eq(shownFor({ text: "zzz" }), "");
  });

  test("filterAccounts: the filters work together, and with the search", () => {
    eq(shownFor({ text: "chair", role: "chair" }), "Carl Chair, Old Chair");
    eq(shownFor({ text: "chair", status: "off" }), "Old Chair");
    eq(shownFor({ role: "faculty", status: "twoStep" }), "Ben Lim");
    eq(shownFor({ role: "dean", department: "none" }), "Lost Dean");
    eq(shownFor({ role: "faculty", department: "it" }), "");
    eq(shownFor({ text: "dean", role: "chair", department: "nursing", status: "active" }), "");
  });

  test("filterAccounts: a value it does not know matches nothing", () => {
    for (const filter of [{ role: "registrar" }, { role: "Dean" }, { role: "constructor" }, { role: 5 }, { department: "law" }, { department: "None" },
      { department: "__proto__" }, { status: "busy" }, { status: "toString" }, { status: ["off"] }])
      eq(shownFor(filter), "", JSON.stringify(filter));
  });

  test("damaged saved accounts are dropped, good ones kept", async () => {
    const [admin, teacher] = await base();
    const kept = A.normalizeAccounts([admin, null, { username: 5 }, Object.assign({}, teacher, { role: "boss" }), Object.assign({}, teacher, { role: "it" }),
      Object.assign({}, teacher, { hash: "xyz" }), teacher]);
    eq(kept.length, 2); eq(kept[0].id, admin.id); eq(kept[1].id, teacher.id);
    eq(A.normalizeAccounts("not a list").length, 0);
    eq(A.normalizeAccounts([admin, admin]).length, 1, "a repeated id is kept once");
  });

  test("a Faculty Member sees schedule news and their own notices, nothing else", () => {
    const list = [
      { id: 1, message: "New schedule generated — no rule conflicts, awaiting approval.", audience: "all" },
      { id: 2, message: "Schedule change for Ana Cruz: IT101 · BSIT-1A moved to Mon 7:00-8:30 AM.", facultyId: 3 },
      { id: 3, message: "Schedule change for Ben Lim: IT102 · BSIT-1B moved to Tue 7:00-8:30 AM.", facultyId: 4 },
      { id: 4, message: "Uploaded school data from Our-School.xlsx: 2 teachers, 3 subjects, 1 room." },
      { id: 5, message: "Leave Request for Ben Lim was approved.", read: false },   // saved before notifications said who they are for
    ];
    const seen = (role, facultyId) => list.filter(n => A.canSeeNotification(n, role, facultyId)).map(n => n.id).join(",");
    eq(seen("faculty", 3), "1,2", "teacher 3 sees the schedule news and their own notice");
    eq(seen("faculty", 4), "1,3", "teacher 4 sees the schedule news and their own notice");
    eq(seen("faculty", null), "1", "a Faculty Member account with no linked teacher sees only schedule news");
    for (const role of ["admin", "dean", "chair"]) eq(seen(role, null), "1,2,3,4,5", role + " sees every notification");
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
  });

  // ====================================================================
  // 5. WHAT EACH ROLE MAY SEE AND DO (the permission table)
  // ====================================================================
  test("each role sees only the pages it needs", () => {
    const pages = role => A.PAGES.filter(p => A.canSeePage(role, p)).join(" ");
    eq(pages("admin"), "dashboard faculty subjects schedules rooms departments conflicts reports accounts settings", "no Workload or History page: the load bars are on Faculty, the history a window");
    eq(pages("chair"), "dashboard faculty subjects schedules rooms departments conflicts reports settings", "Departments shows a Dean or Program Chair only their own subject areas");
    eq(pages("dean"), pages("chair"), "a Dean sees the pages a Program Chair sees");
    eq(pages("faculty"), "dashboard settings", "a teacher's schedule opens from the Overview (My Full Schedule), not a page");
    eq(pages("it"), "", "the IT Professional/Staff role was removed (2026-12-13)");
    eq(pages(null), "", "nobody signed in sees no page");
    eq(A.canSeePage("admin", "no-such-page"), false, "an unknown page is never shown");
  });

  test("the history window and GA Convergence are the Super Admin's", () => {
    const who = action => A.ROLE_KEYS.filter(r => A.can(r, action)).join(" ");
    eq(who("viewHistory"), "admin", "the saved versions are whole-school");
    eq(who("seeConvergence"), "admin", "not a Faculty Member's, nor a Dean's or Program Chair's");
  });

  test("the roles are called Super Admin, Dean and Program Chair", () => {
    eq(JSON.stringify(A.ROLE_KEYS.map(A.roleLabel)), JSON.stringify(["Super Admin", "Dean", "Program Chair", "Faculty Member"]));
    eq(A.roleLabel("it"), "IT Professional/Staff (removed)", "an account of the removed role still says what it was");
    eq(A.ROLE_LABELS.admin, "Super Admin"); eq(A.ROLE_LABELS.dean, "Dean"); eq(A.ROLE_LABELS.chair, "Program Chair", "the stored key of the older Dean/Program Head accounts");
    eq(A.roleLabel("nobody"), "nobody", "an unknown role is shown as it is");
  });

  test("how many of each role, in words: 1 Dean and 2 Program Chairs", () => {
    eq(A.roleCount(["chair", "dean", "chair"]), "1 Dean and 2 Program Chairs", "in the table's order");
    eq(A.roleCount(["chair"]), "1 Program Chair"); eq(A.roleCount(["dean", "dean"]), "2 Deans");
    eq(A.roleCount(["it", "admin", "faculty", "faculty", "dean"]), "1 Super Admin, 1 Dean and 2 Faculty Members", "the removed IT role is left out");
    eq(A.roleCount([]), ""); eq(A.roleCount(null), ""); eq(A.roleCount(["nobody", "chair"]), "1 Program Chair", "an unknown role is left out");
  });

  test("a Dean and a Program Chair are two kinds of account with one row of the permission table", () => {
    assert(A.PERMISSIONS.dean === A.PERMISSIONS.chair, "the very same row, so their access cannot drift apart");
    eq(JSON.stringify(A.DEPARTMENT_ROLES), JSON.stringify(["dean", "chair"]), "the roles that belong to one department");
    assert(Object.isFrozen(A.DEPARTMENT_ROLES), "a list nobody can change");
    for (const action of ["editSchedule", "generateSchedule", "approveSchedule", "editRooms", "seeAllNotices", "seeWholeTimetable", "search", "manageAccounts", "uploadData", "viewHistory"])
      eq(A.can("dean", action), A.can("chair", action), action);
    for (const page of A.PAGES) eq(A.canSeePage("dean", page), A.canSeePage("chair", page), page);
    eq([A.isScoped("dean"), A.isScoped("chair")].join(), "true,true", "both see their own department only");
    eq(A.ROLE_KEYS.filter(A.isScoped).join(), "dean,chair");
  });

  test("the account rules speak of Super Admins, Deans and Program Chairs", async () => {
    const [admin, teacher] = await base();
    const chair = Object.assign({}, teacher, { id: "acc-chair", username: "chairz", role: "chair", facultyName: null, department: "it" });
    const off = Object.assign({}, admin, { id: "acc-off", username: "admin-off", disabled: true });
    const list = [admin, teacher, chair, off];
    eq(A.checkChange(list, admin.id, admin.id, { kind: "delete" }), "You cannot delete your own account. Ask another Super Admin.");
    eq(A.checkChange(list, chair.id, chair.id, { kind: "delete" }), "You cannot delete your own account. Ask a Super Admin.");
    eq(A.checkChange(list, chair.id, teacher.id, { kind: "password" }), "Only a Super Admin can change accounts.");
    eq(A.checkChange(list, off.id, admin.id, { kind: "delete" }), "SchedWiseAI needs at least one active Super Admin account. Add or turn on another Super Admin first.");
    eq(A.checkDepartment(undefined, [{ id: "it", name: "Information Technology", programs: [] }]), "Choose the one department this Dean or Program Chair belongs to.");
    const dean = Object.assign({}, chair, { id: "acc-dean", username: "deanz", role: "dean" });
    eq(A.checkChange(list.concat(dean), dean.id, teacher.id, { kind: "password" }), "Only a Super Admin can change accounts.", "a Dean does not manage accounts either");
    eq(A.checkChange(list.concat(dean), admin.id, dean.id, { kind: "role", role: "chair" }), null, "a Super Admin makes a Dean a Program Chair");
    eq(A.checkChange(list.concat(dean), admin.id, chair.id, { kind: "role", role: "dean" }), null, "and a Program Chair a Dean");
  });

  test("each role may do only what it needs", () => {
    const who = action => A.ROLE_KEYS.filter(r => A.can(r, action)).join(" ");
    eq(who("editSchedule"), "admin dean chair", "update and edit the schedule (a Dean or Program Chair: their own department's classes)");
    eq(who("generateSchedule"), "admin", "the timetable is shared: generating changes everybody's classes");
    eq(who("approveSchedule"), "admin", "one approval locks the whole timetable");
    eq(who("editRooms"), "admin", "rooms are everybody's");
    eq(who("editDepartments"), "admin");
    eq(who("seeAllNotices"), "admin dean chair", "every notice, also those about one teacher");
    eq(who("seeWholeTimetable"), "admin dean chair", "a Faculty Member sees only their own classes");
    eq(who("search"), "admin dean chair faculty");
    eq(who("uploadData"), "admin");
    eq(who("backup"), "admin");
    eq(who("testingTools"), "admin");
    eq(who("makeTestConflicts"), "admin", "breaking the schedule on purpose: only for those who see Conflict Detection");
    eq(who("resetData"), "admin");
    eq(who("manageAccounts"), "admin");
    eq(who("manageAdmins"), "admin");
    eq(who("viewSecurityLog"), "admin", "the security log is the Super Admin's");
    eq(who("editPrivacyNotice"), "admin", "only the Administrator names the school's Data Protection Officer");
    eq(A.can("admin", "no-such-action"), false, "an unknown action is never allowed");
    eq(A.can(undefined, "search"), false, "nobody signed in may do nothing");
  });

  test("only an Administrator can create, change or remove an Administrator account", async () => {
    const [admin, teacher] = await base();
    const admin2 = Object.assign({}, admin, { id: "acc-admin2", username: "admin2" });
    const chair = Object.assign({}, teacher, { id: "acc-chair", username: "chair1", role: "chair", facultyName: null });
    const list = [admin, admin2, teacher, chair];
    for (const kind of ["edit", "password", "disable", "delete"]) assert(A.checkChange(list, chair.id, admin.id, { kind }), "a Program Chair cannot " + kind + " an Administrator account");
    eq(A.checkChange(list, admin.id, chair.id, { kind: "role", role: "faculty" }), null, "an Administrator can change other roles");
    eq(A.checkChange(list, admin.id, admin2.id, { kind: "password" }), null, "an Administrator can reset another Administrator's password");
    eq(A.checkChange(list, admin.id, chair.id, { kind: "role", role: "admin" }), null, "an Administrator can make someone an Administrator");
    assert(A.checkChange(list, chair.id, teacher.id, { kind: "password" }), "a Department Chair does not manage accounts");
    eq(A.canGiveRole("dean", "faculty"), false); eq(A.canManageAccount("dean", "faculty"), false);
    eq(A.canGiveRole("admin", "admin"), true); eq(A.canGiveRole("chair", "faculty"), false);
    eq(A.canGiveRole("admin", "it"), false, "nobody gives the removed IT role"); eq(A.canGiveRole("it", "faculty"), false); eq(A.canManageAccount("it", "faculty"), false);
    eq(A.canManageAccount("admin", "it"), true, "a Super Admin changes or deletes an account of the removed role");
    eq(A.canManageAccount("admin", "admin"), true); eq(A.canManageAccount("faculty", "faculty"), false);
  });

  test("the Super Admin, Deans and Program Chairs see every notice; the removed IT role none", () => {
    const list = [
      { id: 1, message: "New schedule generated — no rule conflicts, awaiting approval.", audience: "all", readBy: [] },
      { id: 2, message: "New leave request from Ana Cruz: Mon 7:00-8:30 AM.", facultyId: 3, readBy: [] },
      { id: 3, message: "Uploaded school data from Our-School.xlsx: 2 teachers, 3 subjects, 1 room.", readBy: [] },
      { id: 4, message: "Leave Request for Ben Lim was approved.", read: false },   // saved before notices said who they are for
      A.forStaffOnly({ id: 5, message: "Leave Request for Ana Cruz was approved.", facultyId: 3, readBy: [] }),   // after the data was replaced
    ];
    const seen = role => list.filter(n => A.canSeeNotification(n, role, null)).map(n => n.id).join(",");
    eq(seen("it"), "", "the removed IT role sees none"); eq(seen("faculty"), "1", "a teacher (of none of them): the schedule news");
    eq(seen("admin"), "1,2,3,4,5"); eq(seen("chair"), "1,2,3,4,5"); eq(seen("dean"), "1,2,3,4,5", "a Dean sees what a Program Chair sees");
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

  test("an upload deletes the accounts of people not in the file, and only those", () => {
    const before = [teacher(1, "Maria Reyes", "01"), teacher(2, "Juan Cruz", "02"), teacher(3, "Ben Uy", "03")];
    const after = [teacher(0, "Maria Reyes-Cruz", "01"), teacher(1, "Juan Cruz", "02")];
    const accounts = [acc("boss", "admin", "Boss"), acc("tech", "it", "Tech"), acc("a1", "faculty", "Maria Reyes", "Maria Reyes"), acc("a2", "faculty", "Juan Cruz", "Juan Cruz"),
      acc("a3", "faculty", "Ben Uy", "Ben Uy"), acc("a4", "faculty", "Long Gone", "Long Gone", { disabled: true }), acc("a5", "faculty", "Never Linked"),
      acc("2026-c1", "chair", "Dean One", null, { department: "it" }), acc("2026-c2", "chair", "Dean Two", null, { department: "nursing" }), acc("boss2", "admin", "Other Boss")];
    const names = list => list.map(a => a.username).join();
    eq(names(A.uploadAccountsPlan(before, after, accounts).old), "a3,a4,a5", "teachers not in the file, also turned off; the renamed one (same ID number) follows");
    eq(names(A.uploadAccountsPlan(before, after, accounts, [" 2026/C1 "], "acc-boss").old), "a3,a4,a5,2026-c2", "a Program Chair not on a sheet that lists some");
    eq(names(A.oldAccounts(accounts, after, [], "acc-boss")), "a1,a3,a4,a5", "without the rename the old name is in the file no more");
    eq(names(A.oldAccounts(accounts, after, ["2026-C1", "2026-c2"], "acc-boss")), "a1,a3,a4,a5", "every Program Chair listed");
    const withDean = accounts.concat(acc("2026-d3", "dean", "Dean Three", null, { department: "pharmacy" }));
    eq(names(A.oldAccounts(withDean, after, ["2026-c1"], "acc-boss")), "a1,a3,a4,a5,2026-c2,2026-d3", "a Dean not on the sheet goes too");
    eq(names(A.oldAccounts(withDean, after, ["2026-c1", "2026 c2", "2026/D3"], "acc-boss")), "a1,a3,a4,a5", "every Dean and Program Chair listed");
    eq(names(A.oldAccounts(withDean, after, [], "acc-boss")), "a1,a3,a4,a5", "a file that lists none keeps them all");
    eq(names(A.oldAccounts(accounts, [], ["X-1"], "acc-a3")), "a1,a2,a4,a5,2026-c1,2026-c2", "never the person uploading");
    eq(names(A.oldAccounts(accounts, [], ["X-1"], "acc-boss").filter(a => a.role === "admin" || a.role === "it")), "", "never a Super Admin's, nor one of the removed IT role");
    eq(accounts.length, 10, "the list given is not changed");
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

  // ====================================================================
  // 8. DEPARTMENTS: a Department Chair sees and changes only their own
  // ====================================================================
  const D = window.SchedDepartments, E = window.SchedEngine;
  const { clone, DEPTS, school } = window.TenDepartments;

  const LAST = E.DAYS.length * E.HALVES - 6;           // the last start of the week for a 3-hour class
  // the first start of the week where n half hours overlap no meeting of this teacher or these students
  const freeStart = (data, facultyId, sectionName, n) => {
    const taken = [].concat(...data.sections.map((s, i) => (data.result.genes[i].facultyId === facultyId || s.sectionName === sectionName ? E.meetingsOf(s, data.result.genes[i]) : [])));
    for (let t = 0; t < E.DAYS.length * E.HALVES; t++) if (E.fits(t, n) && !taken.some(m => E.overlaps(t, n, m.start, m.halves))) return t;
  };

  test("the departments: the ten of the school, each program in one only, BSCS and BSIS under Information Technology", () => {
    eq(D.DEFAULT_DEPARTMENTS.map(d => d.name).join(", "), "Information Technology, Nursing, Medical Technology, Business Administration, Tourism Management, Hospitality Management, Nutrition and Dietetics, Pharmacy, Physical Therapy, Radiologic Technology");
    eq(D.DEFAULT_DEPARTMENTS.map(d => d.programs.join("/")).join(" | "), "BSIT/BSCS/BSIS | BSN |  | BSBA |  | BSHM |  |  |  | ");
    eq(D.checkDepartments(D.DEFAULT_DEPARTMENTS), null);
    for (const d of DEPTS()) for (const p of d.programs) {
      eq(D.departmentOf({ program: p }, DEPTS()), d.id); eq(D.departmentOf({ program: "  " + p.toLowerCase() + " " }, DEPTS()), d.id, "whatever the capitals and spaces");
    }
    for (const p of ["BSA", "BSCrim", "BSEd", "", null, undefined, "BS", "BSIT2"]) eq(D.departmentOf({ program: p }, DEPTS()), null, String(p) + " is in no department");
    eq(D.departmentOf({ program: "BSIT" }, []), null); eq(D.departmentOf({ program: "BSIT" }, null), null);
    const list = [["BSIT"], ["bsit "], ["BSA"], ["BSN"], [""], ["BSA"]].map(([program]) => ({ program }));
    eq(JSON.stringify(D.programsOf(list, DEPTS())), JSON.stringify([{ program: "", classes: 1, department: null }, { program: "BSA", classes: 2, department: null },
      { program: "BSIT", classes: 2, department: "it" }, { program: "BSN", classes: 1, department: "nursing" }]), "which programs there are, and whose");
  });

  test("the departments' list is checked before it is saved", () => {
    const bad = change => { const list = DEPTS(); change(list); const m = D.checkDepartments(list); assert(m, "should be refused"); return m; };
    eq(bad(l => { l[1].programs.push(" bsit "); }), "The program BSIT is in two departments (Information Technology and Nursing).");
    eq(bad(l => { l[1].name = "information  technology"; }), "Two departments are called Information Technology.");
    eq(bad(l => { l[3].name = " "; }), "Every department needs a name."); eq(bad(l => { l[3].name = "x".repeat(81); }), "A department's name can have at most 80 characters.");
    eq(bad(l => { l[0].programs.push("x".repeat(41)); }), "A program code can have at most 40 characters.");
    assert(bad(l => { l[0].programs = "BSIT"; })); assert(bad(l => { l[2].id = l[1].id; })); assert(bad(l => { l[2].id = "Has Space"; })); assert(bad(l => { l[2] = null; })); assert(bad(l => { l.length = 0; }));
    assert(D.checkDepartments("x")); assert(D.checkDepartments(Array.from({ length: 41 }, (_, i) => ({ id: "d" + i, name: "D" + i, programs: [] }))));
    const clean = D.cleanDepartments([{ id: "it", name: "  Info   Tech ", programs: [" BSIT", "", "bsit", "BSCS "], extra: 1 }]);
    eq(JSON.stringify(clean), JSON.stringify([{ id: "it", name: "Info Tech", programs: ["BSIT", "BSCS"] }]));
    eq(D.newDepartmentId("Physical Therapy", DEPTS()), "physical-therapy"); eq(D.newDepartmentId("IT", DEPTS()), "it-2"); eq(D.newDepartmentId("ñ", DEPTS()), "n"); eq(D.newDepartmentId("日本", DEPTS()), "department");
    eq(D.departmentByName(DEPTS(), " nutrition AND dietetics ").id, "nutrition"); eq(D.departmentByName(DEPTS(), "Nutrition"), null); eq(D.findDepartment(DEPTS(), "pt").name, "Physical Therapy"); eq(D.findDepartment(DEPTS(), "PT"), null); eq(D.findDepartment(DEPTS(), "__proto__"), null);
  });

  test("leave and availability requests are gone (2026-12-14): no role decides them, no copy holds them, and the staff still see every notice", () => {
    for (const action of ["decideRequests", "seeRequestNotices"]) eq(A.ROLE_KEYS.filter(r => A.can(r, action)).join(), "", action);
    eq(A.ROLE_KEYS.filter(r => A.can(r, "seeAllNotices")).join(" "), "admin dean chair");
    const { depts, data } = school();
    data.leaveRequests = [{ id: 9000, facultyId: data.faculty[3].id, type: "Leave Request", status: "Pending", description: "Reason_old", slotIds: [50] }];   // as old data had it
    eq(["leaveRequests" in D.forChair(data, depts, depts[0].id), "leaveRequests" in D.forChair(data, depts, "nothing")].join(), "false,false", "a department's copy, and an empty one");
    eq([typeof D.putBack, typeof D.NOT_OWN_TEACHER].join(), "undefined,undefined");
  });

  test("whose a teacher is: of every department whose classes need an area of theirs, or whose classes they teach", () => {
    const { depts, data, ge, both, of } = school(), who = D.teacherDepartments(data, depts);
    const is = f => Array.from(who.get(f.id)).sort().join();
    for (const d of depts) { for (const t of of(d.id).teachers) eq(is(t), d.id); const s = D.scopeOf(data, depts, d.id);
      eq(s.own.map(f => f.name).join(), of(d.id).teachers.map(f => f.name).join(), d.id + ": its own teachers"); eq(s.shared.map(f => f.name).join(), ge.map(f => f.name).join() + ([0, 1].includes(depts.indexOf(d)) ? ",Shared Two" : "")); }
    eq(is(both), [depts[0].id, depts[1].id].sort().join()); eq(is(data.faculty.find(f => f.name === "Own_none_1")), "", "classes of no department"); eq(is(data.faculty.find(f => f.name === "Own_nobody_1")), "");
    // one who teaches a class without having its area counts for that department too
    const k = data.sections.findIndex(s => s.subjectCode === "C_" + depts[4].id + "_1"); data.result.genes[k] = Object.assign({}, data.result.genes[k], { facultyId: of(depts[5].id).teachers[0].id });
    eq(Array.from(D.teacherDepartments(data, depts).get(of(depts[5].id).teachers[0].id)).sort().join(), [depts[4].id, depts[5].id].sort().join());
    // "none" counts: a teacher of a department who is also needed by classes of no department is shared
    const n = data.faculty.find(f => f.name === "Own_" + depts[6].id + "_1"); n.specializations.push("Area_none");
    eq(D.scopeOf(data, depts, depts[6].id).own.some(f => f.id === n.id), false); eq(D.scopeOf(data, depts, depts[6].id).shared.some(f => f.id === n.id), true);
    eq(D.scopeOf(data, depts, "nothing"), null); eq(D.scopeOf(data, depts, null), null);
  });

  test("EVERY DEPARTMENT: its chair gets only that department, and the Admin gets everything", () => {
    const { depts, data, ge, both, of } = school(), was = JSON.stringify(data), seen = new Set();
    for (const d of depts) {
      const c = D.forChair(data, depts, d.id), json = JSON.stringify(c), mine = of(d.id);
      eq(c.sections.map(s => s.id).join(), mine.classes.map(s => s.id).join(), d.id + ": exactly its classes"); eq(c.sections.length, 6);
      eq(JSON.stringify(c.sections), JSON.stringify(mine.classes), "whole, with their codes");
      eq(c.result.genes.length, 6); c.sections.forEach((s, i) => eq(JSON.stringify(c.result.genes[i]), JSON.stringify(data.result.genes[data.sections.findIndex(x => x.id === s.id)]), "in their places"));
      eq(JSON.stringify(c.faculty.filter(f => !f.shared)), JSON.stringify(mine.teachers), "its own teachers, whole");
      eq(c.faculty.filter(f => f.shared).map(f => f.name).join(), D.scopeOf(data, depts, d.id).shared.map(f => f.name).join());
      const NAME_PARTS = ["lastName", "firstName", "middleName"];
      c.faculty.filter(f => f.shared).forEach(f => { eq(Object.keys(f).filter(k => !NAME_PARTS.includes(k)).sort().join(), "id,maxUnits,name,preferredDays,preferredSlotIds,preferredTimeSlotIds,shared,specializations,teachingTimes,unavailableSlotIds,unitsElsewhere", "a shared teacher: only what scheduling needs");
        NAME_PARTS.forEach(k => eq(f[k], data.faculty.find(x => x.id === f.id)[k], "and the parts of the name, for the Faculty list: " + k));
        assert(f.specializations.every(a => a === "General Education" || a === "Area_" + d.id), "only the areas these classes need: " + f.specializations);
        eq(f.unitsElsewhere, data.result.genes.reduce((t, g, i) => t + (g.facultyId === f.id && D.departmentOf(data.sections[i], depts) !== d.id ? E.hoursOf(data.sections[i]) : 0), 0)); });   // hours (2026-12-12)
      eq(c.notifications.map(n => n.message).sort().join(), ["News_all", "Notice_" + d.id].sort().join());
      eq(JSON.stringify([c.scheduleHistory, c.activityLog, c.result.convergence, c.result.fitness, c.datasetInfo]), "[[],[],[],0,null]", "no versions, no activity, no AI figures, no file name"); eq(JSON.stringify(c.rooms), JSON.stringify(data.rooms));
      eq(JSON.stringify(c.department), JSON.stringify({ id: d.id, name: d.name, programs: d.programs }));
      eq(c.averageUnits, E.averageUnits(data.faculty, data.sections, data.result.genes), "the school's average load, which a load is compared with"); eq(c.sharedAreas.join(), "General Education", "the subject areas of theirs that other departments need too");
      // nothing of any other department, by name, code, section, reason, notice, ID number or number
      for (const o of depts.filter(x => x.id !== d.id).map(x => x.id).concat("none", "noprogram", "nobody")) for (const token of ["Own_" + o + "_", "C_" + o + "_", "G_" + o + "_", "N_" + o + "_", "Sec_" + o + "_", "Subject_" + o + "_", "Notice_" + o, "ID_Own_" + o + "_", "Area_" + o]) assert(!json.includes(token + (token.endsWith("_") ? "" : "\"")) , d.id + " must not receive " + token);
      for (const token of ["ID_Shared", "Rank_Shared", "Notice_shared", "Activity_x", "System_notice", "NONE"]) assert(!json.includes(token), d.id + " must not receive " + token);
      const hidden = new Set(data.faculty.map(f => f.id).filter(id => !c.faculty.some(f => f.id === id)));
      c.busy.forEach(b => { eq(Object.keys(b).sort().join(), "facultyId,halves,roomId,slotId,units"); assert(!hidden.has(b.facultyId), "a hidden teacher's number"); assert(b.facultyId === -1 || ge.concat(both).some(f => f.id === b.facultyId)); if (b.facultyId === -1) eq(b.units, 0); });
      // the busy times are complete: every time of a shared teacher, and every use of a laboratory, in other departments
      data.sections.forEach((s, i) => { const g = data.result.genes[i]; if (D.departmentOf(s, depts) === d.id) return;
        E.meetingsOf(s, g).forEach(m => { const held = (key, value) => c.busy.some(b => b[key] === value && b.slotId === m.start && b.halves === m.halves);
          if (c.faculty.some(f => f.id === g.facultyId)) assert(held("facultyId", g.facultyId), "teacher busy");
          if (m.roomId >= 0) assert(held("roomId", m.roomId), "laboratory busy"); }); });
      eq(JSON.stringify(c.busy), JSON.stringify(c.busy.slice().sort((a, b) => a.slotId - b.slotId || a.roomId - b.roomId || a.facultyId - b.facultyId)), "in an order that tells nothing");
      c.sections.forEach(s => { assert(!seen.has(s.id), "a class in two departments"); seen.add(s.id); });
    }
    eq(seen.size, 60); eq(data.sections.length, 62, "and two in none");
    eq(JSON.stringify(D.dataFor({ role: "admin" }, data, depts)), JSON.stringify(data), "the Super Admin gets everything");
    for (const role of ["faculty", "it", "other", null]) eq(D.dataFor({ role, department: depts[0].id }, data, depts), null, "nobody else does");
    eq(JSON.stringify(D.dataFor({ role: "chair", department: depts[3].id }, data, depts)), JSON.stringify(D.forChair(data, depts, depts[3].id)));
    // no department, an unknown one, or somebody else's kind of value: no data at all
    for (const x of [null, undefined, "", "nothing", "IT", ["it"], { id: "it" }, "__proto__"]) { const c = D.dataFor({ role: "chair", department: x }, data, depts);
      eq(JSON.stringify([c.faculty, c.rooms, c.sections, c.result, c.notifications, c.scheduleHistory, c.activityLog, c.busy, c.department]), "[[],[],[],null,[],[],[],[],null]", JSON.stringify(x)); }
    eq(JSON.stringify(data), was, "nothing is changed");
  });

  test("EVERY DEPARTMENT: a schedule's news, reasons and figures of other departments stay out of a chair's copy", () => {
    const { depts, data, of } = school();
    const at = "2026-12-01T00:00:00.000Z", idx = (id, n) => data.sections.findIndex(s => s.id === of(id).classes[n].id);
    data.result.needsRegeneration = { reason: "Why_last", at, triggers: depts.map(d => ({ kind: "blocked", reason: "Why_" + d.id, facultyId: of(d.id).teachers[0].id, slotIds: [1], preferredSlotIds: [] })).concat({ kind: "removed", reason: "Why_room" }) };
    data.result.updateSummary = { changes: depts.map(d => ({ index: idx(d.id, 1), from: { facultyId: 1, roomId: 1, slotId: 1 }, to: { facultyId: 1, roomId: 1, slotId: 2 } })), moved: 10, unchanged: 52, shifted: 0,
      honoured: depts.map(d => ({ facultyId: of(d.id).teachers[0].id, name: "Hon_" + d.id, notes: ["Note_" + d.id] })), reasons: depts.map(d => "Why_" + d.id), gaveTo: "Gave_x" };
    data.result.changes = data.result.updateSummary.changes; data.result.secret = "Secret_x";
    data.result.updateSummary.changes.forEach((c, k) => { c.from = { facultyId: of(depts[(k + 1) % 10].id).teachers[0].id, roomId: 1, slotId: 1 }; });     // a teacher the chair no longer sees
    for (const d of depts) {
      const r = D.forChair(data, depts, d.id).result, json = JSON.stringify(r);
      eq(r.needsRegeneration.triggers.map(t => t.reason).join(), "Why_" + d.id); eq(r.needsRegeneration.reason, "Why_" + d.id);
      eq(r.updateSummary.changes.map(c => c.index).join(), "1", "its own class, by its place in the chair's list"); eq(JSON.stringify(r.updateSummary.changes[0].from), JSON.stringify({ facultyId: -1, roomId: 1, slotId: 1 }), "a hidden teacher's number"); eq(r.updateSummary.reasons.length, 0); eq([r.updateSummary.moved, r.updateSummary.unchanged].join(), "1,5");
      eq(r.updateSummary.honoured.map(h => h.name).join(), "Hon_" + d.id);
      for (const o of depts.filter(x => x.id !== d.id)) for (const t of ["Why_" + o.id, "Hon_" + o.id, "Note_" + o.id]) assert(!json.includes(t + "\""), d.id + " must not receive " + t);
      for (const t of ["Why_room", "Why_last", "Gave_x", "Secret_x"]) assert(!json.includes(t), t);
    }
    // a flag that is only about others is not shown; one that concerns its classes without naming anybody is, in general words
    const d = depts[2]; data.result.needsRegeneration.triggers = [{ kind: "removed", reason: "Why_room" }]; ["changes", "honoured"].forEach(k => { data.result.updateSummary[k] = data.result.updateSummary[k].slice(0, 1); });   // of depts[0]
    eq(D.forChair(data, depts, d.id).result.needsRegeneration, null); eq(D.forChair(data, depts, d.id).result.updateSummary, null);
    data.result.genes[idx(d.id, 1)].roomId = 99;                                        // its laboratory is gone
    const f = D.forChair(data, depts, d.id).result.needsRegeneration; eq(f.reason, "1 class of your department needs a new place."); assert(!JSON.stringify(f).includes("Why_room"));
    data.result = null; eq(D.forChair(data, depts, d.id).result, null); eq(D.forChair(data, depts, d.id).sections.length, 6); eq(D.forChair(null, depts, d.id).sections.length, 0);
  });

  test("a chair's save changes exactly what it changes: for every department, everything else stays as it was", () => {
    for (const d of DEPTS()) {
      const { depts, data, of } = school(), mine = of(d.id), was = clone(data);
      const c = D.forChair(data, depts, d.id);
      const same = D.mergeChair(data, clone(c), depts, d.id); eq(same.refused, undefined, d.id); eq(JSON.stringify(same.data), JSON.stringify(was), d.id + ": an unchanged copy changes nothing");
      const x = clone(c);
      x.sections[0].subjectName = "New name"; x.sections[0].orangeAppsCode = "NEW";
      x.faculty.find(f => f.name === "Own_" + d.id + "_1").maxUnits = 12;
      x.sections.push(Object.assign({}, x.sections[0], { id: 88001, subjectCode: "C_new", program: mine.dept.programs[0] }));
      x.faculty.push(Object.assign({}, x.faculty.find(f => f.name === "Own_" + d.id + "_1"), { id: 88002, name: "New teacher", idNumber: "NEW-1" }));
      x.notifications = [{ id: 88003, message: "News", timestamp: "2026-12-02T00:00:00.000Z", readBy: [], audience: "all" }, { id: 88004, message: "To mine", readBy: [], facultyId: mine.teachers[0].id }].concat(x.notifications);
      x.activityLog = [{ id: 88005, kind: "Export", detail: "x.csv", timestamp: "2026-12-02T00:00:00.000Z" }];
      eq(JSON.stringify(D.mergeChair(D.mergeChair(data, x, depts, d.id).data, x, depts, d.id).data), JSON.stringify(D.mergeChair(data, x, depts, d.id).data), "the same save once more changes nothing: no notice, class or activity twice");
      const m = D.mergeChair(data, x, depts, d.id); eq(m.refused, undefined, d.id + " " + JSON.stringify(m.refused));
      const want = clone(was), k = want.sections.findIndex(s => s.id === mine.classes[0].id);
      want.sections[k].subjectName = "New name"; want.sections[k].orangeAppsCode = "NEW"; want.faculty.find(f => f.id === mine.teachers[0].id).maxUnits = 12;
      want.sections.push(x.sections[6]); want.faculty.push(x.faculty[x.faculty.length - 1]); want.notifications = x.notifications.slice(0, 2).concat(want.notifications); want.activityLog = x.activityLog.concat(want.activityLog);
      eq(JSON.stringify(m.data), JSON.stringify(want), d.id); eq(JSON.stringify(data), JSON.stringify(was), "the stored data is not changed in place");
      eq(D.scopeOf(m.data, depts, d.id).own.length, 3, "the new teacher is the department's");
    }
  });

  test("EVERY DEPARTMENT, every other one: a chair cannot reach it by any part of a save", () => {
    const base = school(), depts = base.depts;
    // what: a save that reaches for department o (of = base.of(o)); x is the chair's own copy to change; returns options for the save
    const other = (o, n) => base.of(o).classes[n], own = x => x.sections[0];
    const attempts = {
      "a new class of its program": (x, o) => { x.sections.push(Object.assign({}, own(x), { id: 88010, subjectCode: "Z", program: o.dept.programs[0] })); },
      "a class moved into its program": (x, o) => { own(x).program = o.dept.programs[0].toLowerCase() + " "; },
      "a class of its own, by its number": (x, o) => { x.sections.push(Object.assign({}, own(x), { id: o.classes[0].id, subjectCode: "Z" })); },
      "one of its classes deleted": (x, o) => ({ removed: { sections: [o.classes[0].id] } }),
      "one of its teachers deleted": (x, o) => ({ removed: { faculty: [o.teachers[0].id] } }),
      "a subject area only its teachers have": (x, o) => { own(x).requiredSpecialization = "Area_" + o.dept.id; },
      "a new class with that area": (x, o) => { x.sections.push(Object.assign({}, own(x), { id: 88011, subjectCode: "Z", requiredSpecialization: "Area_" + o.dept.id })); },
      "its teacher for a class": (x, o) => { x.result.genes[0] = Object.assign({}, x.result.genes[0], { facultyId: o.teachers[0].id }); },
      "a new teacher with its area": (x, o) => { x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id: 88012, name: "Z", idNumber: "Z", specializations: ["Area_" + o.dept.id] })); },
      "a new teacher with both areas": (x, o, d) => { x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id: 88012, name: "Z", idNumber: "Z", specializations: ["Area_" + d.id, "Area_" + o.dept.id] })); },
      "its area for an own teacher": (x, o) => { x.faculty.find(f => !f.shared).specializations.push("Area_" + o.dept.id); },
      "a teacher under the number of one of its": (x, o) => { x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id: o.teachers[0].id, name: "Z", idNumber: "Z" })); },
      "a teacher with the name of one of its": (x, o) => { x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id: 88013, name: " " + o.teachers[0].name.toUpperCase(), idNumber: "Z" })); },
      "an own teacher renamed to one of its": (x, o) => { x.faculty.find(f => !f.shared).name = o.teachers[0].name; },
      "the ID number of one of its teachers": (x, o) => { x.faculty.find(f => !f.shared).idNumber = o.teachers[0].idNumber.toLowerCase(); },
      "a notice to one of its teachers": (x, o) => { x.notifications.unshift({ id: 88015, message: "Z", readBy: [], facultyId: o.teachers[0].id }); },
      "a notice of its, changed": (x, o) => { x.notifications.unshift(Object.assign({}, base.data.notifications.find(n => n.facultyId === o.teachers[0].id), { message: "Z", facultyId: undefined, audience: "all" })); },
      "a rename of one of its teachers": (x, o) => ({ renamed: [{ from: o.teachers[0].name, to: x.faculty.find(f => !f.shared).name }] }),
    };
    let tried = 0;
    for (const d of depts) for (const o of depts.filter(q => q.id !== d.id)) for (const [what, change] of Object.entries(attempts)) {
      const x = clone(D.forChair(base.data, depts, d.id)), opts = change(x, base.of(o.id), d) || {};
      const m = D.mergeChair(base.data, x, depts, d.id, opts); tried++;
      assert(m.refused && !m.data, d.id + " reached " + o.id + ": " + what); assert(typeof m.refused === "string" && m.refused.length > 10 && !/undefined|null/.test(m.refused), what + ": " + m.refused);
    }
    eq(tried, 10 * 9 * Object.keys(attempts).length);
  });

  test("EVERY DEPARTMENT: what is shared, the rooms and the whole school's schedule are not a chair's to change", () => {
    const base = school(), depts = base.depts;
    for (const d of depts) {
      const busyLab = c => c.busy.find(b => b.roomId >= 0 && !c.result.genes.some(g => g.slotId === b.slotId)), busyTeacher = c => c.busy.find(b => b.facultyId >= 0);
      const attempts = {
        "a shared teacher's maximum": x => { x.faculty.find(f => f.shared).maxUnits = 1; }, "a shared teacher's name": x => { x.faculty.find(f => f.shared).name = "Z"; },
        "a shared teacher's times": x => { x.faculty.find(f => f.shared).unavailableSlotIds = [3]; }, "a shared teacher's areas": x => { x.faculty.find(f => f.shared).specializations.push("Area_" + d.id); },
        "a shared teacher deleted": x => ({ removed: { faculty: [x.faculty.find(f => f.shared).id] } }), "a shared teacher made own": x => { const f = x.faculty.find(q => q.shared); delete f.shared; delete f.unitsElsewhere; f.maxUnits = 5; },
        "a room's size": x => { x.rooms[0].capacity = 999; }, "a new room": x => { x.rooms.push({ id: 77, name: "Z", type: "laboratory", capacity: 5 }); }, "a room gone": x => { x.rooms.pop(); },
        "a class where a shared teacher is busy": x => { const b = busyTeacher(x); x.result.genes[2] = { facultyId: b.facultyId, roomId: E.ONLINE_ROOM_ID, slotId: b.slotId }; },
        "a class in a laboratory another department uses then": x => { const b = busyLab(x); x.result.genes[1] = Object.assign({}, x.result.genes[1], { roomId: b.roomId, slotId: b.slotId }); },
        "a class in a room that is not there": x => { x.result.genes[1].roomId = 4711; }, "a class with a teacher who is not there": x => { x.result.genes[0].facultyId = 4711; }, "a class at a time that is not there": x => { x.result.genes[0].slotId = 999; },
        "approving": x => { x.result.approvalStatus = "Approved"; }, "rejecting": x => { x.result.approvalStatus = "Rejected"; }, "clearing the schedule": x => { x.result = null; },
        "a class moved to no program": x => { x.sections[0].program = ""; }, "a class moved to a program in no department": x => { x.sections[0].program = "NONE"; }, "a new class without a program": x => { x.sections.push(Object.assign({}, x.sections[0], { id: 88021, subjectCode: "Z", program: undefined })); },
        "a subject area only teachers of no department have": x => { x.sections[0].requiredSpecialization = "Astronomy"; },
        "a class another department already has": x => { const o = base.data.sections.find(s => D.departmentOf(s, depts) && D.departmentOf(s, depts) !== d.id); x.sections[0].subjectCode = o.subjectCode.toLowerCase(); x.sections[0].sectionName = " " + o.sectionName; },
        "an older version restored": x => { x.result.id = 0; x.result.genes[0] = { facultyId: -1, roomId: -1, slotId: -1 }; }, "a version without a number": x => { x.result.id = "x"; },
        "a notice to the staff": x => { x.notifications.unshift({ id: 88022, message: "Z", readBy: [] }); }, "a new teacher nobody needs": x => { x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id: 88023, name: "Z", idNumber: "Z", specializations: ["Something new"] })); },
      };
      for (const [what, change] of Object.entries(attempts)) { const x = clone(D.forChair(base.data, depts, d.id)), opts = change(x) || {}, m = D.mergeChair(base.data, x, depts, d.id, opts); assert(m.refused && !m.data, d.id + ": " + what); }
      // locked: a chair neither unlocks nor leaves it open
      const locked = clone(base.data); locked.result.approvalStatus = "Approved"; locked.result.approvedBy = "Admin";
      const u = clone(D.forChair(locked, depts, d.id)); u.result.approvalStatus = "Pending Review"; assert(D.mergeChair(locked, u, depts, d.id).refused, d.id + ": unlocking");
      const none = clone(base.data); none.result = null; none.scheduleHistory = []; const g = clone(D.forChair(none, depts, d.id)); g.result = clone(D.forChair(base.data, depts, d.id).result); assert(D.mergeChair(none, g, depts, d.id).refused, d.id + ": generating");
    }
    const c = clone(D.forChair(base.data, depts, depts[0].id)); for (const id of [null, undefined, "", "nothing", "__proto__"]) assert(D.mergeChair(base.data, clone(c), depts, id).refused, "no department: " + id);
    assert(D.mergeChair(null, clone(c), depts, depts[0].id).refused, "no data yet");
  });

  test("EVERY DEPARTMENT: something missing from a chair's copy is never a deletion; a deletion is declared and takes only its own", () => {
    for (const d of DEPTS()) {
      const { depts, data, of } = school(), mine = of(d.id);
      for (const cut of [x => { x.sections.splice(1, 1); x.result.genes.splice(1, 1); }, x => { x.faculty = x.faculty.filter(f => f.shared || f.id !== mine.teachers[1].id); }, x => { x.faculty = x.faculty.filter(f => !f.shared); }, x => { x.faculty = []; x.sections = []; x.result.genes = []; }, x => { x.result.genes.pop(); }]) {
        const x = clone(D.forChair(data, depts, d.id)); cut(x); const m = D.mergeChair(data, x, depts, d.id); assert(m.stale && !m.data && !m.refused, d.id + ": an incomplete copy is out of date, not a deletion"); }
      const x = clone(D.forChair(data, depts, d.id)); x.notifications = []; const kept = D.mergeChair(data, x, depts, d.id); eq(JSON.stringify(kept.data), JSON.stringify(data), "notices are never removed by a save");
      // declared: the class goes with its place, in the schedule and in every version; the teacher's classes stay and need a new teacher
      const y = clone(D.forChair(data, depts, d.id)), gone = y.sections[1].id, t = mine.teachers[0].id; y.sections.splice(1, 1); y.result.genes.splice(1, 1); y.faculty = y.faculty.filter(f => f.id !== t);
      const m = D.mergeChair(data, y, depts, d.id, { removed: { sections: [gone], faculty: [t] } }); eq(m.refused, undefined);
      const k = data.sections.findIndex(s => s.id === gone);
      eq(JSON.stringify(m.data.sections), JSON.stringify(data.sections.filter(s => s.id !== gone))); eq(JSON.stringify(m.data.faculty), JSON.stringify(data.faculty.filter(f => f.id !== t)));
      eq(JSON.stringify(m.data.result.genes), JSON.stringify(data.result.genes.filter((_, i) => i !== k)), "no other class changes its place"); m.data.scheduleHistory.forEach(h => eq(JSON.stringify(h.genes), JSON.stringify(data.result.genes.filter((_, i) => i !== k)), "in the versions too"));
      eq(m.data.result.violations.total, E.countViolations(m.data.faculty, m.data.rooms, m.data.sections, E.buildTimeSlots(), m.data.result.genes).total, "counted for the whole school"); assert(m.data.result.violations.unqualified > 0);
      // declaring what is still there, or twice, is no way around either
      assert(D.mergeChair(data, clone(D.forChair(data, depts, d.id)), depts, d.id, { removed: { sections: ["x", null, {}], faculty: "all" } }).refused, "not a list of numbers");
    }
  });

  test("EVERY DEPARTMENT: a chair's change of the schedule is merged into the whole of it", () => {
    for (const d of DEPTS()) {
      const { depts, data, of } = school(), slots = E.buildTimeSlots(), x = clone(D.forChair(data, depts, d.id)), g = x.result.genes[0];
      const free = freeStart(data, g.facultyId, x.sections[0].sectionName, 6);
      x.result.genes[0] = Object.assign({}, g, { slotId: free });
      const at = data.sections.findIndex(s => s.id === x.sections[0].id), moved = data.result.genes.map((q, i) => (i === at ? x.result.genes[0] : q));
      const m = D.mergeChair(data, x, depts, d.id).data; eq(JSON.stringify(m.result.genes), JSON.stringify(moved), d.id + ": one class moved"); eq(m.result.approvalStatus, "Pending Review"); eq(m.result.id, 1);
      eq(JSON.stringify(m.scheduleHistory[0].genes), JSON.stringify(moved), "the version that is the current one follows"); eq(JSON.stringify(m.scheduleHistory[1]), JSON.stringify(data.scheduleHistory[1]), "an older one does not");
      eq(JSON.stringify([m.result.violations, m.result.feasible, m.result.fitness, m.result.convergence]), JSON.stringify([E.countViolations(data.faculty, data.rooms, data.sections, slots, moved), true, E.fitness(data.faculty, data.rooms, data.sections, slots, moved), data.result.convergence]), "figures of the whole school");
      // an update: a new version, with its changes by their places in the whole list
      const u = clone(x); Object.assign(u.result, { id: 777, kind: "update", generatedAt: "2026-12-03T00:00:00.000Z", violations: { total: 0 }, fitness: 1, convergence: [], updateSummary: { changes: [{ index: 0, from: g, to: x.result.genes[0] }], moved: 1, unchanged: 5, shifted: 0, honoured: [], reasons: ["Mine"] } });
      u.scheduleHistory = [clone(u.result)];
      const n = D.mergeChair(data, u, depts, d.id).data; eq(n.result.id, 777); eq(n.scheduleHistory.map(h => h.id).join(), "777,1,0"); eq(JSON.stringify(n.scheduleHistory[0]), JSON.stringify(n.result)); eq(JSON.stringify(n.result.genes), JSON.stringify(moved));
      eq(JSON.stringify([n.result.updateSummary.changes[0].index, n.result.updateSummary.moved, n.result.updateSummary.unchanged]), JSON.stringify([at, 1, 61]));
      eq(JSON.stringify(D.forChair(n, depts, d.id).result.updateSummary.changes), JSON.stringify(u.result.updateSummary.changes), "and back"); const o = depts.find(q => q.id !== d.id); eq(D.forChair(n, depts, o.id).result.updateSummary, null, "another chair sees nothing of it");
      // locked: it stays approved, by the same person
      const locked = clone(data); Object.assign(locked.result, { approvalStatus: "Approved", approvedBy: "The Admin", approvedAt: "2026-12-01T00:00:00.000Z", approvalComment: "ok" });
      const lx = clone(D.forChair(locked, depts, d.id)); lx.result.genes[0] = Object.assign({}, g, { slotId: free }); lx.result.id = 778; const l = D.mergeChair(locked, lx, depts, d.id).data.result;
      eq([l.approvalStatus, l.approvedBy, l.approvedAt, l.approvalComment, l.id].join(), "Approved,The Admin,2026-12-01T00:00:00.000Z,ok,778");
      // rejected before: a change puts it under review again
      const rej = clone(data); rej.result.approvalStatus = "Rejected"; const rx = clone(D.forChair(rej, depts, d.id)); eq(D.mergeChair(rej, clone(rx), depts, d.id).data.result.approvalStatus, "Rejected", "untouched"); rx.result.genes[0] = Object.assign({}, g, { slotId: free }); rx.result.approvalStatus = "Pending Review"; eq(D.mergeChair(rej, rx, depts, d.id).data.result.approvalStatus, "Pending Review");
      // a class that clashed with another department before may stay as it is, and may be moved away
      const clash = clone(data), b = data.sections.findIndex((s, i) => D.departmentOf(s, depts) !== d.id && D.departmentOf(s, depts) && data.result.genes[i].facultyId === data.result.genes[data.sections.findIndex(s2 => s2.id === x.sections[2].id)].facultyId), me = data.sections.findIndex(s => s.id === x.sections[2].id);
      clash.result.genes[me] = Object.assign({}, clash.result.genes[me], { slotId: clash.result.genes[b].slotId }); const cx = clone(D.forChair(clash, depts, d.id)); eq(D.mergeChair(clash, clone(cx), depts, d.id).refused, undefined, "left alone");
      cx.result.genes[2] = clone(D.forChair(data, depts, d.id).result.genes[2]); eq(D.mergeChair(clash, cx, depts, d.id).refused, undefined, "moved away");
      // a new class waits, also in the middle of the whole list, and can be placed and removed by hand
      const w = clone(D.forChair(data, depts, d.id)); w.sections.push(Object.assign({}, w.sections[0], { id: 88030, subjectCode: "Late" })); w.result.genes.push({ facultyId: -1, roomId: -1, slotId: -1, isNew: true }); const wm = D.mergeChair(data, w, depts, d.id).data; eq(wm.result.genes.length, 63); eq(wm.result.violations.waiting, 1);
      const w2 = clone(D.forChair(wm, depts, d.id)); eq(JSON.stringify(w2.result.genes[6]), JSON.stringify({ facultyId: -1, roomId: -1, slotId: -1, isNew: true })); w2.result.genes[0] = { facultyId: -1, roomId: -1, slotId: -1 }; eq(D.mergeChair(wm, w2, depts, d.id).data.result.violations.unscheduled, 1);
    }
  });

  test("what a chair's save may carry besides: renames, notices, what changed, fields of their copy", () => {
    for (const d of DEPTS()) {
      const { depts, data, ge, of } = school(), mine = of(d.id), [t1, t2] = mine.teachers, o = depts.find(q => q.id !== d.id), other = of(o.id), copy = () => clone(D.forChair(data, depts, d.id));
      // renamed teachers are worked out from the data, whatever the browser says
      const r = copy(); r.faculty.find(f => f.id === t1.id).name = "New name"; r.faculty.find(f => f.id === t2.id).maxUnits = 9;
      eq(JSON.stringify(D.mergeChair(data, r, depts, d.id, {}).renamed), JSON.stringify([{ from: t1.name, to: "New name" }]));
      eq(JSON.stringify(D.mergeChair(data, r, depts, d.id, { renamed: [{ from: t1.name, to: "Middle" }, { from: "Middle", to: "New name" }, { from: "Somebody gone", to: "x" }, null, 5] }).renamed), JSON.stringify([{ from: t1.name, to: "New name" }]));
      for (const bad of [[{ from: t1.name, to: other.teachers[0].name }, { from: other.teachers[0].name, to: "New name" }], [{ from: ge[0].name, to: "New name" }], [{ from: t1.name, to: ge[0].name.toUpperCase() }]]) assert(D.mergeChair(data, r, depts, d.id, { renamed: bad }).refused, "a rename that takes another account along");
      const swap = copy(); swap.faculty.find(f => f.id === t1.id).name = t2.name; swap.faculty.find(f => f.id === t2.id).name = t1.name; assert(D.mergeChair(data, swap, depts, d.id).refused, "two names exchanged: the accounts would mix");
      // the fields that only a copy has are never kept
      const f = copy(); Object.assign(f.faculty.find(x => x.id === t1.id), { shared: true, unitsElsewhere: 5 }); f.faculty.push(Object.assign({}, f.faculty.find(x => x.id === t2.id), { id: 88040, name: "Z", idNumber: "", shared: true, unitsElsewhere: 1 }));
      const fm = D.mergeChair(data, f, depts, d.id).data; [t1.id, 88040].forEach(x => { const k = fm.faculty.find(y => y.id === x); assert(k && !("shared" in k) && !("unitsElsewhere" in k)); });
      // a notice to a shared teacher is theirs to write (their class moved); what is stored is not asked about again
      const n = copy(); n.notifications.unshift({ id: 88041, message: "Your class moved", timestamp: "2026-12-02T00:00:00.000Z", readBy: ["x"], facultyId: ge[0].id }); const nm = D.mergeChair(data, n, depts, d.id).data;
      eq(JSON.stringify(nm.notifications[0]), JSON.stringify({ id: 88041, message: "Your class moved", timestamp: "2026-12-02T00:00:00.000Z", readBy: [], facultyId: ge[0].id })); assert(!D.forChair(nm, depts, d.id).notifications.some(x => x.id === 88041), "but it is the shared teacher's, not the department's");
      eq(JSON.stringify(D.mergeChair(nm, n, depts, d.id).data.notifications), JSON.stringify(nm.notifications), "sent along again by the next save: as it is");
      // an update: what changed is worked out from the places; only their own teachers' lines, and a teacher they see
      const u = copy(), to = Object.assign({}, u.result.genes[0], { facultyId: t2.id, slotId: LAST }); u.result.genes[0] = to;
      Object.assign(u.result, { id: 900, kind: "full", generatedAt: "not a time", updateSummary: { changes: [], moved: 0, unchanged: 0, shifted: 7, gaveTo: t2.name, reasons: ["Why"],
        honoured: [{ facultyId: t1.id, name: "Anything", slots: "Mon", clashes: 0, moved: 1, inPref: 1, notes: [], more: "x" }, { facultyId: other.teachers[0].id, name: "x" }, { facultyId: ge[0].id, name: "x" }] } });
      const um = D.mergeChair(data, u, depts, d.id).data.result, at = data.sections.findIndex(s => s.id === mine.classes[0].id);
      eq(JSON.stringify(um.updateSummary), JSON.stringify({ changes: [{ index: at, from: data.result.genes[at], to }], moved: 1, unchanged: 61, shifted: 0, honoured: [{ name: t1.name, facultyId: t1.id, slots: "Mon", clashes: 0, moved: 1, inPref: 1, notes: [] }], reasons: ["Why"], department: d.id, gaveTo: t2.name }));
      eq([um.kind, um.generatedAt].join(), "update," + data.result.generatedAt); u.result.updateSummary.gaveTo = other.teachers[0].name; eq(D.mergeChair(data, u, depts, d.id).data.result.updateSummary.gaveTo, undefined);
      // the app shows an old "lecture" room as a laboratory: not a change of the rooms
      const old = clone(data); old.rooms[0].type = "lecture"; const oc = clone(D.forChair(old, depts, d.id)); oc.rooms[0].type = "laboratory"; eq(D.mergeChair(old, oc, depts, d.id).refused, undefined); eq(D.mergeChair(old, oc, depts, d.id).data.rooms[0].type, "lecture");
      // the app puts teaching times in order, and shows all three as none: not a change of a shared teacher
      const times = clone(data); times.faculty.find(x => x.id === ge[0].id).teachingTimes = ["Evening", "Morning"]; times.faculty.find(x => x.id === ge[1].id).teachingTimes = ["Evening", "Morning", "Afternoon"];
      const tc = clone(D.forChair(times, depts, d.id)); tc.faculty.find(x => x.id === ge[0].id).teachingTimes = ["Morning", "Evening"]; tc.faculty.find(x => x.id === ge[1].id).teachingTimes = []; eq(JSON.stringify(D.mergeChair(times, tc, depts, d.id).data.faculty), JSON.stringify(times.faculty));
      tc.faculty.find(x => x.id === ge[0].id).teachingTimes = ["Morning"]; assert(D.mergeChair(times, tc, depts, d.id).refused);
      // a number that was never saved (added and deleted at once) is no deletion of anything
      eq(JSON.stringify(D.mergeChair(data, copy(), depts, d.id, { removed: { sections: [4711], faculty: [4711] } }).data), JSON.stringify(data));
    }
    // a class already in a laboratory that another department uses: a new teacher for it is no new clash, another time is
    const { depts, data, of } = school(), d = depts[4], me = data.sections.findIndex(s => s.id === of(d.id).classes[1].id), b = data.sections.findIndex((s, i) => data.result.genes[i].roomId >= 0 && D.departmentOf(s, depts) !== d.id);
    data.result.genes[me] = Object.assign({}, data.result.genes[me], { roomId: data.result.genes[b].roomId, slotId: data.result.genes[b].slotId });
    const x = clone(D.forChair(data, depts, d.id)); eq(x.result.violations.roomConflicts, 1); x.result.genes[1] = Object.assign({}, x.result.genes[1], { facultyId: of(d.id).teachers[0].id }); eq(D.mergeChair(data, x, depts, d.id).refused, undefined);
    // without a program of its own, a department has no classes to add
    const none = depts.map(q => (q.id === d.id ? Object.assign({}, q, { programs: [] }) : q)), y = clone(D.forChair(data, none, d.id)); eq(y.sections.length + y.faculty.length, 0); y.sections.push(Object.assign({}, data.sections[0], { id: 88050 }));
    assert(/no program yet/.test(D.mergeChair(data, y, none, d.id).refused));
    // a class that waits is not one that somebody removed
    const w = school(), wc = clone(D.forChair(w.data, w.depts, d.id)); wc.sections.push(Object.assign({}, wc.sections[0], { id: 88051, subjectCode: "Late" })); const w1 = D.mergeChair(w.data, wc, w.depts, d.id).data; eq(w1.result.genes.length, 62, "no place, and no wait, without an update");
    eq([D.forChair(w1, w.depts, d.id).sections.length, D.forChair(w1, w.depts, d.id).result.genes.length, D.forChair(w1, w.depts, d.id).result.violations.waiting].join(), "7,6,0", "a subject without a class yet is not counted twice: the list is longer than the schedule, as for the Admin");
    const wp = clone(w1); wp.result.genes.push({ facultyId: -1, roomId: -1, slotId: -1, isNew: true }); eq(D.forChair(wp, w.depts, d.id).result.violations.waiting, 1);
    eq(JSON.stringify(D.conflicts(w1, w1.result.genes)), JSON.stringify(E.countViolations(w1.faculty, w1.rooms, w1.sections, E.buildTimeSlots(), w1.result.genes)), "the Admin's: as it is");
    const w2 = clone(D.forChair(w1, w.depts, d.id)); w2.result.genes.push({ facultyId: -1, roomId: -1, slotId: -1 }); const w3 = D.mergeChair(w1, w2, w.depts, d.id).data.result; eq([w3.violations.waiting, w3.violations.unscheduled].join(), "0,1");
    // the Admin's class without a place yet comes before the chair's that has one: it waits
    const a = school(); a.data.sections.push(Object.assign({}, a.data.sections[0], { id: 70000, subjectCode: "Admin" })); const ac = clone(D.forChair(a.data, a.depts, d.id)); ac.sections.push(Object.assign({}, ac.sections[0], { id: 88052, subjectCode: "Late" })); ac.result.genes.push({ facultyId: a.of(d.id).teachers[1].id, roomId: E.ONLINE_ROOM_ID, slotId: LAST });
    const am = D.mergeChair(a.data, ac, a.depts, d.id).data.result.genes; eq(am.length, 64); eq(JSON.stringify(am.slice(62)), JSON.stringify([{ facultyId: -1, roomId: -1, slotId: -1, isNew: true }, { facultyId: a.of(d.id).teachers[1].id, roomId: E.ONLINE_ROOM_ID, slotId: LAST }]));
  });

  test("EVERY DEPARTMENT: after their own save has changed what they see, the same browser goes on saving", () => {
    for (const d of DEPTS()) {
      const { depts, data, ge, of } = school(), mine = of(d.id), open = clone(D.forChair(data, depts, d.id));
      const save = (from, x, opts) => D.mergeChair(from, x, depts, d.id, opts), ids = list => list.map(s => s.id);
      // they delete their General Education classes: the teachers shared for those are no longer theirs to see, but their copy has them
      const ge1 = mine.classes.filter(s => s.requiredSpecialization === "General Education"), cut = x => { ge1.forEach(s => { const k = x.sections.findIndex(y => y.id === s.id); x.sections.splice(k, 1); x.result.genes.splice(k, 1); }); return x; };
      const a = cut(clone(open)), m1 = save(data, a, { removed: { sections: ids(ge1) } }).data;
      eq(D.sameTeachers(D.forChair(m1, depts, d.id), a), false, "what they see is another list now"); eq(D.sameTeachers(D.forChair(data, depts, d.id), open), true);
      eq(D.forChair(m1, depts, d.id).faculty.some(f => ge.some(g => g.id === f.id)), false);
      const b = clone(a); b.faculty.find(f => f.id === mine.teachers[0].id).maxUnits = 17; const m2 = save(m1, b); eq(m2.refused, undefined, d.id); eq(JSON.stringify(m2.data.faculty.filter(f => f.id !== mine.teachers[0].id)), JSON.stringify(m1.faculty.filter(f => f.id !== mine.teachers[0].id)), "nobody else is changed");
      for (const change of [f => { f.maxUnits = 1; }, f => { f.name = "Z"; }, f => { f.specializations = ["Area_" + d.id]; }, f => { f.unavailableSlotIds = [4]; }, f => { f.idNumber = "Z"; }]) { const c = clone(a); change(c.faculty.find(f => f.id === ge[0].id)); assert(save(m1, c).refused, "but not a change of somebody they no longer see"); }
      // they delete all their classes: their own teachers are nobody's now
      const all = mine.classes, e = clone(open); e.sections = []; e.result.genes = []; const m3 = save(data, e, { removed: { sections: ids(all) } }).data; eq(D.forChair(m3, depts, d.id).faculty.length, 0);
      const again = save(m3, clone(e)); eq(again.refused, undefined); eq(JSON.stringify(again.data), JSON.stringify(m3));
      const given = clone(a); Object.assign(given.result, { id: 778, kind: "update", generatedAt: "2026-12-02T00:00:00.000Z", updateSummary: { changes: [], moved: 0, unchanged: 4, shifted: 0, honoured: [], reasons: [], gaveTo: ge[0].name } }); eq(save(m1, given).data.result.updateSummary.gaveTo, undefined, "classes are not given to somebody they no longer see");
      const g = clone(e); g.faculty.find(x => x.id === mine.teachers[1].id).maxUnits = 1; assert(save(m3, g).refused);
      const h = clone(e); h.faculty = h.faculty.filter(x => x.id !== mine.teachers[0].id); eq(save(m3, h, { removed: { faculty: [mine.teachers[0].id] } }).refused !== undefined, true, "nor their deletion"); eq(save(m3, h).refused, undefined, "left out: nothing");
      // a shared teacher's other area: after their own class needs it, the copy of before names fewer areas
      const extra = clone(data); extra.faculty.find(x => x.id === ge[0].id).specializations.push("Extra"); extra.sections.forEach(s => { if (s.program === "NONE") s.requiredSpecialization = "Extra"; });
      const x1 = clone(D.forChair(extra, depts, d.id)); x1.sections[2].requiredSpecialization = "Extra"; const m4 = save(extra, x1); eq(m4.refused, undefined, "only a teacher they see has it");
      eq(D.sameTeachers(D.forChair(m4.data, depts, d.id), x1), false); eq(save(m4.data, clone(x1)).refused, undefined); const x2 = clone(x1); x2.faculty.find(x => x.id === ge[0].id).specializations.push("Everything"); assert(save(m4.data, x2).refused, "an area the teacher does not have");
      // a reason for an update about a teacher they no longer see stays as it is
      const r = clone(open); r.result.needsRegeneration = { reason: "Mine", at: "2026-12-02T00:00:00.000Z", triggers: [{ kind: "blocked", reason: "Mine", facultyId: mine.teachers[0].id, slotIds: [1], preferredSlotIds: [] }] }; const m5 = save(data, r).data;
      const r2 = clone(D.forChair(m5, depts, d.id)); r2.sections = []; r2.result.genes = []; const m6 = save(m5, r2, { removed: { sections: ids(all) } }).data; eq(save(m6, clone(r2)).refused, undefined); eq(JSON.stringify(save(m6, clone(r2)).data.result.needsRegeneration), JSON.stringify(m6.result.needsRegeneration));
      const office = clone(data); office.result.needsRegeneration = { reason: "Office", at: "2026-12-02T00:00:00.000Z", triggers: [{ kind: "blocked", reason: "Office", facultyId: mine.teachers[0].id, slotIds: [1], preferredSlotIds: [] }] };
      const r3 = clone(D.forChair(office, depts, d.id)); eq(r3.result.needsRegeneration.reason, "Office"); r3.sections = []; r3.result.genes = []; const m7 = save(office, r3, { removed: { sections: ids(all) } }).data, m8 = save(m7, clone(r3));
      eq(m8.refused, undefined, "nor one that the office's change gave"); assert((m8.data.result.needsRegeneration || { triggers: [] }).triggers.every(t => t.department !== d.id), "and it does not become theirs");
    }
  });

  test("EVERY DEPARTMENT: a new teacher cannot come under the number of one who was deleted, with their classes or notices", () => {
    for (const d of DEPTS()) {
      const { depts, data, of } = school(), o = depts.find(q => q.id !== d.id), gone = of(o.id).teachers[0];
      const add = (from, id) => { const x = clone(D.forChair(from, depts, d.id)); x.faculty.push(Object.assign({}, x.faculty.find(f => !f.shared), { id, name: "Z", idNumber: "Z" })); return D.mergeChair(from, x, depts, d.id); };
      const deleted = Object.assign(clone(data), { faculty: clone(data.faculty).filter(f => f.id !== gone.id) });
      assert(add(deleted, gone.id).refused, d.id + ": their classes"); assert(!add(deleted, 88060).refused, "a number nobody had");
      const onlyClasses = clone(deleted); onlyClasses.notifications = []; assert(add(onlyClasses, gone.id).refused, "their classes only");
      const without = id => { const x = clone(deleted); x.result.genes.concat(...x.scheduleHistory.map(h => h.genes)).forEach(g => { if (g.facultyId === gone.id) g.facultyId = -1; }); x.notifications = []; return x; };
      assert(!add(without(), gone.id).refused, "nothing is left of them");
      const notice = without(); notice.notifications = clone(data.notifications); assert(add(notice, gone.id).refused, "their notices");
      const version = without(); version.scheduleHistory[1].genes[0].facultyId = gone.id; assert(add(version, gone.id).refused, "their classes in a saved version");
      const reason = without(); reason.result.needsRegeneration = { reason: "x", at: "2026-12-01T00:00:00.000Z", triggers: [{ kind: "blocked", reason: "x", facultyId: gone.id, slotIds: [] }] }; assert(add(reason, gone.id).refused, "a reason about them");
      for (const id of [-1, -2, -1000, 1.5]) assert(add(data, id).refused, "no number at all: " + id);
      const c = clone(D.forChair(data, depts, d.id)); c.sections.push(Object.assign({}, c.sections[0], { id: -5, subjectCode: "Z" })); assert(D.mergeChair(data, c, depts, d.id).refused, "a class without a number");
      const line = without(); line.result.updateSummary = { changes: [], moved: 0, unchanged: 0, shifted: 0, reasons: [], honoured: [{ facultyId: gone.id, name: gone.name, notes: [] }] }; assert(add(line, gone.id).refused, "a line about them");
    }
  });

  test("a flag for an update: a chair adds and clears their own reasons, and leaves the others'", () => {
    const { depts, data, of } = school(), d = depts[3], o = depts[7], at = "2026-12-01T00:00:00.000Z";
    const theirs = { kind: "blocked", reason: "Why_" + o.id, facultyId: of(o.id).teachers[0].id, slotIds: [1], preferredSlotIds: [] };
    data.result.needsRegeneration = { reason: theirs.reason, triggers: [theirs], at };
    const k = data.sections.findIndex(s => s.id === of(o.id).classes[0].id); data.faculty.find(f => f.id === theirs.facultyId).unavailableSlotIds = [data.result.genes[k].slotId];     // it really needs one
    const x = clone(D.forChair(data, depts, d.id)); eq(x.result.needsRegeneration, null);
    x.result.needsRegeneration = { reason: "Mine", triggers: [{ kind: "subject", reason: "Mine" }], at: "2026-12-02T00:00:00.000Z" };
    const m = D.mergeChair(data, x, depts, d.id).data; eq(m.result.needsRegeneration.triggers.map(t => t.reason).join(), "Why_" + o.id + ",Mine");
    eq(D.forChair(m, depts, d.id).result.needsRegeneration.reason, "Mine"); eq(D.forChair(m, depts, o.id).result.needsRegeneration.reason, "Why_" + o.id);
    const y = clone(D.forChair(m, depts, d.id)); y.result.needsRegeneration = null; const n = D.mergeChair(m, y, depts, d.id).data; eq(n.result.needsRegeneration.triggers.map(t => t.reason).join(), "Why_" + o.id);
    // when nothing needs an update any more, the flag goes; a chair cannot set one without a reason
    const solved = clone(n); solved.faculty.find(f => f.id === theirs.facultyId).unavailableSlotIds = []; const s1 = clone(D.forChair(solved, depts, d.id)); s1.result.needsRegeneration = { reason: "x", triggers: [], at: "2026-12-02T00:00:00.000Z" }; eq(D.mergeChair(solved, s1, depts, d.id).data.result.needsRegeneration, null);
    const empty = clone(data); empty.result.needsRegeneration = null; const e1 = clone(D.forChair(empty, depts, d.id)); e1.result.needsRegeneration = { reason: "x", triggers: [], at: "2026-12-02T00:00:00.000Z" }; eq(D.mergeChair(empty, e1, depts, d.id).data.result.needsRegeneration, null);
    // general words for a class of theirs: cleared by them, the others' reasons stay
    const g = clone(data); g.result.genes[data.sections.findIndex(s => s.id === of(d.id).classes[1].id)].roomId = 99; const g1 = clone(D.forChair(g, depts, d.id)); eq(g1.result.needsRegeneration.triggers.length, 0); eq(JSON.stringify(D.mergeChair(g, clone(g1), depts, d.id).data.result.needsRegeneration), JSON.stringify(g.result.needsRegeneration), "sent back as it is: as it was");
    g1.result.needsRegeneration = null; eq(D.mergeChair(g, g1, depts, d.id).data.result.needsRegeneration.reason, "Why_" + o.id);
    const z = clone(D.forChair(m, depts, d.id)); z.result.needsRegeneration.triggers = [{ kind: "blocked", reason: "x", facultyId: theirs.facultyId, slotIds: [1], preferredSlotIds: [] }]; assert(D.mergeChair(m, z, depts, d.id).refused, "a reason about another department's teacher");
  });

  test("EVERY DEPARTMENT: the engine gets the times other departments hold, and an update moves only what overlaps them", () => {
    let tried = 0;
    for (const d of DEPTS()) {
      const { depts, data } = school(), slots = E.buildTimeSlots(), c = D.forChair(data, depts, d.id), v = D.engineView(c);
      const count = genes => D.conflicts(c, genes);
      eq(count(c.result.genes).total, 0, d.id); eq(JSON.stringify(c.result.violations), JSON.stringify(count(c.result.genes))); eq(v.sections, c.sections);
      // class i's last meeting at t: nothing of its teacher or students among their own classes is there
      const clear = (i, t, n) => { const moved = E.needsOf(c.sections[i]).slice(-1)[0].kind;
        return E.fits(t, n) && c.result.genes.every((g, k) => (g.facultyId !== c.result.genes[i].facultyId && c.sections[k].sectionName !== c.sections[i].sectionName)
          || E.meetingsOf(c.sections[k], g).every(m => (k === i && m.kind === moved) || !E.overlaps(t, n, m.start, m.halves))); };
      const teacherBusy = (i, t, n) => c.busy.some(b => b.facultyId === c.result.genes[i].facultyId && E.overlaps(t, n, b.slotId, b.halves));
      const lab = c.busy.find(b => b.roomId >= 0 && b.halves === 6 && clear(1, b.slotId, 6) && !teacherBusy(1, b.slotId, 6));
      const inLab = c.result.genes.map((g, i) => (i === 1 ? Object.assign({}, g, { roomId: lab.roomId, slotId: lab.slotId }) : g)); eq(count(inLab).roomConflicts, 1, "a laboratory in use"); eq(count(inLab).total, 1); eq(D.affected(c, inLab).join(), "1"); eq(D.affected(c, c.result.genes).length, 0);
      const t = c.result.genes[2].facultyId, busy = c.busy.find(b => b.facultyId === t && clear(2, b.slotId, 6)), atBusy = c.result.genes.map((g, i) => (i === 2 ? Object.assign({}, g, { slotId: busy.slotId }) : g)); eq(count(atBusy).unavailable, 1, "a shared teacher who is busy");
      // an update repairs exactly the chair's own class, around everything else
      for (const genes of [inLab, atBusy]) { const r = D.repair(c, genes, { generations: 10, popSize: 6 }); eq(r.genes.length, 6); eq(r.changes.length, 1); eq(count(r.genes).total, 0, d.id + ": repaired"); eq(r.unplaced.length, 0);
        const x = clone(c); x.result.genes = r.genes; eq(D.mergeChair(data, x, depts, d.id).refused, undefined, "and the server takes it"); }
      // nothing free: the class keeps its place and is listed
      const full = clone(c); full.busy = full.busy.concat([].concat(...E.DAYS.map((_, k) => data.rooms.map(r => ({ facultyId: -1, roomId: r.id, slotId: k * E.HALVES, halves: E.HALVES, units: 0 })))));
      const r = D.repair(full, inLab, { generations: 5, popSize: 4 }); eq(r.unplaced.join().includes("1"), true); eq(JSON.stringify(r.genes[1]), JSON.stringify(inLab[1]), "it keeps its place"); eq(r.changes.filter(q => q.index === 1).length, 0);
      // an update never moves another class to make room, not even one of theirs: the class that fits nowhere is listed
      const tight = clone(c), [a1, a2] = tight.faculty.filter(f => !f.shared), at = E.periodOfStart(tight.result.genes[3].slotId), from = E.startOfPeriod(at);
      tight.sections[0].fixedSlotId = at; tight.faculty.forEach(f => { if (f.id !== a1.id) f.unavailableSlotIds = [at]; }); tight.result.genes[0] = { facultyId: -1, roomId: -1, slotId: -1, isNew: true };
      const held = tight.result.genes.every((g, i) => i === 0 || g.facultyId === a1.id || E.meetingsOf(tight.sections[i], g).every(m => !E.overlaps(from, 3, m.start, m.halves)));
      if (held && a2) { const q = D.repair(tight, tight.result.genes, { generations: 5, popSize: 4 }); eq(q.unplaced.join(), "0", "no place for it"); eq(q.changes.length, 0, "and nothing else moved"); tried += 1; }
      // Give classes never puts a laboratory class in a held room, and a shared teacher's maximum counts what they teach elsewhere
      const give = E.giveClasses(v.faculty, v.rooms, v.sections, slots, c.result.genes, c.faculty.find(f => !f.shared).id);
      give.picks.forEach(p => assert(E.meetingsOf(v.sections[p.index], p.to).every(m => !c.busy.some(b => m.roomId >= 0 && b.roomId === m.roomId && E.overlaps(m.start, m.halves, b.slotId, b.halves)))));
      c.faculty.filter(f => f.shared).forEach(f => eq(v.faculty.find(q => q.id === f.id).maxUnits, Math.max(0, f.maxUnits - f.unitsElsewhere)));
    }
    assert(tried >= 5, "that case came up for most departments: " + tried);
    const { data } = school(), plain = D.engineView(data); eq(plain.faculty, data.faculty, "without busy times (the Admin): the same lists"); eq(plain.rooms, data.rooms); eq(plain.sections, data.sections);
  });

  test("a chair's permissions: no Generate, no approval, no rooms, no history; the Admin keeps everything", () => {
    const who = action => A.ROLE_KEYS.filter(r => A.can(r, action)).join(" ");
    eq(who("generateSchedule"), "admin"); eq(who("editRooms"), "admin"); eq(who("editDepartments"), "admin"); eq(who("approveSchedule"), "admin");
    eq(who("editSchedule"), "admin dean chair"); eq(A.isScoped("chair"), true); eq(A.isScoped("dean"), true); eq(["admin", "it", "faculty", null, "Dean", "other"].filter(A.isScoped).length, 0);
    eq(A.canSeePage("chair", "history"), false); eq(A.canSeePage("dean", "history"), false); eq(A.PAGES.filter(p => !A.canSeePage("admin", p)).length, 0);
  });

  test("EVERY DEPARTMENT: the chairs in an Excel list: who is new, who is there, and one error for each bad row", () => {
    const rows = DEPTS().map((d, k) => ({ employeeNo: "2026/C" + k, name: "  Dean  of " + d.name, department: " " + d.name.toUpperCase() })), plan = (list, accounts, more) => D.chairPlan(list, accounts || [], DEPTS(), more);
    const p = plan(rows); eq(p.errors.length + p.kept.length, 0);
    eq(JSON.stringify(p.make), JSON.stringify(DEPTS().map((d, k) => ({ name: "Dean of " + d.name, employeeNo: "2026/C" + k, username: "2026-c" + k, department: d.id, role: "chair" }))), "no Position: Program Chairs");
    DEPTS().forEach((d, k) => {
      const there = { username: "2026-c" + k, name: "Dean", role: "chair", department: d.id }, q = plan(rows, [there]);
      eq([q.make.length, q.errors.length, JSON.stringify(q.kept)].join(), [9, 0, JSON.stringify([{ row: k + 1, username: "2026-c" + k, name: "Dean of " + d.name, differs: false, positionDiffers: false }])].join());
      eq(plan(rows, [Object.assign({}, there, { department: null })]).kept[0].differs, true, "no department yet: the file's is another"); eq(plan(rows, [Object.assign({}, there, { department: "other" })]).kept[0].differs, true);
      eq(JSON.stringify(plan(rows, [Object.assign({}, there, { role: "faculty" })]).errors), JSON.stringify([{ row: k + 1, message: "The Employee No. “2026/C" + k + "” is already the username of Dean (Faculty Member). Change that account's role on the Accounts page instead." }]));
      // the number of a teacher with another name; the same name is a dean who also teaches
      eq(plan(rows, [], { teachers: [{ name: "Ana Cruz", idNumber: "2026 / c" + k }] }).errors.map(e => e.row + e.message).join(), (k + 1) + "The Employee No. “2026/C" + k + "” is the ID number of the teacher Ana Cruz."); eq(plan(rows, [], { teachers: [{ name: " dean of " + d.name, idNumber: "2026/C" + k }, { name: "x", idNumber: "" }] }).errors.length, 0);
      // without that department in the list
      eq(JSON.stringify(D.chairPlan(rows, [], DEPTS().filter(x => x.id !== d.id)).errors), JSON.stringify([{ row: k + 1, message: "The Department “" + d.name.toUpperCase() + "” is not in the list of departments." }]));
      for (const [change, message] of [[{ employeeNo: "" }, "The Employee No. is missing."], [{ employeeNo: null }, "The Employee No. is missing."], [{ employeeNo: " 1 " }, "The Employee No. “1” cannot be a username: it needs 3 to 32 letters or numbers."], [{ name: "" }, "The Name is missing."], [{ name: "x".repeat(81) }, "The name can have at most 80 characters."],
        [{ department: " " }, "The Department is missing."], [{ department: "Nurs" }, "The Department “Nurs” is not in the list of departments."], [{ employeeNo: "2026/c" + (k ? 0 : 9) }, null], [{ employeeNo: "", name: "", department: "x" }, "The Employee No. is missing."], [{ name: 5 }, "The row is damaged."]]) {
        const list = rows.map((r, j) => (j === k ? Object.assign({}, r, change) : r)), e = plan(list).errors; eq(e.length, 1, JSON.stringify(change));
        if (message) eq(e[0].row + ": " + e[0].message, (k + 1) + ": " + message); else eq(e[0].row + ": " + e[0].message.replace(/c/i, "C"), (k ? k + 1 : 10) + ": The Employee No. “2026/C" + (k ? 0 : 9) + "” is also in another row.", "the later one of the two");
      }
    });
    for (const x of [null, "x", 5, []]) eq(plan([x]).errors[0].message, "The row is damaged.");
  });

  test("the Position column: Dean or Program Chair, in the words schools use; empty is a Program Chair; anything else is one error", () => {
    for (const [text, role] of [["Dean", "dean"], [" DEAN ", "dean"], ["College Dean", "dean"], ["Program Chair", "chair"], ["program  head", "chair"], ["Chair", "chair"], ["Chairperson", "chair"],
      ["Department Chair", "chair"], ["Program Chairperson", "chair"], ["Department Head", "chair"], ["", "chair"], [null, "chair"], [undefined, "chair"], ["  ", "chair"],
      ["Registrar", null], ["Dean/Program Head", null], ["Super Admin", null], ["deans", null], ["constructor", null], ["__proto__", null], [5, null]]) eq(D.positionRole(text), role, JSON.stringify(text));
    const d = DEPTS(), row = (k, position) => ({ employeeNo: "2026/P" + k, name: "Person " + k, position, department: d[k].name });
    const p = D.chairPlan([row(0, "Dean"), row(1, "Program Chair"), row(2, "program head"), row(3, ""), row(4)], [], d);
    eq(p.errors.length, 0); eq(p.make.map(m => m.role).join(), "dean,chair,chair,chair,chair");
    const bad = D.chairPlan([row(0, "Registrar"), row(1, "Dean")], [], d);
    eq(JSON.stringify(bad.errors), JSON.stringify([{ row: 1, message: "The Position “Registrar” is not Dean or Program Chair. Write one of these, or leave it empty for a Program Chair." }])); eq(bad.make.length, 1);
    eq(D.chairPlan([row(0, 5)], [], d).errors[0].message, "The row is damaged.");
    eq(D.chairPlan([Object.assign(row(0, "Nurse"), { department: "" })], [], d).errors[0].message, "The Department is missing.", "the first thing that is wrong only");
    // an account that is there is kept as it is; a position that differs is pointed out, one that is not given is not
    const there = [{ username: "2026-p0", name: "Person 0", role: "chair", department: d[0].id }, { username: "2026-p1", name: "Person 1", role: "dean", department: d[1].id }];
    eq(JSON.stringify(D.chairPlan([row(0, "Dean"), row(1, "Program Chair")], there, d).kept.map(x => [x.username, x.differs, x.positionDiffers])), JSON.stringify([["2026-p0", false, true], ["2026-p1", false, true]]));
    eq(D.chairPlan([row(0, "chair"), row(1, "dean")], there, d).kept.map(x => x.positionDiffers).join(), "false,false", "the same");
    eq(D.chairPlan([row(0, ""), row(1)], there, d).kept.map(x => x.positionDiffers).join(), "false,false", "not given: nothing to point out (an older file has no Position)");
    // a Dean's employee number is checked like a Program Chair's
    eq(D.chairPlan([row(0, "Dean")], [{ username: "2026-p0", name: "Ann", role: "faculty" }], d).errors[0].message, "The Employee No. “2026/P0” is already the username of Ann (Faculty Member). Change that account's role on the Accounts page instead.");
  });

  test("EVERY DEPARTMENT: an account of a chair has exactly one, and its username is the employee number", async () => {
    for (const d of DEPTS()) { eq(A.checkDepartment(d.id, DEPTS()), null); for (const role of ["dean", "chair"]) eq(A.normalizeAccounts([Object.assign({}, (await base())[0], { id: "c", username: "c-1", role, department: d.id })])[0].department, d.id, role); }
    for (const x of [null, undefined, "", "nothing", ["it"], ["it", "nursing"], { id: "it" }, 3, "it,nursing", "IT"]) assert(/department/i.test(A.checkDepartment(x, DEPTS())), JSON.stringify(x));
    const [admin] = await base();
    eq(A.normalizeAccounts([Object.assign({}, admin, { department: "it" })])[0].department, null, "only a chair has one"); eq(A.normalizeAccounts([Object.assign({}, admin, { role: "chair" })])[0].department, null, "an older chair account has none");
    const r = await A.makeAccount({ name: "Dean One", username: " 2026/0145 ", role: "chair", department: "pharmacy", password: "dean-pass-123" }, [admin]);
    eq([r.account.username, r.account.department].join(), "2026-0145,pharmacy"); assert((await A.makeAccount({ name: "Dean Two", username: "2026-0145", role: "chair", department: "nursing", password: "dean-pass-123" }, [admin, r.account])).error, "unique");
    const dean = await A.makeAccount({ name: "Dean Three", username: " 2026/0146 ", role: "dean", department: "nursing", password: "dean-pass-123" }, [admin, r.account]);
    eq([dean.account.username, dean.account.role, dean.account.department].join(), "2026-0146,dean,nursing", "a Dean's username is the employee number too");
    assert((await A.makeAccount({ name: "Dean Four", username: "2026/0145", role: "dean", department: "it", password: "dean-pass-123" }, [admin, r.account])).error, "a Dean cannot take a Program Chair's number");
    eq(A.normalizeAccounts([Object.assign({}, dean.account, { role: "faculty" })])[0].department, null, "a Dean made a Faculty Member keeps no department");
    eq((await A.makeAccount({ name: "T", username: "tt-1", role: "faculty", facultyName: "T", department: "it", password: "teacher-pass-1" }, [admin])).account.department, null);
    for (const no of ["", "12", "??", "日本", "EMP#12", "a@b.c", "2026,1"]) assert(/employee number/i.test(A.checkEmployeeNumber(no, [admin])), no); eq(A.checkEmployeeNumber("EMP 12", [admin]), null); assert(/already/.test(A.checkEmployeeNumber("MSANTOS", [admin])));
  });

  // ---------------- department approval (who answers, what is locked) ----------------
  test("approvals: one part per department that has subjects, then Other classes; a disabled account is no head", () => {
    const { data, depts } = school();
    const accounts = [{ role: "chair", department: depts[0].id, disabled: false }, { role: "dean", department: depts[1].id, disabled: true }];
    const list = D.approvals(data, depts, accounts);
    eq(list.map(x => x.id).join(), depts.map(d => d.id).concat(D.OTHER).join());
    eq(list[list.length - 1].name, "Other classes");
    eq([list[0].hasHead, list[1].hasHead].join(), "true,false");
    assert(list.every(x => x.status === null), "nobody has answered");
    eq(D.approvals(Object.assign({}, data, { result: null }), depts, accounts).length, 0);
    const placed = data.sections.filter(s => D.departmentOf(s, depts));
    assert(!D.approvals(Object.assign({}, data, { sections: placed }), depts, accounts).some(x => x.id === D.OTHER), "no Other classes without such subjects");
    assert(!depts.some(d => d.id === D.OTHER) && D.newDepartmentId("_other", depts) !== D.OTHER, "no department can have the id of Other classes");
  });

  test("approvalsFor: the Super Admin answers parts without a head, a chair sees only its own reasons, a teacher nothing", () => {
    const { data, depts } = school();
    const [a, b] = depts, at = "2026-12-14T00:00:00.000Z";
    data.result.signoffs = { [a.id]: { status: "notyet", by: "Ana", at, comment: "Two labs overlap" }, [b.id]: { status: "approved", by: "Ben", at, comment: "" } };
    const list = D.approvals(data, depts, [{ role: "chair", department: a.id }, { role: "chair", department: b.id }]);
    const admin = D.approvalsFor(list, { role: "admin" });
    eq(admin.map(x => x.canAnswer).join(), list.map(x => !x.hasHead).join());
    eq(admin[0].comment, "Two labs overlap");
    const chair = D.approvalsFor(list, { role: "chair", department: b.id });
    eq([chair[0].status, chair[0].comment, chair[0].by, chair[0].at].join(), "notyet,,,", "another department's reason, name and time are left out");
    eq([chair[1].by, chair[1].canAnswer, chair[0].canAnswer, chair[0].programs.length].join(), "Ben,true,false,0", "nor another department's programs");
    eq(D.approvalsFor(list, { role: "faculty" }).length, 0);
  });

  test("lockedSubjects: the subjects of approved parts, whatever the capitals and spaces of their program", () => {
    const { data, depts } = school();
    const a = depts[0];
    const first = data.sections.find(s => s.program === a.programs[0]);
    first.program = "  " + a.programs[0].toLowerCase() + " ";
    data.result.signoffs = { [a.id]: { status: "approved" } };
    const locked = D.lockedSubjects(D.approvals(data, depts, []), data.sections);
    eq(Array.from(locked).sort().join(), data.sections.filter(s => D.departmentOf(s, depts) === a.id).map(s => s.id).sort().join());
    assert(locked.has(first.id), "also the one written another way");
    data.result.signoffs = { [D.OTHER]: { status: "approved" } };
    const rest = D.lockedSubjects(D.approvals(data, depts, []), data.sections);
    eq(Array.from(rest).sort().join(), data.sections.filter(s => !D.departmentOf(s, depts)).map(s => s.id).sort().join());
    assert(rest.size > 1, "the NONE class and the one without a program");
  });

  test("keptSignoffs: approved stays, Not yet goes when its own classes change, unlock clears, restore brings its own", () => {
    const { data, depts } = school();
    const [a, b] = depts, before = clone(data);
    before.result.signoffs = { [a.id]: { status: "approved" }, [b.id]: { status: "notyet", comment: "x" } };
    const move = (d, id) => { const k = d.sections.findIndex(s => D.departmentOf(s, depts) === id), g = d.result.genes[k]; d.result.genes[k] = Object.assign({}, g, { slotId: (g.slotId + 1) % 54 }); };
    const kept = (after, kind) => D.keptSignoffs(before, after, depts, kind);
    const inA = clone(before); move(inA, a.id);
    eq(Object.keys(kept(inA)).sort().join(), [a.id, b.id].sort().join(), "approved survives its own change, and Not yet one elsewhere");
    const inB = clone(before); move(inB, b.id);
    inB.result.signoffs[D.OTHER] = { status: "approved" };       // what a browser sends is not looked at
    eq(Object.keys(kept(inB)).join(), a.id);
    eq(Object.keys(kept(clone(before), "unlock")).length, 0);
    const restored = clone(before); restored.result.signoffs = { [b.id]: { status: "approved" } };
    eq(Object.keys(kept(restored, "restore")).join(), b.id);
    eq(kept(Object.assign(clone(before), { result: null })), undefined);
  });

  test("a schedule approved before department answers has none and locks no department", () => {
    const { data, depts } = school();
    data.result.approvalStatus = "Approved";
    const list = D.approvals(data, depts, []);
    assert(list.every(x => x.status === null));
    eq(D.lockedSubjects(list, data.sections).size, 0);
  });

  // ---------------- class lengths (real hours, 2026-12-14) ----------------
  test("class lengths: another department's lecture and lab of a shared teacher are two busy times, the hours on the first", () => {
    const { depts, data, both } = school(), c = D.forChair(data, depts, depts[1].id);
    const theirs = c.busy.filter(b => b.facultyId === both.id).sort((a, b) => a.halves - b.halves);
    eq(JSON.stringify(theirs.map(b => [b.halves, b.units])), "[[4,5],[6,0]]");
    const v = D.engineView(c); eq(v.sections.length, c.sections.length);
    eq(v.faculty.find(f => f.id === both.id).busy.length, 2);
  });

  test("class lengths: a lab that overlaps another department's use of its room by half an hour is repaired", () => {
    const { depts, data } = school(), c = D.forChair(data, depts, depts[3].id);
    eq(D.affected(c, c.result.genes).length, 0);
    const g = c.result.genes[1], taken = clone(c);
    taken.busy.push({ facultyId: -1, roomId: g.roomId, slotId: g.slotId + 5, halves: 1, units: 0 });
    eq(D.affected(taken, taken.result.genes).join(), "1");
    const r = D.repair(taken, taken.result.genes, { generations: 5, popSize: 4 });
    eq(D.conflicts(taken, r.genes).total, 0); eq(r.changes.map(x => x.index).join(), "1");
  });

  test("class lengths: a chair's save that overlaps another department's by half an hour is refused; back to back is taken", () => {
    const { depts, data } = school(), d = depts[3], c = D.forChair(data, depts, d.id), mine = c.result.genes[2];
    const theirs = c.busy.filter(b => b.facultyId === mine.facultyId);
    const free = t => E.fits(t, 6) && !theirs.some(b => E.overlaps(t, 6, b.slotId, b.halves));
    const b = theirs.find(x => free(x.slotId + x.halves) && E.fits(x.slotId + x.halves - 1, 6)); assert(b, "a busy time with room after it");
    const save = at => { const x = clone(c); x.result.genes[2] = Object.assign({}, mine, { slotId: at }); return D.mergeChair(data, x, depts, d.id); };
    assert(/already teaches/.test(save(b.slotId + b.halves - 1).refused), "half an hour of overlap");
    eq(save(b.slotId + b.halves).refused, undefined, "starts where theirs ends");
    assert(/not on the timetable/.test(save(E.HALVES - 1).refused), "it would end after 8:30 PM");
  });

  test("class lengths: Not yet is dropped when only a lecture time of the department's class changes", () => {
    const { data, depts } = school(), d = depts[3], before = clone(data);
    before.result.signoffs = { [d.id]: { status: "notyet", comment: "x" } };
    const after = clone(before), k = after.sections.findIndex(s => D.departmentOf(s, depts) === d.id && E.needsOf(s).length > 1);
    after.result.genes[k].lectureSlotId += 1;
    eq(Object.keys(D.keptSignoffs(before, after, depts)).length, 0);
    eq(Object.keys(D.keptSignoffs(before, clone(before), depts)).join(), d.id);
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
