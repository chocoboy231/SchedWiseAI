/* =====================================================================
   SchedWiseAI — DEPARTMENTS  (departments.js)
   ---------------------------------------------------------------------
   Exposed as window.SchedDepartments. Plain JavaScript, no libraries.
   Needs engine.js and accounts.js first.

   A Dean or a Program Chair (two kinds of account with the same access;
   "chair" in the code means either, see SA.isScoped) sees and changes only
   their own department. What that means is written here, once: the server
   enforces it (server/api-data.js), and the browser and the tests use the
   same code.

     The list     { id, name, programs }. DEFAULT_DEPARTMENTS is what a new
                  database starts with; the Administrator changes it on the
                  Accounts page, and the server keeps it.
     A class      belongs to the department of its program (BSIT, BSN, ...).
                  A program is in at most one department.
     A teacher    belongs to every department whose classes need one of
                  their subject areas, or whose classes they teach. Of one
                  department: its own teacher. Of several: shared. (Classes
                  in no department count as one more.)
     No department   classes and teachers that only the Administrator sees.

     forChair     the copy of the school's data a chair receives
     mergeChair   what a chair sends, merged into the school's data, or why
                  it is refused
     engineView   what a chair's browser gives to the scheduling engine, which
                  knows nothing about departments and is not changed for them

   Elsewhere in the app (the Departments page, for one) "department" means a
   subject area. That is something else, and stays as it is.
   ===================================================================== */
(function () {
  "use strict";
  const E = window.SchedEngine, SA = window.SchedAccounts;
  const SLOTS = E.buildTimeSlots();
  const keyOf = SA.canonicalName;                                   // to compare two texts: no capitals, no extra spaces
  const tidy = s => String(s == null ? "" : s).trim().replace(/\s+/g, " ");
  const byId = list => new Map((list || []).map(x => [x.id, x]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // The same record, whatever the order of its fields; a field that is missing, null or empty is the same thing.
  function plain(x) {
    if (Array.isArray(x)) return x.map(plain);
    if (!x || typeof x !== "object") return x;
    const out = {};
    Object.keys(x).sort().forEach(k => { const v = x[k]; if (v != null && v !== "" && !(Array.isArray(v) && !v.length)) out[k] = plain(v); });
    return out;
  }
  const sameRecord = (a, b) => same(plain(a), plain(b));
  const placed = g => !!g && g.facultyId !== -1 && g.roomId !== -1 && g.slotId !== -1;
  const newClass = () => ({ facultyId: -1, roomId: -1, slotId: -1, isNew: true });   // a subject that has no class yet
  const nameOfClass = s => s.subjectCode + " · " + s.sectionName;

  // ---------------------------------------------------------------------
  // The list of departments
  // ---------------------------------------------------------------------
  const DEFAULT_DEPARTMENTS = Object.freeze([
    ["it", "Information Technology", ["BSIT", "BSCS", "BSIS"]],
    ["nursing", "Nursing", ["BSN"]],
    ["medtech", "Medical Technology", []],
    ["business", "Business Administration", ["BSBA"]],
    ["tourism", "Tourism Management", []],
    ["hospitality", "Hospitality Management", ["BSHM"]],
    ["nutrition", "Nutrition and Dietetics", []],
    ["pharmacy", "Pharmacy", []],
    ["pt", "Physical Therapy", []],
    ["radtech", "Radiologic Technology", []],
  ].map(([id, name, programs]) => Object.freeze({ id, name, programs: Object.freeze(programs) })));

  const LIST_MAX = 40, NAME_MAX = 80, PROGRAMS_MAX = 40, PROGRAM_MAX = 40;
  // checkDepartments(list) -> null when it may be saved, otherwise what is wrong with it.
  function checkDepartments(list) {
    if (!Array.isArray(list) || !list.length) return "There must be at least one department.";
    if (list.length > LIST_MAX) return "There can be at most " + LIST_MAX + " departments.";
    const wellFormed = d => !!d && typeof d === "object" && typeof d.id === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(d.id) && typeof d.name === "string"
      && Array.isArray(d.programs) && d.programs.length <= PROGRAMS_MAX && d.programs.every(p => typeof p === "string");
    if (!list.every(wellFormed) || new Set(list.map(d => d.id)).size !== list.length) return "The list of departments is damaged.";
    const names = new Map(), programs = new Map();
    for (const d of list) {
      const name = tidy(d.name);
      if (!name) return "Every department needs a name.";
      if (name.length > NAME_MAX) return "A department's name can have at most " + NAME_MAX + " characters.";
      if (names.has(keyOf(name))) return "Two departments are called " + names.get(keyOf(name)) + ".";
      names.set(keyOf(name), name);
      for (const p of d.programs) {
        const program = tidy(p), first = programs.get(keyOf(program));
        if (program.length > PROGRAM_MAX) return "A program code can have at most " + PROGRAM_MAX + " characters.";
        if (first && first.id !== d.id) return "The program " + first.program + " is in two departments (" + first.name + " and " + name + ").";
        if (program && !first) programs.set(keyOf(program), { id: d.id, name, program });
      }
    }
    return null;
  }
  // The list as it is kept: no extra spaces, no empty or repeated program, no other fields.
  function cleanDepartments(list) {
    return list.map(d => {
      const seen = new Set();
      return { id: d.id, name: tidy(d.name), programs: d.programs.map(tidy).filter(p => p && !seen.has(keyOf(p)) && seen.add(keyOf(p))) };
    });
  }
  // An id for a new department, from its name ("Physical Therapy" -> physical-therapy), that no other one has.
  function newDepartmentId(name, list) {
    const slug = tidy(name).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "department";
    const taken = new Set((list || []).map(d => d.id));
    for (let n = 1; ; n++) { const id = n === 1 ? slug : slug + "-" + n; if (!taken.has(id)) return id; }
  }
  const findDepartment = (list, id) => (typeof id === "string" && (list || []).find(d => d.id === id)) || null;
  const departmentByName = (list, name) => (keyOf(name) && (list || []).find(d => keyOf(d.name) === keyOf(name))) || null;

  // ---------------------------------------------------------------------
  // Whose is a class, whose is a teacher
  // ---------------------------------------------------------------------
  function programMap(departments) {
    const map = new Map();
    (departments || []).forEach(d => d.programs.forEach(p => { if (keyOf(p)) map.set(keyOf(p), d.id); }));
    return map;
  }
  const departmentIn = (map, section) => map.get(keyOf(section && section.program)) || null;
  // departmentOf(section, departments) -> the id of its department, or null.
  const departmentOf = (section, departments) => departmentIn(programMap(departments), section);

  // programsOf(sections, departments) -> [{ program, classes, department }]: every program of the classes, with how many
  // classes it has and whose it is (null: in no department).
  function programsOf(sections, departments) {
    const map = programMap(departments), out = new Map();
    (sections || []).forEach(s => {
      const k = keyOf(s.program);
      if (!out.has(k)) out.set(k, { program: tidy(s.program), classes: 0, department: departmentIn(map, s) });
      out.get(k).classes += 1;
    });
    return Array.from(out.values()).sort((a, b) => a.program.localeCompare(b.program));
  }

  // teacherDepartments(data, departments) -> Map: a teacher's id -> the Set of their departments (null: the classes in none).
  function teacherDepartments(data, departments) {
    const map = programMap(departments), needs = new Map();        // needs: a subject area -> whose classes need it
    data.sections.forEach(s => {
      if (!needs.has(s.requiredSpecialization)) needs.set(s.requiredSpecialization, new Set());
      needs.get(s.requiredSpecialization).add(departmentIn(map, s));
    });
    const out = new Map(data.faculty.map(f => [f.id, new Set()]));
    data.faculty.forEach(f => f.specializations.forEach(a => (needs.get(a) || []).forEach(d => out.get(f.id).add(d))));
    if (data.result) data.result.genes.forEach((g, i) => { if (data.sections[i] && out.has(g.facultyId)) out.get(g.facultyId).add(departmentIn(map, data.sections[i])); });
    return out;
  }

  // scopeOf(data, departments, id) -> what is a department's: { department, classes, own, shared }, or null when there is no
  // such department (or no data). classes: the positions of its classes in the school's list. own, shared: teachers.
  function scopeOf(data, departments, id) {
    const department = findDepartment(departments, id);
    if (!department || !data) return null;
    const map = programMap(departments), who = teacherDepartments(data, departments);
    const theirs = data.faculty.filter(f => who.get(f.id).has(id));
    return { department, classes: data.sections.map((s, i) => i).filter(i => departmentIn(map, data.sections[i]) === id),
      own: theirs.filter(f => who.get(f.id).size === 1), shared: theirs.filter(f => who.get(f.id).size > 1) };
  }

  // ---------------------------------------------------------------------
  // The Deans and Program Chairs in an Excel list
  // ---------------------------------------------------------------------
  // chairPlan(rows, accounts, departments, { teachers }) -> { make, kept, errors }. A row is { employeeNo, name, department,
  // position } as text, the department by its name, the position as positionRole reads it. Every row (1 is the first) is
  // exactly one of these:
  //   make    { name, employeeNo, username, department, role }   a new account (department: its id; role: dean or chair)
  //   kept    { row, username, name, differs, positionDiffers }  a Dean or Program Chair who has an account: kept as it is.
  //                                                              differs: the list names another department than the
  //                                                              account has; positionDiffers: another position (one it
  //                                                              does not give is no difference)
  //   errors  { row, message }                                   what is wrong, the first thing only
  // teachers: the Faculty list; its ID numbers are those of other people, unless the name is the same (a dean who teaches).
  const ROLE_NAMES = SA.ROLE_LABELS;                    // Super Admin, Dean, Program Chair, Faculty Member
  // The Position column: "dean" or "chair" (a Program Chair), in the words schools use, or null for anything else. Empty is
  // a Program Chair: a file without the column, from before Deans and Program Chairs were two kinds of account, means them.
  const POSITIONS = Object.freeze({ dean: "dean", "college dean": "dean", "program chair": "chair", "program head": "chair", chair: "chair",
    chairperson: "chair", "department chair": "chair", "program chairperson": "chair", "department chairperson": "chair", "department head": "chair" });
  function positionRole(text) {
    if (text != null && typeof text !== "string") return null;
    const key = tidy(text).toLowerCase();
    if (!key) return "chair";
    return Object.prototype.hasOwnProperty.call(POSITIONS, key) ? POSITIONS[key] : null;
  }
  function chairPlan(rows, accounts, departments, options) {
    const plan = { make: [], kept: [], errors: [] }, accountOf = new Map(accounts.map(a => [a.username, a])), inList = new Set();
    const teacherOf = new Map(((options && options.teachers) || []).filter(t => E.idNumberKey(t.idNumber)).map(t => [E.idNumberKey(t.idNumber), t]));
    const isText = x => x == null || typeof x === "string";
    rows.forEach((r, k) => {
      const row = k + 1, wrong = message => { plan.errors.push({ row, message }); };
      if (!r || typeof r !== "object" || Array.isArray(r) || ![r.employeeNo, r.name, r.department, r.position].every(isText)) return wrong("The row is damaged.");
      const employeeNo = tidy(r.employeeNo), name = tidy(r.name), inDepartment = tidy(r.department), the = "The Employee No. “" + employeeNo + "” ";
      const position = tidy(r.position), role = positionRole(position);
      const username = SA.usernameFromId(employeeNo), department = departmentByName(departments, inDepartment), account = accountOf.get(username), teacher = teacherOf.get(E.idNumberKey(employeeNo));
      const again = !!username && inList.has(username);
      inList.add(username);
      if (!employeeNo) return wrong("The Employee No. is missing.");
      if (E.checkIdNumber(employeeNo)) return wrong(E.checkIdNumber(employeeNo).replace("An ID number ", the));
      if (!username) return wrong(the + "cannot be a username: it needs 3 to 32 letters or numbers.");
      if (!name) return wrong("The Name is missing.");
      if (SA.checkName(name)) return wrong(SA.checkName(name));
      if (!inDepartment) return wrong("The Department is missing.");
      if (!department) return wrong("The Department “" + inDepartment + "” is not in the list of departments.");
      if (!role) return wrong("The Position “" + position + "” is not Dean or Program Chair. Write one of these, or leave it empty for a Program Chair.");
      if (again) return wrong(the + "is also in another row.");
      if (account && !SA.isScoped(account.role)) return wrong(the + "is already the username of " + account.name + " (" + (ROLE_NAMES[account.role] || account.role) + "). Change that account's role on the Accounts page instead.");
      if (account) return plan.kept.push({ row, username, name, differs: account.department !== department.id, positionDiffers: !!position && account.role !== role });
      if (teacher && keyOf(teacher.name) !== keyOf(name)) return wrong(the + "is the ID number of the teacher " + tidy(teacher.name) + ".");
      return plan.make.push({ name, employeeNo, username, department: department.id, role });
    });
    return plan;
  }

  // ---------------------------------------------------------------------
  // Department approval: who answers for the current schedule, and what an approval locks
  // ---------------------------------------------------------------------
  // result.signoffs = { "<department id>" | OTHER: { status: "approved" | "notyet", by, at, comment } }
  const OTHER = "_other";               // the classes in no department; no department's id can start with "_"
  // approvals(data, departments, accounts) -> one entry per part that answers: [{ id, name, programs, hasHead, status,
  // by, at, comment }], in the list's order, OTHER last; status null while nobody has answered. Nothing without a schedule.
  function approvals(data, departments, accounts) {
    if (!data || !data.result) return [];
    const map = programMap(departments), programs = new Map();        // part -> the programs of its subjects, as written
    data.sections.forEach(s => {
      const id = departmentIn(map, s) || OTHER;
      if (!programs.has(id)) programs.set(id, new Set());
      programs.get(id).add(s.program || "");
    });
    const signoffs = data.result.signoffs || {};
    const headed = id => (accounts || []).some(a => SA.isScoped(a.role) && a.department === id && !a.disabled);
    return (departments || []).concat({ id: OTHER, name: "Other classes" }).filter(d => programs.has(d.id)).map(d => {
      const x = signoffs[d.id] || {};
      return { id: d.id, name: d.name, programs: Array.from(programs.get(d.id)), hasHead: headed(d.id), status: x.status || null, by: x.by, at: x.at, comment: x.comment };
    });
  }
  // approvalsFor(list, account) -> the list as this account sees it, with canAnswer. The Super Admin answers for the
  // parts without a Dean or Program Chair; a Dean or Program Chair answers for their own, and sees no one else's reason
  // or programs.
  function approvalsFor(list, account) {
    if (SA.can(account.role, "approveSchedule")) return list.map(d => Object.assign({}, d, { canAnswer: !d.hasHead }));
    if (!SA.isScoped(account.role)) return [];
    return list.map(d => (d.id === account.department ? Object.assign({}, d, { canAnswer: true })
      : { id: d.id, name: d.name, programs: [], hasHead: d.hasHead, status: d.status, canAnswer: false }));
  }
  // lockedSubjects(list, sections) -> the ids of the subjects in the parts that have approved.
  function lockedSubjects(list, sections) {
    const approved = new Set(list.filter(d => d.status === "approved").flatMap(d => d.programs.map(keyOf)));
    return new Set(sections.filter(s => approved.has(keyOf(s.program || ""))).map(s => s.id));
  }
  // keptSignoffs(before, after, departments, kind) -> the answers a save keeps (the server decides them, not the browser),
  // or undefined without a schedule. "approved" stays; "notyet" only while that part's classes are the same.
  // kind: "restore" (a backup brings its own), "unlock" (all cleared), or nothing.
  function keptSignoffs(before, after, departments, kind) {
    if (!after || !after.result) return undefined;
    if (kind === "restore") return after.result.signoffs;
    if (kind === "unlock") return {};
    const stored = (before && before.result && before.result.signoffs) || {}, map = programMap(departments);
    const classesOf = (data, part) => data.sections.map((s, i) => {
      const g = data.result.genes[i] || {};
      return (departmentIn(map, s) || OTHER) === part ? s.id + ":" + [g.facultyId, g.roomId, g.slotId].join() : "";
    }).filter(Boolean).sort().join(";");
    const out = {};
    Object.keys(stored).forEach(part => { if (stored[part].status === "approved" || classesOf(before, part) === classesOf(after, part)) out[part] = stored[part]; });
    return out;
  }

  // ---------------------------------------------------------------------
  // What a chair receives
  // ---------------------------------------------------------------------
  const emptyCopy = department => ({ faculty: [], rooms: [], sections: [], result: null, notifications: [], scheduleHistory: [], activityLog: [],
    chairDept: "All", datasetKind: "school", datasetInfo: null, sampleChosen: false, periodsPerDay: E.PERIODS, busy: [], sharedAreas: [], averageUnits: 0,
    department: department ? { id: department.id, name: department.name, programs: department.programs.slice() } : null });

  // A shared teacher: only what scheduling needs, and the parts of the name for the Faculty list. No ID number or other
  // subject areas.
  const TIME_LISTS = ["preferredDays", "teachingTimes", "unavailableSlotIds", "preferredSlotIds"];
  function sharedTeacher(f, areas, unitsElsewhere) {
    const out = { id: f.id, name: f.name, specializations: f.specializations.filter(a => areas.has(a)), maxUnits: f.maxUnits };
    TIME_LISTS.forEach(k => { out[k] = (f[k] || []).slice(); });
    ["lastName", "firstName", "middleName"].forEach(k => { if (f[k]) out[k] = f[k]; });
    return Object.assign(out, { shared: true, unitsElsewhere });
  }

  // forChair(data, departments, id) -> the copy of the school's data for the chair of department `id`:
  //   sections, result      its classes and their places, and nothing of the others'
  //   faculty               its own teachers, and shared ones with only what scheduling needs (shared, unitsElsewhere: the hours
  //                         they teach in other departments)
  //   rooms                 all of them (to read)
  //   notifications         of its own teachers; news for everyone
  //   busy                  other departments' classes, without saying which: { facultyId (a shared teacher, or -1), roomId
  //                         (a laboratory, or -2), slotId, units: the hours of that class in the teacher's load }
  //   sharedAreas           the subject areas of its classes that other departments' classes need too
  //   averageUnits          the school's average load, which the load of a teacher is compared with
  // No saved versions, no activity log, no figures of the AI. Without a department (none, or one that is gone): no data.
  // The school's data is not changed; what the copy holds unchanged is the same object.
  function forChair(data, departments, id) {
    const scope = scopeOf(data, departments, id);
    if (!scope) return emptyCopy(findDepartment(departments, id));
    const mine = new Set(scope.classes), own = byId(scope.own), shared = byId(scope.shared), rooms = byId(data.rooms);
    const areas = new Set(scope.classes.map(i => data.sections[i].requiredSpecialization));
    const elsewhere = new Map(), busy = [];
    (data.result ? data.result.genes : []).forEach((g, i) => {
      if (mine.has(i) || !data.sections[i]) return;
      const facultyId = shared.has(g.facultyId) ? g.facultyId : -1, units = facultyId === -1 ? 0 : E.hoursOf(data.sections[i]);   // hours, as maxUnits
      if (facultyId !== -1) elsewhere.set(facultyId, (elsewhere.get(facultyId) || 0) + units);
      if (!placed(g)) return;
      const roomId = rooms.has(g.roomId) ? g.roomId : E.ONLINE_ROOM_ID;
      if (facultyId !== -1 || roomId !== E.ONLINE_ROOM_ID) busy.push({ facultyId, roomId, slotId: g.slotId, units });
    });
    busy.sort((a, b) => a.slotId - b.slotId || a.roomId - b.roomId || a.facultyId - b.facultyId);      // the order tells nothing either
    const copy = Object.assign(emptyCopy(scope.department), {
      faculty: data.faculty.filter(f => own.has(f.id) || shared.has(f.id)).map(f => (own.has(f.id) ? f : sharedTeacher(f, areas, elsewhere.get(f.id) || 0))),
      rooms: data.rooms, sections: scope.classes.map(i => data.sections[i]),
      notifications: (data.notifications || []).filter(n => n.audience === "all" || (n.facultyId != null && own.has(n.facultyId))),
      datasetKind: data.datasetKind, sampleChosen: data.sampleChosen, periodsPerDay: data.periodsPerDay, busy,
      sharedAreas: Array.from(new Set(data.sections.filter((s, i) => !mine.has(i) && areas.has(s.requiredSpecialization)).map(s => s.requiredSpecialization))).sort(),
      averageUnits: data.result ? E.averageUnits(data.faculty, data.sections, data.result.genes) : 0,
    });
    if (data.result) copy.result = scheduleForChair(data.result, scope, copy);
    return copy;
  }

  // The current schedule for a chair: only fields named here, so nothing of the whole school comes along.
  const SCHEDULE_FIELDS = ["id", "kind", "generatedAt", "approvalStatus", "approvalComment", "approvedAt", "approvedBy"];
  function scheduleForChair(schedule, scope, copy) {
    const out = {};
    SCHEDULE_FIELDS.forEach(k => { if (schedule[k] !== undefined) out[k] = schedule[k]; });
    out.genes = scope.classes.filter(i => i < schedule.genes.length).map(i => schedule.genes[i]);
    const violations = conflicts(copy, out.genes);
    return Object.assign(out, { violations, feasible: violations.total === 0, fitness: 0, convergence: [],
      needsRegeneration: flagForChair(schedule, scope, copy, out.genes), updateSummary: summaryForChair(schedule, scope, copy) });
  }
  // A reason for an update is a department's own when its chair gave it, or when it is about one of its own teachers.
  const ownReason = (t, scope) => !!t && (t.department === scope.department.id || (t.facultyId != null && scope.own.some(f => f.id === t.facultyId)));
  // The flag that an update is needed: their own reasons, otherwise how many of their classes it concerns (reasons name
  // teachers and rooms); no flag when it concerns none.
  function flagForChair(schedule, scope, copy, genes) {
    const flag = schedule.needsRegeneration;
    if (!flag) return null;
    const triggers = (flag.triggers || []).filter(t => ownReason(t, scope));
    if (triggers.length) return { reason: triggers[triggers.length - 1].reason, triggers, at: flag.at };
    const n = affected(copy, genes).length;
    return n ? { reason: n + (n === 1 ? " class of your department needs a new place." : " classes of your department need a new place."), triggers: [], at: flag.at } : null;
  }
  // "What changed" in the last update: their own classes and teachers. The reasons, and who was given classes, only when it
  // was their own update.
  function summaryForChair(schedule, scope, copy) {
    const u = schedule.updateSummary;
    if (!u) return null;
    const position = new Map(scope.classes.map((i, k) => [i, k])), theirs = byId(copy.faculty), own = byId(scope.own);
    const known = g => (g.facultyId === -1 || theirs.has(g.facultyId) ? g : Object.assign({}, g, { facultyId: -1 }));
    const changes = (u.changes || []).filter(c => position.has(c.index)).map(c => ({ index: position.get(c.index), from: known(c.from), to: known(c.to) }));
    const honoured = (u.honoured || []).filter(h => own.has(h.facultyId));
    if (!changes.length && !honoured.length) return null;
    const out = { changes, moved: changes.length, unchanged: scope.classes.length - changes.length, shifted: 0, honoured,
      reasons: u.department === scope.department.id ? u.reasons || [] : [] };
    if (u.gaveTo && u.department === scope.department.id) out.gaveTo = u.gaveTo;
    return out;
  }

  // dataFor(account, data, departments): a chair gets their department's copy; whoever backs the school's data up (the
  // Administrator) gets all of it; anyone else gets nothing here (a Faculty Member's copy: server/api-data.js).
  function dataFor(account, data, departments) {
    if (SA.isScoped(account.role)) return forChair(data, departments, account.department);
    return SA.can(account.role, "backup") ? data : null;
  }

  // ---------------------------------------------------------------------
  // What a chair sends
  // ---------------------------------------------------------------------
  class Refused extends Error {}
  class Incomplete extends Error {}
  function refuse(why) { throw new Refused(why); }
  const NO_DEPARTMENT = "Your account has no department yet. Ask a Super Admin to set it on the Accounts page.";
  const NO_DATA = "There is no school data yet. Ask a Super Admin to upload it.";
  const HISTORY_MAX = 20, NOTICES_MAX = 100, ACTIVITY_MAX = 30;     // as in the app: the newest are kept

  // mergeChair(stored, sent, departments, id, { removed, renamed }) -> one of
  //   { data, renamed }   the school's data with the chair's changes in it, and the teachers they renamed [{ from, to }]
  //   { refused: why }    something in it is outside their department: nothing of it is saved
  //   { stale: true }     something of theirs is missing from the copy: it is out of date. A deletion is declared, in
  //                       removed: { sections: [ids], faculty: [ids] }, so a partial copy never wipes anything.
  // stored: the school's data (not changed here). sent: their copy, with their changes; its fields have the right types
  // (SchedData.checkData). Whatever is not the department's is taken from `stored`, never from `sent`.
  function mergeChair(stored, sent, departments, id, options) {
    try { return merge(stored, sent, departments, id, options || {}); }
    catch (e) {
      if (e instanceof Refused) return { refused: e.message };
      if (e instanceof Incomplete) return { stale: true };
      throw e;
    }
  }
  function merge(stored, sent, departments, id, options) {
    const scope = scopeOf(stored, departments, id);
    if (!scope) refuse(findDepartment(departments, id) ? NO_DATA : NO_DEPARTMENT);
    const before = forChair(stored, departments, id);               // exactly what they were given
    const m = { stored, sent, departments, scope, id, before, removed: removedIds(options.removed),
      mine: byId(before.sections), sentClass: byId(sent.sections), given: byId(before.faculty), sentTeacher: byId(sent.faculty), everyone: byId(stored.faculty) };
    m.isOwn = fid => m.given.has(fid) && !m.given.get(fid).shared;
    m.isNew = fid => m.sentTeacher.has(fid) && !m.everyone.has(fid);
    checkRooms(m);
    const sections = mergeClasses(m), faculty = mergeTeachers(m);
    const out = Object.assign({}, stored, { faculty, sections, notifications: mergeNotices(m), activityLog: mergeActivity(m) });
    Object.assign(out, mergeSchedule(m, out));
    checkTeachers(m, out);
    return { data: out, renamed: renamedTeachers(m, out, options.renamed) };
  }

  function removedIds(removed) {
    const ids = x => {
      if (x != null && (!Array.isArray(x) || !x.every(Number.isInteger))) refuse("What was removed must be a list of numbers.");
      return new Set(x || []);
    };
    if (removed != null && (typeof removed !== "object" || Array.isArray(removed))) refuse("What was removed must be a list of numbers.");
    return { sections: ids(removed && removed.sections), faculty: ids(removed && removed.faculty) };
  }

  // Rooms are everybody's: read-only for a chair. (The app shows an old "lecture" room as a laboratory.)
  function checkRooms(m) {
    const plain = list => list.map(r => [r.id, r.name, r.type === "lecture" ? "laboratory" : r.type, r.capacity]);
    if (!same(plain(m.sent.rooms), plain(m.stored.rooms))) refuse("Only a Super Admin can change the rooms.");
  }

  const classKey = s => keyOf(s.subjectCode) + "|" + keyOf(s.sectionName);
  function mergeClasses(m) {
    const { stored, sent, mine, sentClass, scope } = m, all = byId(stored.sections), map = programMap(m.departments), programs = scope.department.programs;
    sent.sections.forEach(s => {
      if (all.has(s.id) && !mine.has(s.id)) refuse("A class of another department cannot be changed.");
      if (!validId(s.id)) refuse("The number of the new class " + nameOfClass(s) + " cannot be used. Add it again.");
      if (departmentIn(map, s) !== m.id) refuse(nameOfClass(s) + ": " + (programs.length ? "its program must be one of your department's (" + programs.join(", ") + ")."
        : "your department has no program yet. Ask a Super Admin to add it on the Accounts page."));
    });
    m.removed.sections.forEach(x => { if (all.has(x) && !mine.has(x)) refuse("A class of another department cannot be removed."); });
    mine.forEach((s, x) => { if (!sentClass.has(x) && !m.removed.sections.has(x)) throw new Incomplete(); });
    // A class is known by its code and section, also in the lists of class codes.
    const others = new Set(stored.sections.filter(s => !mine.has(s.id)).map(classKey));
    sent.sections.forEach(s => {
      const was = mine.get(s.id);
      if (others.has(classKey(s)) && (!was || classKey(was) !== classKey(s))) refuse("Another department already has a class " + nameOfClass(s) + ".");
    });
    return stored.sections.filter(s => !mine.has(s.id) || sentClass.has(s.id)).map(s => (mine.has(s.id) ? sentClass.get(s.id) : s))
      .concat(sent.sections.filter(s => !mine.has(s.id)));
  }

  // A teacher as they are kept: the two fields that only a chair's copy has are never saved.
  function withoutCopyFields(f) { const { shared, unitsElsewhere, ...rest } = f; return rest; }
  // A teacher they may not change came back as they are: every field in their copy is as it is stored, and of the subject
  // areas it names some. (The app lists teaching times in order, and all three as none.) Nothing of it is written back.
  function plainTimes(names) {
    const list = E.TEACHING_TIMES.map(t => t.name).filter(n => (names || []).includes(n));
    return list.length === E.TEACHING_TIMES.length ? [] : list;
  }
  function unchanged(f, stored) {
    return Object.keys(withoutCopyFields(f)).every(k => (k === "specializations" ? f[k].every(a => stored[k].includes(a))
      : k === "teachingTimes" ? same(plainTimes(f[k]), plainTimes(stored[k])) : sameRecord({ it: f[k] }, { it: stored[k] })));
  }
  // Whether the teachers in a chair's browser are the ones they see now: a save of their own can change that (they delete
  // the only class that needed an area, or change one). If not, the browser loads their copy again; until then it goes on
  // saving the older one, with teachers they no longer see, as long as it changes nothing about them.
  function sameTeachers(copy, sent) {
    const seen = list => list.map(f => [f.id, !!f.shared, f.shared ? f.specializations : 0]).sort((a, b) => a[0] - b[0]);
    return same(seen(copy.faculty), seen(sent.faculty));
  }
  // Every teacher's number the school's data mentions, also of somebody who was deleted: a new teacher under it would take
  // over their classes and notices.
  function mentionedTeachers(data) {
    const ids = new Set(data.faculty.map(f => f.id));
    [data.result].concat(data.scheduleHistory || []).filter(Boolean).forEach(v => {
      const u = v.updateSummary || {}, flag = v.needsRegeneration || {};
      v.genes.concat(...(u.changes || []).map(c => [c.from, c.to]), u.honoured || [], flag.triggers || []).forEach(x => ids.add(x.facultyId));
    });
    (data.notifications || []).forEach(x => ids.add(x.facultyId));
    return ids;
  }
  const validId = id => Number.isInteger(id) && id >= 0;
  function mergeTeachers(m) {
    const { stored, sent, given, everyone, sentTeacher } = m, mentioned = mentionedTeachers(stored);
    sent.faculty.forEach(f => {
      const was = given.get(f.id), there = everyone.get(f.id);
      if (!there && (!validId(f.id) || mentioned.has(f.id))) refuse("The number of the new teacher " + tidy(f.name) + " cannot be used. Add them again.");
      if (there && !m.isOwn(f.id) && !unchanged(f, there)) refuse(was ? was.name + " also teaches for other departments, so only a Super Admin can change them."
        : "A teacher of another department cannot be changed.");
    });
    m.removed.faculty.forEach(x => {
      if (given.has(x) && given.get(x).shared) refuse(given.get(x).name + " also teaches for other departments, so only a Super Admin can remove them.");
      if (everyone.has(x) && !given.has(x)) refuse("A teacher of another department cannot be removed.");
    });
    given.forEach((f, x) => { if (!sentTeacher.has(x) && !m.removed.faculty.has(x)) throw new Incomplete(); });
    return stored.faculty.filter(f => !given.has(f.id) || sentTeacher.has(f.id)).map(f => (m.isOwn(f.id) ? withoutCopyFields(sentTeacher.get(f.id)) : f))
      .concat(sent.faculty.filter(f => !everyone.has(f.id)).map(withoutCopyFields));
  }

  // After the merge: their own and new teachers are their department's and nobody else's, nobody else's teacher has become
  // theirs, and no two teachers have the same name (accounts are linked to a teacher by name) or ID number.
  function checkTeachers(m, out) {
    const who = teacherDepartments(out, m.departments), map = programMap(m.departments);
    const needed = test => new Set(out.sections.filter(s => test(departmentIn(map, s))).map(s => s.requiredSpecialization));
    const theirs = needed(d => d === m.id), others = needed(d => d !== m.id);
    out.faculty.forEach(f => {
      const was = m.given.get(f.id), departments = who.get(f.id);
      if (!was && m.everyone.has(f.id)) {                            // a teacher they do not see
        if (departments.has(m.id)) refuse("Only teachers of other departments have the subject area “" + f.specializations.find(a => theirs.has(a)) + "”. Ask a Super Admin.");
        return;
      }
      if (was && was.shared) return;
      const before = was ? m.everyone.get(f.id) : null, name = tidy(f.name);
      if (!before || !same(before.specializations, f.specializations)) {
        const area = f.specializations.find(a => others.has(a));
        if (area !== undefined) refuse("Another department's classes need the subject area “" + area + "”, so only a Super Admin can give it to " + name + ".");
        if (!departments.has(m.id)) refuse(name + " needs at least one subject area that your department's classes need.");
      }
      const another = (list, test) => list.some(o => o.id !== f.id && test(o)), called = o => keyOf(o.name) === keyOf(f.name);
      if ((!before || !called(before)) && (another(out.faculty, called) || (before && another(m.stored.faculty, called)))) refuse("There is already a teacher called " + name + ".");
      const number = E.idNumberKey(f.idNumber), numbered = o => E.idNumberKey(o.idNumber) === number;
      if (number && !(before && numbered(before)) && another(out.faculty, numbered)) refuse("Another teacher already has the ID number " + E.cleanIdNumber(f.idNumber) + ".");
    });
  }

  // The teachers they renamed, worked out from the data (what the browser says is only checked): the accounts that follow
  // can only be those of their own teachers.
  function renamedTeachers(m, out, said) {
    const notTheirs = new Set(m.stored.faculty.filter(f => !m.isOwn(f.id)).map(f => keyOf(f.name)));
    (Array.isArray(said) ? said : []).forEach(x => {
      if (x && (notTheirs.has(keyOf(x.from)) || notTheirs.has(keyOf(x.to)))) refuse("Only a Super Admin can rename a teacher of another department.");
    });
    return out.faculty.filter(f => m.isOwn(f.id) && keyOf(m.everyone.get(f.id).name) !== keyOf(f.name)).map(f => ({ from: m.everyone.get(f.id).name, to: f.name }));
  }

  // Notices: new ones, for everyone (schedule news) or for one of the teachers they see. What is there stays as it is.
  function mergeNotices(m) {
    const stored = m.stored.notifications || [], all = byId(stored), seen = byId(m.before.notifications), fresh = [];
    byId(m.sent.notifications).forEach((n, x) => {
      const was = all.get(x);
      if (was) {
        const told = y => [y.message, y.audience || null, y.facultyId == null ? null : y.facultyId];
        if (!seen.has(x) && !same(told(was), told(n))) refuse("A notice of another department cannot be changed.");
        return;
      }
      const toAll = n.audience === "all" && n.facultyId == null, toOne = n.audience == null && (m.given.has(n.facultyId) || m.isNew(n.facultyId));
      if (!toAll && !toOne) refuse("A notice can be for everyone or for one of your department's teachers.");
      fresh.push(Object.assign({ id: n.id, message: n.message, timestamp: n.timestamp, readBy: [] }, toAll ? { audience: "all" } : { facultyId: n.facultyId }));
    });
    return fresh.length ? fresh.concat(stored).slice(0, NOTICES_MAX) : stored;
  }
  function mergeActivity(m) {
    const stored = m.stored.activityLog || [], all = byId(stored);
    const fresh = Array.from(byId(m.sent.activityLog).values()).filter(a => !all.has(a.id)).map(a => ({ id: a.id, kind: a.kind, detail: a.detail, timestamp: a.timestamp }));
    return fresh.length ? fresh.concat(stored).slice(0, ACTIVITY_MAX) : stored;
  }

  // ---- The schedule ----
  // Their own classes' places come from their copy, everyone else's from the school's data. Returns { result, scheduleHistory }.
  function mergeSchedule(m, out) {
    const { stored, sent, mine, sentClass } = m, r = stored.result, s = sent.result;
    const cut = new Set(stored.sections.map((x, i) => i).filter(i => mine.has(stored.sections[i].id) && !sentClass.has(stored.sections[i].id)));
    // A class that is removed leaves every saved version as well (they go by the subjects' positions).
    const without = v => (v.genes.some((g, i) => cut.has(i)) ? Object.assign({}, v, { genes: v.genes.filter((g, i) => !cut.has(i)), updateSummary: null }) : v);
    const history = (stored.scheduleHistory || []).map(without);
    if (!r || !s) {
      if (s) refuse("Only a Super Admin can generate a schedule.");
      if (r) refuse("Only a Super Admin can clear the schedule.");
      return { result: r, scheduleHistory: history };
    }
    const locked = E.isLocked(r);
    if (locked && s.approvalStatus !== "Approved") refuse("Only a Super Admin can unlock an approved schedule.");
    if (!locked && s.approvalStatus !== r.approvalStatus && s.approvalStatus !== "Pending Review") refuse("Only a Super Admin can approve or reject a schedule.");
    const { genes, changes } = mergePlaces(m, out);
    const newVersion = s.id !== r.id;
    if (newVersion && (!Number.isFinite(s.id) || history.some(h => h.id === s.id))) refuse("Only a Super Admin can restore an older version.");
    const status = locked || (!changes.length && s.approvalStatus === r.approvalStatus) ? r.approvalStatus : "Pending Review";
    let result = without(r);
    if (newVersion) result = newVersionOf(m, result, changes, genes);
    if (genes.length !== result.genes.length || changes.length) result = Object.assign({}, result, { genes });
    if (status !== r.approvalStatus) result = Object.assign({}, result, { approvalStatus: status });
    const flag = mergeFlag(m, out, genes);
    if (!same(flag, r.needsRegeneration || null)) result = Object.assign({}, result, { needsRegeneration: flag });
    // The figures are the whole school's, counted here: a chair's browser cannot know them.
    const violations = E.countViolations(out.faculty, out.rooms, out.sections, SLOTS, genes);
    if (!same(violations, result.violations)) result = Object.assign({}, result, { violations, feasible: violations.total === 0 });
    if (changes.length || cut.size) result = Object.assign({}, result, { fitness: E.fitness(out.faculty, out.rooms, out.sections, SLOTS, genes) });
    if (result === r) return { result, scheduleHistory: history };
    return { result, scheduleHistory: newVersion ? [result].concat(history).slice(0, HISTORY_MAX) : history.map(h => (h.id != null && h.id === result.id ? result : h)) };
  }

  // Every class's place, in the order of the merged subjects, and which of theirs are different now: { genes, changes }.
  const samePlace = (a, b) => a.facultyId === b.facultyId && a.roomId === b.roomId && a.slotId === b.slotId;
  const sameGene = (a, b) => samePlace(a, b) && !a.isNew === !b.isNew;      // a class that waits is not one that somebody removed
  function mergePlaces(m, out) {
    const { stored, sent, mine, sentClass } = m, rooms = byId(stored.rooms), teachers = byId(out.faculty);
    const was = new Map(stored.sections.map((x, i) => [x.id, stored.result.genes[i]]));
    const now = new Map(sent.sections.map((x, k) => [x.id, sent.result.genes[k]]));
    const taken = new Set();                                         // what other departments' classes hold
    stored.sections.forEach(x => {
      const g = was.get(x.id);
      if (mine.has(x.id) || !placed(g)) return;
      taken.add("teacher " + g.facultyId + "@" + g.slotId);
      if (g.roomId >= 0) taken.add("room " + g.roomId + "@" + g.slotId);
    });
    const changes = [];
    const genes = out.sections.map((x, index) => {
      const old = was.get(x.id);
      if (!sentClass.has(x.id)) return old;                          // not theirs
      const g = now.get(x.id), from = old || newClass();
      if (!g) { if (old) throw new Incomplete(); return undefined; }
      if (sameGene(g, from)) return old || newClass();
      const name = nameOfClass(x), teacher = m.given.get(g.facultyId) || (m.isNew(g.facultyId) ? teachers.get(g.facultyId) : null);
      if (g.facultyId !== -1 && g.facultyId !== from.facultyId && !teacher) refuse(name + ": that teacher is not one of your department's.");
      if (g.roomId !== -1 && g.roomId !== from.roomId && g.roomId !== E.ONLINE_ROOM_ID && !rooms.has(g.roomId)) refuse(name + ": that room is not in the list.");
      if (g.slotId !== -1 && !SLOTS[g.slotId]) refuse(name + ": that time is not on the timetable.");
      const to = { facultyId: g.facultyId, roomId: g.roomId, slotId: g.slotId };
      if (!placed(to)) { changes.push({ index, from, to: g.isNew ? Object.assign(to, { isNew: true }) : to }); return to; }
      if ((g.facultyId !== from.facultyId || g.slotId !== from.slotId) && taken.has("teacher " + g.facultyId + "@" + g.slotId))
        refuse(name + ": " + (teacher ? teacher.name : "its teacher") + " already teaches a class of another department at that time.");
      if ((g.roomId !== from.roomId || g.slotId !== from.slotId) && taken.has("room " + g.roomId + "@" + g.slotId))
        refuse(name + ": " + rooms.get(g.roomId).name + " is used by another department at that time.");
      changes.push({ index, from, to });
      return to;
    });
    // Subjects without a class come last; one before a class that has a place waits for its own.
    while (genes.length && !genes[genes.length - 1]) genes.pop();
    return { genes: genes.map(g => g || newClass()), changes };
  }

  // Their update, or classes they gave: a new version of the schedule. Its "what changed" is worked out here from the places.
  const HONOURED_FIELDS = ["facultyId", "slots", "clashes", "prefSlots", "moved", "inPref", "notes"];
  function newVersionOf(m, result, changes, genes) {
    const s = m.sent.result, u = s.updateSummary || {};
    const { changes: _changes, affectedCount: _affected, shiftedToMakeRoom: _shifted, ...rest } = result;   // an earlier update's own figures
    const honoured = (u.honoured || []).filter(h => m.isOwn(h.facultyId)).map(h => {
      const out = { name: m.given.get(h.facultyId).name };
      HONOURED_FIELDS.forEach(k => { if (h[k] !== undefined) out[k] = h[k]; });
      return out;
    });
    const gaveTo = typeof u.gaveTo === "string" && Array.from(m.sentTeacher.values()).some(f => f.name === u.gaveTo && (m.given.has(f.id) || m.isNew(f.id))) ? { gaveTo: u.gaveTo } : {};
    const generatedAt = Number.isFinite(Date.parse(s.generatedAt)) ? s.generatedAt : result.generatedAt;
    return Object.assign(rest, { id: s.id, kind: "update", generatedAt, genes }, E.isLocked(result) ? {} : { approvalComment: "" }, {
      updateSummary: Object.assign({ changes, moved: changes.length, unchanged: genes.length - changes.length, shifted: 0, honoured,
        reasons: (u.reasons || []).slice(0, 50).map(x => x.slice(0, 500)), department: m.id }, gaveTo),
    });
  }

  // The flag that an update is needed: their own reasons follow their copy, the others' stay until nothing needs one any more.
  function mergeFlag(m, out, genes) {
    const was = m.stored.result.needsRegeneration || null, given = m.before.result.needsRegeneration, now = m.sent.result.needsRegeneration || null;
    const shown = given ? given.triggers : [], sentNow = now ? now.triggers || [] : [];
    if (!given === !now && same(shown, sentNow)) return was;
    const others = (was ? was.triggers || [] : []).filter(t => !ownReason(t, m.scope));
    const mine = sentNow.filter(t => !others.some(x => sameRecord(x, t))).map(t => {
      const known = shown.find(x => same(x, t));
      if (known) return known;
      if (t.facultyId != null && !m.isOwn(t.facultyId) && !m.isNew(t.facultyId)) refuse("A reason for an update can be only about your department's own teachers.");
      const own = { kind: t.kind, reason: t.reason };
      if (t.facultyId != null) Object.assign(own, { facultyId: t.facultyId, slotIds: t.slotIds || [], preferredSlotIds: t.preferredSlotIds || [] });
      return Object.assign(own, { department: m.id });
    });
    const triggers = others.concat(mine), last = triggers[triggers.length - 1];
    if (mine.length) return { reason: last.reason, triggers, at: now.at || (was && was.at) };
    const open = E.findConflictingIndices(out.faculty, out.rooms, out.sections, SLOTS, genes).size > 0;
    if (!was || !open || (!others.length && (was.triggers || []).length)) return null;
    return others.length ? { reason: last.reason, triggers: others, at: was.at } : was;
  }

  // ---------------------------------------------------------------------
  // The scheduling engine and a chair's copy
  // ---------------------------------------------------------------------
  // The engine gets a chair's own classes, and stand-ins for what other departments use: a shared teacher's classes elsewhere
  // are times they are not available and units off their maximum; a laboratory's are classes without a name, with a teacher
  // without a name. They come last, so a class's position is the same; they never move, and nothing of them is kept.
  const STAND_IN_TEACHER = -1000, STAND_IN_AREA = "\u0001in use";    // an area nobody can type
  // engineView(copy) -> { faculty, rooms, sections, own, genes(list) }: what to give to the engine. own: how many of the sections
  // are real. genes(list): the real classes' places and then the stand-ins'. The whole school's data (no `busy`): its own lists.
  function engineView(copy) {
    const { rooms, sections } = copy, own = sections.length;
    if (!copy.busy) return { faculty: copy.faculty, rooms, sections, own, genes: list => list };
    const teaching = new Map(), labs = new Map(), roomById = byId(rooms);
    copy.busy.forEach(b => {
      if (b.facultyId !== -1) teaching.set(b.facultyId, (teaching.get(b.facultyId) || []).concat(b.slotId));
      const room = roomById.get(b.roomId);
      if (room && room.type !== "online") labs.set(b.roomId + "@" + b.slotId, { room, slotId: b.slotId });
    });
    const faculty = copy.faculty.map(f => (f.shared ? Object.assign({}, f, { maxUnits: Math.max(0, f.maxUnits - f.unitsElsewhere),
      unavailableSlotIds: Array.from(new Set((f.unavailableSlotIds || []).concat(teaching.get(f.id) || []))) }) : f));
    const inSlot = new Map(), standIns = [], places = [];
    labs.forEach(({ room, slotId }) => {
      const n = inSlot.get(slotId) || 0;                             // one teacher without a name per laboratory in use at that time
      inSlot.set(slotId, n + 1);
      standIns.push({ id: -1 - standIns.length, subjectCode: "", subjectName: "", sectionName: "", requiredSpecialization: STAND_IN_AREA, roomTypeRequired: room.type,
        units: 0, enrolledStudents: 0, fixedSlotId: slotId, prerequisiteCode: null });
      places.push({ facultyId: STAND_IN_TEACHER - n, roomId: room.id, slotId });
    });
    const helpers = Array.from({ length: Math.max(0, ...inSlot.values()) }, (_, n) => ({ id: STAND_IN_TEACHER - n, name: "", specializations: [STAND_IN_AREA], maxUnits: 0,
      preferredDays: [], teachingTimes: [], unavailableSlotIds: [], preferredSlotIds: [] }));
    return { faculty: faculty.concat(helpers), rooms, sections: sections.concat(standIns), own, genes: list => padded(list, own).concat(places) };
  }
  // conflicts(copy, genes) -> E.countViolations for this copy. Subjects that have no class in the schedule yet come last, and
  // are not counted here (the list is longer than the schedule).
  function conflicts(copy, genes) {
    const view = engineView(Object.assign({}, copy, { sections: copy.sections.slice(0, genes.length) }));
    return E.countViolations(view.faculty, view.rooms, view.sections, SLOTS, view.genes(genes));
  }
  // A place for every subject: those without one yet are waiting.
  function padded(genes, n) {
    const out = genes.slice(0, n);
    while (out.length < n) out.push(newClass());
    return out;
  }
  // Their classes in a laboratory that another department uses at that time.
  function inTakenLab(copy, genes) {
    const labs = new Set((copy.busy || []).filter(b => b.roomId >= 0).map(b => b.roomId + "@" + b.slotId));
    return genes.map((g, i) => i).filter(i => placed(genes[i]) && labs.has(genes[i].roomId + "@" + genes[i].slotId));
  }
  // affected(copy, genes) -> the positions of the classes that need another place (those an update would move).
  function affected(copy, genes) {
    const view = engineView(copy), all = padded(genes, view.own);
    const bad = E.findConflictingIndices(view.faculty, view.rooms, view.sections, SLOTS, copy.busy ? view.genes(all) : all);
    return Array.from(new Set(Array.from(bad).filter(i => i < view.own).concat(inTakenLab(copy, all)))).sort((a, b) => a - b);
  }
  // repair(copy, genes, opts) -> what E.repairSchedule gives, for this copy. A chair's update never moves another class
  // (keepOthers): a class that fits nowhere keeps its place and is in `unplaced`.
  function repair(copy, genes, opts) {
    if (!copy.busy) return E.repairSchedule(copy.faculty, copy.rooms, copy.sections, SLOTS, genes, opts);
    const start = padded(genes, copy.sections.length), stay = new Set();
    for (;;) {
      // A class in a laboratory that is in use needs another one (or another time). One that then fits nowhere stays where it
      // is, in place of the stand-in, and the others are placed around it.
      const at = i => start[i].roomId + "@" + start[i].slotId, kept = new Set(Array.from(stay).map(at));
      const view = engineView(Object.assign({}, copy, { busy: copy.busy.map(b => (kept.has(b.roomId + "@" + b.slotId) ? Object.assign({}, b, { roomId: E.ONLINE_ROOM_ID }) : b)) }));
      const out = new Set(inTakenLab(copy, start).filter(i => !stay.has(i)));
      const input = start.map((g, i) => (out.has(i) ? { facultyId: g.facultyId, roomId: -1, slotId: g.slotId, isNew: true } : g));
      const r = E.repairSchedule(view.faculty, view.rooms, view.sections, SLOTS, view.genes(input), Object.assign({}, opts, { keepOthers: true }));
      const stuck = r.unplaced.filter(i => out.has(i));
      if (stuck.length) { stuck.forEach(i => stay.add(i)); continue; }
      const result = start.map((g, i) => (samePlace(r.genes[i], g) ? g : r.genes[i]));
      const unplaced = Array.from(new Set(r.unplaced.filter(i => i < view.own).concat(Array.from(stay).filter(i => result[i] === start[i])))).sort((a, b) => a - b);
      const changes = [];
      result.forEach((g, index) => { if (!samePlace(g, start[index])) changes.push({ index, from: start[index], to: g }); });
      const whole = engineView(copy), violations = conflicts(copy, result);
      return { genes: result, fitness: E.fitness(whole.faculty, whole.rooms, whole.sections, SLOTS, whole.genes(result)), convergence: r.convergence, violations, feasible: violations.total === 0,
        changes, affectedCount: affected(copy, genes).length, shiftedToMakeRoom: 0, unplaced };
    }
  }

  window.SchedDepartments = {
    DEFAULT_DEPARTMENTS, checkDepartments, cleanDepartments, newDepartmentId, findDepartment, departmentByName,
    departmentOf, programsOf, teacherDepartments, scopeOf, POSITIONS, positionRole, chairPlan, forChair, dataFor, mergeChair, sameTeachers, NO_DEPARTMENT,
    engineView, conflicts, affected, repair, OTHER, approvals, approvalsFor, lockedSubjects, keptSignoffs,
  };
})();
