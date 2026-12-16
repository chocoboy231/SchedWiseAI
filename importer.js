/* =====================================================================
   SchedWiseAI — SCHOOL DATA IMPORTER  (importer.js)
   ---------------------------------------------------------------------
   Turns a school's filled-in Excel template into the app's teachers,
   subjects and rooms, and checks every row first. It has no user
   interface and uses no library: app.jsx reads the .xlsx file (with the
   spreadsheet library) into plain rows, and this file does the rest, so
   it can be tested like engine.js (see tests/importer.test.js). It also
   writes and reads the list of class codes (OrangeApps, ClassIn), which
   changes only those.

   THE WORKBOOK
     Sheets "Faculty", "Subjects" and "Rooms", and, if it has one, "Deans and Program Chairs" (called "Chairs" before
     2026-12-03 and "Deans and Program Heads" before 2026-12-04, names still read): the Deans and Program Chairs
     (employee number, name, department and, optional, position), whose
     accounts can be made with the upload or, from a list of only them, on
     the Accounts page ("Instructions" is ignored). Row 1 of each sheet holds the column headers; columns
     are found by header NAME, so their order does not matter. A "*" in a
     header marks a required column and is ignored when matching.

   Everything is exposed as window.SchedImport (see the bottom).
   It needs engine.js (window.SchedEngine) to be loaded first, and
   departments.js (window.SchedDepartments) to read the chairs.
   ===================================================================== */
(function () {
  const E = window.SchedEngine;

  // ---------------------------------------------------------------------
  // THE TEMPLATE'S SHEETS AND COLUMNS
  // ---------------------------------------------------------------------
  const SHEETS = ["Faculty", "Subjects", "Rooms"];         // the school's data
  const ALL_SHEETS = SHEETS.concat("Chairs"), OPTIONAL_SHEETS = ["Rooms", "Chairs"];
  // The Deans and Program Chairs' sheet is called so in the template; its names before ("Deans and Program Heads", "Chairs")
  // are read the same way. Inside, its key stays "Chairs". knownSheet(name): the template sheet a workbook's sheet is (that
  // key), or undefined.
  const DEANS_SHEET = "Deans and Program Chairs", OLD_DEANS_SHEETS = ["Deans and Program Heads", "Chairs"];
  const knownSheet = name => ([DEANS_SHEET].concat(OLD_DEANS_SHEETS).some(n => canonical(n) === canonical(name)) ? "Chairs" : SHEETS.find(s => canonical(s) === canonical(name)));
  // How errors and notes name it: as the file does, so that the person finds it.
  const deansLabel = name => OLD_DEANS_SHEETS.find(n => canonical(n) === canonical(name || "")) || DEANS_SHEET;
  const LIMITS = { maxFileBytes: 5 * 1024 * 1024, maxRows: 2000, maxText: 120 };
  const MAX_ROWS = { Chairs: 500 };                        // the other sheets: LIMITS.maxRows
  const column = (header, key, more) => Object.assign({ key, header, required: header.endsWith("*") }, more);
  const COLUMNS = {
    Faculty: [
      // The name in parts (2026-12-12). An older file has one Name column instead (OLD_COLUMNS), so these two are not
      // required when it is there ("or").
      column("Last name *", "lastName", { or: "name" }), column("First name *", "firstName", { or: "name" }), column("Middle name", "middleName"),
      column("ID number", "idNumber"), column("Subject areas *", "subjectAreas"),
      column("Employment status", "employmentStatus"),
      column("Preferred days", "preferredDays"), column("Not available", "notAvailable"), column("Teaching time", "teachingTime"),
      column("Preferred time slots", "preferredTimeSlots"),
    ],
    Subjects: [
      column("Subject code *", "code"), column("Program", "program"), column("Subject name", "name"), column("Section *", "section"),
      // Lecture units and Lab units (2026-12-13) replace Units and Class type; an older file has those instead (OLD_COLUMNS).
      column("Lecture units *", "lectureUnits", { or: "units" }), column("Lab units *", "labUnits", { or: "units" }), column("Subject area *", "subjectArea"),
      column("Students *", "students"), column("Year level *", "yearLevel"), column("Semester *", "semester"),
      column("School year", "schoolYear"), column("Category", "category"), column("Fixed day", "fixedDay"),
      column("Fixed period", "fixedPeriod"), column("Prerequisite", "prerequisite"),
    ].concat(E.PLATFORMS.map(p => column(p.header, p.key))),
    Rooms: [column("Room name *", "name"), column("Capacity *", "capacity")],
    // Position (Dean or Program Chair) is last and optional: an older sheet is the first three columns. The name in parts
    // (2026-12-17); an older sheet has one Name column instead (OLD_COLUMNS).
    Chairs: [column("Employee No. *", "employeeNo"), column("Last name *", "lastName", { or: "name" }), column("First name *", "firstName", { or: "name" }),
      column("Middle name", "middleName"), column("Department *", "department"), column("Position", "position")],
  };
  // Columns of an older workbook, not in the template: Name (before 2026-12-12) is still read, as the teacher's whole name;
  // an error in it names it as the file does. Max units and Max hours are not read: the Employment status sets a teacher's
  // maximum (E.maxHoursOf), and no one may type another; the note says so.
  const notRead = h => column(h, "maxHours", { note: "The column '" + h + "' is not read: a teacher's maximum hours come from the Employment status (Full-time "
    + E.MAX_HOURS["Full-time"] + ", Part-time " + E.MAX_HOURS["Part-time"] + ")." });
  const OLD_COLUMNS = { Faculty: [
    column("Name", "name", { note: "The column 'Name' is read as the whole name (the template now has Last name, First name and Middle name)." }),
    notRead("Max units"), notRead("Max hours")],
    Chairs: [column("Name", "name", { note: "The column 'Name' is read as the whole name (the template now has Last name, First name and Middle name)." })],
    // Units and Class type (before 2026-12-13): a Laboratory class's units were all lab units, as E.hoursOf counted them then.
    Subjects: [column("Units", "units"), column("Class type", "classType", { note: "The columns 'Units' and 'Class type' are from an older template: a Laboratory class's units are read as lab units (3 hours each), an Online class's as lecture units (1 hour each)." })] };
  const allColumns = sheet => COLUMNS[sheet].concat(OLD_COLUMNS[sheet] || []);

  // ---------------------------------------------------------------------
  // VALUE READERS
  // Each returns { value } (or { days } / { ids }) when the cell is fine,
  // or { error } with a plain-language sentence saying what to write.
  // ---------------------------------------------------------------------

  // canonical("  Max   Units * ") -> "max units": used to compare names, headers and choices.
  function canonical(text) {
    return String(text == null ? "" : text).replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  // A whole number from min to max, typed as a number (35, 35.0) or as text (" 35 ").
  function parseWholeNumber(value, min, max) {
    const fail = { error: "Use a whole number from " + min + " to " + max + "." };
    let n;
    if (typeof value === "number") n = value;
    else {
      const s = String(value == null ? "" : value).trim();
      if (!/^-?\d+(\.0+)?$/.test(s)) return fail;
      n = Number(s);
    }
    return Number.isInteger(n) && n >= min && n <= max ? { value: n } : fail;
  }

  // Lookup tables keyed by text from the file have no prototype, so a cell holding "constructor"
  // or "__proto__" is an ordinary key instead of something every JavaScript object already has.
  const dict = entries => Object.assign(Object.create(null), entries);

  // "mon" / "monday" -> "Mon" (Monday to Saturday only; classes are never on Sunday).
  const DAY_BY_NAME = dict();
  const FULL_DAY_NAMES = { Mon: "monday", Tue: "tuesday", Wed: "wednesday", Thu: "thursday", Fri: "friday", Sat: "saturday" };
  E.DAYS.forEach(d => { DAY_BY_NAME[d.toLowerCase()] = d; DAY_BY_NAME[FULL_DAY_NAMES[d]] = d; });
  function dayError(word) {
    return /^sun(day)?$/.test(word) ? "Classes are not held on Sunday. Use Mon to Sat."
      : "'" + word + "' is not a day. Use Mon to Sat (or Monday to Saturday).";
  }
  const splitList = text => String(text == null ? "" : text).split(/[;,]/).map(s => canonical(s)).filter(Boolean);

  // "fri; Monday ;WED" -> ["Mon", "Wed", "Fri"] (Monday-to-Saturday order, no repeats).
  function parseDayList(text) {
    const found = new Set();
    for (const word of splitList(text)) {
      if (!DAY_BY_NAME[word]) return { error: dayError(word) };
      found.add(DAY_BY_NAME[word]);
    }
    return { days: E.DAYS.filter(d => found.has(d)) };
  }

  // Teaching time: "Evening" / "morning; afternoon" / "Daytime" -> the parts of the day the teacher
  // teaches in, in day order (see E.TEACHING_TIMES). Blank, "Any time" or all three -> [] (any time).
  const TIME_WORDS = dict({
    morning: ["Morning"], afternoon: ["Afternoon"], noon: ["Afternoon"], evening: ["Evening"], night: ["Evening"],
    daytime: ["Morning", "Afternoon"], day: ["Morning", "Afternoon"],
    any: [], "any time": [], anytime: [], "all day": [], "whole day": [],
  });
  const TIME_NAMES = E.TEACHING_TIMES.map(t => t.name);
  function parseTeachingTime(text) {
    const found = new Set();
    for (const word of splitList(text)) {
      if (!TIME_WORDS[word]) return { error: "'" + word + "' is not a teaching time. Use Morning, Afternoon (or Noon), Evening or Daytime, separated by ; (or leave it empty for any time)." };
      TIME_WORDS[word].forEach(t => found.add(t));
    }
    const times = TIME_NAMES.filter(t => found.has(t));
    return { times: times.length === TIME_NAMES.length ? [] : times };
  }
  // The inverse: ["Morning", "Evening"] -> "Morning; Evening"; [] -> "" (any time).
  const formatTeachingTime = times => TIME_NAMES.filter(t => (times || []).includes(t)).join("; ");

  // Time-slot ids by day and period, from the engine's slot list.
  const SLOTS = E.buildTimeSlots();
  const slotId = (day, period) => SLOTS.find(t => t.day === day && t.period === period).id;
  const SLOT_ENTRY = /^([a-z]+)(?:\s*p\s*(\d{1,2})(?:\s*-\s*p?\s*(\d{1,2}))?)?$/;   // period numbers are checked below

  // "Sat; Mon P1; Fri P4-P6" -> the slot ids of all of Saturday, Monday period 1, and Friday periods 4 to 6.
  function parseSlotList(text) {
    const ids = new Set();
    for (const entry of splitList(text)) {
      const m = entry.match(SLOT_ENTRY);
      const day = m && DAY_BY_NAME[m[1]];
      if (!m || !day) {
        if (m && /^sun(day)?$/.test(m[1])) return { error: dayError(m[1]) };
        return { error: "'" + entry + "' is not understood. Write a whole day (Sat), one period (Mon P1) or a range (Fri P4-P6), with periods 1 to " + E.PERIODS + "." };
      }
      const from = m[2] ? Number(m[2]) : 1, to = m[3] ? Number(m[3]) : (m[2] ? from : E.PERIODS);
      if (from < 1 || to > E.PERIODS) return { error: "'" + entry + "' is not understood. Write a whole day (Sat), one period (Mon P1) or a range (Fri P4-P6), with periods 1 to " + E.PERIODS + "." };
      if (to < from) return { error: "'" + entry + "': the range must go from the earlier period to the later one." };
      for (let p = from; p <= to; p++) ids.add(slotId(day, p));
    }
    return { ids: Array.from(ids).sort((a, b) => a - b) };
  }

  // The inverse of parseSlotList: ids -> "Mon P1-P2; Fri P4-P6", a full day as "Sat".
  function formatSlotList(ids) {
    const byDay = {};
    (ids || []).forEach(sid => { const t = SLOTS.find(s => s.id === sid); if (t) (byDay[t.day] = byDay[t.day] || []).push(t.period); });
    const parts = [];
    E.DAYS.forEach(day => {
      const ps = Array.from(new Set(byDay[day] || [])).sort((a, b) => a - b);
      if (!ps.length) return;
      if (ps.length === E.PERIODS) { parts.push(day); return; }
      for (let i = 0; i < ps.length; i++) {
        let j = i;
        while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
        parts.push(day + " P" + ps[i] + (j > i ? "-P" + ps[j] : ""));
        i = j;
      }
    });
    return parts.join("; ");
  }

  // 2, "2", "2nd", "2nd Year", "Year 2" -> 2 (1 to 4).
  function parseYearLevel(value) {
    const s = canonical(value);
    const m = s.match(/^([1-4])(?:st|nd|rd|th)?(?: year)?$/) || s.match(/^year ([1-4])$/);
    return m ? { value: Number(m[1]) } : { error: "Use a year level from 1 to 4." };
  }

  // 1, "1st", "First", "2nd semester", "Second Semester" -> "1st Semester" / "2nd Semester".
  function parseSemester(value) {
    const s = canonical(value).replace(/ sem(ester)?$/, "");
    if (["1", "1st", "first"].includes(s)) return { value: "1st Semester" };
    if (["2", "2nd", "second"].includes(s)) return { value: "2nd Semester" };
    return { error: "Use 1st or 2nd semester." };
  }

  // "2026-2027", "2026 – 2027" -> "2026–2027" (the app writes school years with an en dash).
  function parseSchoolYear(value) {
    const m = String(value == null ? "" : value).trim().match(/^(\d{4})\s*[-–—]\s*(\d{4})$/);
    if (!m || Number(m[2]) !== Number(m[1]) + 1) return { error: "Use a school year like 2026-2027." };
    return { value: m[1] + "–" + m[2] };
  }

  // One code cell (a class's code on a platform, see E.PLATFORMS) as text: { value } ("" when empty) or { error }.
  //   value: the cell as Excel stores it; shown: as Excel shows it (123 may be shown as 00123, which is then
  //   the code; 1.2E+14, 20,230,145 and #### are not); date: what Excel shows when it holds a date.
  function readCode(value, shown, date) {
    if (date != null) return { error: "Excel changed this code into a date (" + date + "). Format the column as Text and type it again." };
    let text = value;
    if (typeof value === "number") {
      if (Math.abs(value) >= 1e15) return { error: "Excel keeps only the first 15 digits of a number. Format the column as Text and type the code again." };
      const asShown = E.cleanCode(shown);
      text = /^\d+$/.test(asShown) && Number(asShown) === value ? asShown : String(value);
    }
    const code = E.cleanCode(text), problem = E.checkCode(code);
    return problem ? { error: problem } : { value: code };
  }

  // ---------------------------------------------------------------------
  // parseWorkbook(sheets, options) — the whole check, and the app's data model
  //   sheets: { "Faculty": rows, "Subjects": rows, ... } where rows[0] is Excel
  //           row 1 (the headers) and rows[i] is Excel row i + 1.
  //   options.schoolYear: used when a subject's School year is blank
  //           (default: the current school year).
  //   options.shown: { "Faculty": rows } of the cells' texts as Excel shows them (an ID number
  //           stored as 123 may be shown as 00123); options.dates: { "Faculty": { "r:c": text } }
  //           for cells Excel holds as dates (row and column counted from 0). Both may be left out.
  //   options.departments, options.accounts: what the Chairs sheet is checked against (default: the
  //           departments a new database starts with, and no accounts).
  // Returns { ok, data, chairs, roster, counts, errors, warnings, notes }. Each problem is
  // { sheet, row, column, message }, with the row number Excel shows.
  // data is null whenever there is an error: an upload is all or nothing.
  // chairs: [{ employeeNo, name, department, position }], whose accounts can be made; not part of the data.
  // roster: the Faculty sheet's teachers as they are kept for later (data.facultyRoster, see rosterOf); empty on an error.
  // ---------------------------------------------------------------------
  const isBlank = v => v == null || (typeof v === "string" && v.trim() === "");
  const cellText = v => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());   // 101 -> "101"
  const label = c => c.header.replace(/\s*\*\s*$/, "");                               // "Subject areas *" -> "Subject areas"
  const plural = (n, one, many) => n + " " + (n === 1 ? one : many);
  const EMPLOYMENT = dict({ fulltime: "Full-time", parttime: "Part-time" });   // Contractual, no longer used, is read as Part-time

  // readTable(sheet, rows, { shown, dates }, add): one sheet's rows by its columns, or null when it cannot be read (an error
  // says why): [{ row, has(key), get(key), shown(key), date(key) }]. Blank and EXAMPLE rows are skipped.
  // add("error" or "note", row, column, message).
  function readTable(sheet, rows, { shown, dates }, add, name) {         // name: how messages call the sheet (default: sheet)
    const index = {}, labels = {};
    (rows[0] || []).forEach((h, i) => {
      if (isBlank(h)) return;
      const col = allColumns(sheet).find(c => canonical(c.header) === canonical(h));
      if (!col) add("note", 1, cellText(h), "The column '" + cellText(h) + "' is not used, so it was ignored.");
      else if (index[col.key] === undefined) {
        index[col.key] = i; labels[col.key] = label(col);
        if (col.note) add("note", 1, cellText(h), col.note);
      }
    });
    const dataRows = [], most = MAX_ROWS[sheet] || LIMITS.maxRows;
    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i] || [];
      if (!cells.every(isBlank)) dataRows.push({ row: i + 1, cells });
    }
    if (dataRows.length > most) {
      add("error", null, null, "The " + (name || sheet) + " sheet has " + dataRows.length + " rows. At most " + most + " are allowed.");
      return null;
    }
    const missing = COLUMNS[sheet].filter(c => c.required && index[c.key] === undefined && !(c.or && index[c.or] !== undefined));
    missing.forEach(c => add("error", 1, label(c), "The required column '" + label(c) + "' is missing from row 1."));
    if (missing.length) return null;
    const first = COLUMNS[sheet][0], idKey = index[first.key] === undefined && first.or ? first.or : first.key;   // Last name (or Name), Subject code, Room name, Employee No.
    const kept = dataRows.filter(d => !/^example/i.test(cellText(d.cells[index[idKey]])));
    const examples = dataRows.length - kept.length;
    if (examples) add("note", null, null, plural(examples, "example row", "example rows") + " skipped.");
    return kept.map(d => ({ row: d.row, has: key => index[key] !== undefined, label: key => labels[key],
      get: key => (index[key] === undefined ? null : d.cells[index[key]]),
      shown: key => (index[key] === undefined ? null : ((shown || [])[d.row - 1] || [])[index[key]]),
      date: key => (index[key] === undefined ? undefined : (dates || {})[(d.row - 1) + ":" + index[key]]) }));
  }
  // A number such as an ID number as Excel shows it, when that is one (00123 keeps its zeros; 1.2E+14 and 20,230,145 are not).
  function numberText(r, key) {
    const shown = E.cleanIdNumber(r.shown(key));
    return shown && !E.checkIdNumber(shown) ? shown : E.cleanIdNumber(r.get(key));
  }
  // readChairs(table, options, teachers, fail): the Chairs sheet's rows, and what they mean (SchedDepartments.chairPlan, which
  // gives each bad row one error). fail(row, message).
  function readChairs(table, options, teachers, fail) {
    const D = window.SchedDepartments, rows = [], problems = [];
    table.forEach(r => {
      const date = r.date("employeeNo");
      if (date !== undefined) { problems.push([r.row, "Excel changed this Employee No. into a date (" + date + "). Format the column as Text and type it again."]); return; }
      rows.push({ row: r.row, employeeNo: numberText(r, "employeeNo"), name: cellText(r.get("name")),
        ...Object.fromEntries(["lastName", "firstName", "middleName"].map(k => [k, cellText(r.get(k))]).filter(([, v]) => v)), department: cellText(r.get("department")), position: cellText(r.get("position")) });
    });
    const plan = D.chairPlan(rows, (options && options.accounts) || [], (options && options.departments) || D.DEFAULT_DEPARTMENTS, { teachers });
    plan.errors.forEach(e => problems.push([rows[e.row - 1].row, e.message]));
    problems.sort((a, b) => a[0] - b[0]).forEach(([row, message]) => fail(row, message));
    return { rows, make: plan.make, kept: plan.kept.map(k => Object.assign(k, { row: rows[k.row - 1].row })) };
  }

  // rosterOf(faculty): the Faculty sheet's teachers as the roster kept with the school's data (data.facultyRoster), so
  // that Add Faculty can choose a teacher and take their ID number and details from the workbook later. The values
  // are the ones the upload put in the Faculty list, without the fields the app works out (id, maxUnits) or the
  // removed requests' preferredSlotIds; a teacher from an older file keeps the whole name and no parts. Lists are
  // copied, so changing the roster never changes the Faculty list.
  const ROSTER_FIELDS = ["name", "lastName", "firstName", "middleName", "idNumber", "specializations", "employmentStatus",
    "preferredDays", "unavailableSlotIds", "preferredTimeSlotIds", "teachingTimes"];
  function rosterOf(faculty) {
    return faculty.map(f => {
      const out = {};
      ROSTER_FIELDS.forEach(k => {
        const v = f[k];
        if (v === undefined) return;
        out[k] = Array.isArray(v) ? v.slice() : v;
      });
      return out;
    });
  }
  function parseWorkbook(sheets, options) {
    const defaultSchoolYear = (options && options.schoolYear) || E.currentSchoolYear();
    const errors = [], warnings = [], notes = [];
    const add = (list, sheet, row, column, message) => list.push({ sheet, row, column, message });

    // 1. Find the sheets by name; others are ignored (Instructions silently).
    const found = {};
    let deans = DEANS_SHEET;
    Object.keys(sheets || {}).forEach(name => {
      const known = knownSheet(name);
      if (known) { if (!found[known]) { found[known] = sheets[name] || []; if (known === "Chairs") deans = deansLabel(name); } }
      else if (canonical(name) !== "instructions") add(notes, null, null, null, "The sheet '" + name + "' is not used, so it was ignored.");
    });
    ["Faculty", "Subjects"].forEach(s => { if (!found[s]) add(errors, s, null, null, "The workbook has no '" + s + "' sheet. Use the template from Settings."); });

    // 2. For each sheet: match the header row, check the size, skip blank and EXAMPLE rows.
    const tables = {};      // sheet -> [{ row, get(key) }], or null when the sheet cannot be read
    ALL_SHEETS.forEach(sheet => {
      const rows = found[sheet], of = list => (options && options[list] && options[list][sheet]) || null;
      if (!rows) { tables[sheet] = OPTIONAL_SHEETS.includes(sheet) ? [] : null; return; }
      tables[sheet] = readTable(sheet, rows, { shown: of("shown"), dates: of("dates") }, (kind, row, col, message) => add(kind === "error" ? errors : notes, sheet === "Chairs" ? deans : sheet, row, col, message), sheet === "Chairs" ? deans : sheet);
    });
    if (tables.Faculty && !tables.Faculty.length) add(errors, "Faculty", null, null, "The Faculty sheet has no teachers (EXAMPLE rows are skipped).");
    if (tables.Subjects && !tables.Subjects.length) add(errors, "Subjects", null, null, "The Subjects sheet has no subjects (EXAMPLE rows are skipped).");

    // Helpers for reading one cell of one row; each records its own error.
    function reader(sheet, r) {
      const col = key => r.label(key) || label(allColumns(sheet).find(c => c.key === key));   // as the file names it
      const fail = (key, message) => { add(errors, sheet, r.row, col(key), message); return undefined; };
      return {
        fail,
        text(key, required) {
          const v = cellText(r.get(key));
          if (!v) return required ? fail(key, "This cell is required.") : "";
          if (v.length > LIMITS.maxText) return fail(key, "This text is longer than " + LIMITS.maxText + " characters.");
          return v;
        },
        number(key, min, max) {
          if (isBlank(r.get(key))) return fail(key, "This cell is required.");
          const p = parseWholeNumber(r.get(key), min, max);
          return p.error ? fail(key, p.error) : p.value;
        },
        parsed(key, parse, required) {
          if (isBlank(r.get(key))) return required ? fail(key, "This cell is required.") : null;
          const p = parse(r.get(key));
          return p.error ? fail(key, p.error) : p;
        },
      };
    }

    // Subject areas keep the spelling of their first appearance (Faculty first, then Subjects).
    const areaSpelling = dict();
    function area(sheet, row, column, written) {
      const key = canonical(written);
      if (!areaSpelling[key]) areaSpelling[key] = written;
      else if (areaSpelling[key] !== written) add(notes, sheet, row, column, "Subject area '" + written + "' was treated as '" + areaSpelling[key] + "', its first spelling.");
      return areaSpelling[key];
    }
    const counts = { faculty: 0, sections: 0, rooms: 0 };
    const defaults = { idNumber: 0, preferredDays: 0, teachingTime: 0, employment: 0, contractual: 0, schoolYear: 0, category: 0, program: 0 };

    // 3. Faculty
    const idRow = dict();
    function idNumber(r, x) {
      const date = r.date("idNumber");
      if (date !== undefined) { x.fail("idNumber", "Excel changed this ID number into a date (" + date + "). Format the column as Text and type it again."); return ""; }
      const id = numberText(r, "idNumber");
      const problem = E.checkIdNumber(id), key = E.idNumberKey(id);
      if (problem) { x.fail("idNumber", problem); return ""; }
      if (!id) { if (r.has("idNumber")) defaults.idNumber++; return ""; }
      if (idRow[key]) x.fail("idNumber", "Another teacher on row " + idRow[key] + " has the same ID number.");
      else idRow[key] = r.row;
      return id;
    }
    const faculty = [], teacherRow = dict(), facultyRows = [];
    (tables.Faculty || []).forEach(r => {
      counts.faculty++;
      facultyRows.push(r.row);
      const x = reader("Faculty", r);
      // The name: First Middle Last from its parts, or the whole Name of an older file (or of a teacher without parts in a
      // downloaded one: both parts empty there).
      const whole = isBlank(r.get("lastName")) && isBlank(r.get("firstName")) && r.has("name") && (!isBlank(r.get("name")) || !r.has("lastName"));
      const nameKey = whole ? "name" : "lastName";
      let name, parts = {};
      if (whole) name = x.text("name", true);
      else {
        const lastName = x.text("lastName", true), firstName = x.text("firstName", true), middleName = x.text("middleName", false);
        if (lastName && firstName) {
          parts = { lastName, firstName, ...(middleName ? { middleName } : {}) };
          name = E.fullName(parts);
          if (name.length > LIMITS.maxText) name = x.fail("lastName", "The whole name (" + name + ") is longer than " + LIMITS.maxText + " characters.");
        }
      }
      if (name !== undefined && name) {
        const key = canonical(name);
        if (teacherRow[key]) x.fail(nameKey, "Another teacher on row " + teacherRow[key] + " has the same name. Names must be different, because a teacher's sign-in account is linked by name.");
        else teacherRow[key] = r.row;
      }
      const teacherId = idNumber(r, x);
      const areasText = x.text("subjectAreas", true);
      const areas = [];
      if (areasText) {
        areasText.split(";").map(a => a.trim()).filter(Boolean).forEach(a => {
          const spelled = area("Faculty", r.row, "Subject areas", a);
          if (!areas.includes(spelled)) areas.push(spelled);
        });
        if (!areas.length) x.fail("subjectAreas", "This cell is required.");
      }
      let employmentStatus = "Full-time";
      const status = cellText(r.get("employmentStatus"));
      const statusKey = canonical(status).replace(/[\s-]/g, "");
      if (!status) defaults.employment++;
      else if (statusKey === "contractual") { employmentStatus = "Part-time"; defaults.contractual++; }
      else if (EMPLOYMENT[statusKey]) employmentStatus = EMPLOYMENT[statusKey];
      else x.fail("employmentStatus", "Use Full-time or Part-time.");
      const days = x.parsed("preferredDays", parseDayList, false);
      if (days === null || (days && !days.days.length)) defaults.preferredDays++;
      const away = x.parsed("notAvailable", parseSlotList, false);
      const teaching = x.parsed("teachingTime", parseTeachingTime, false);
      const preferredSlots = x.parsed("preferredTimeSlots", parseSlotList, false);
      if (teaching === null || (teaching && !teaching.times.length)) defaults.teachingTime++;
      faculty.push({
        id: faculty.length, name, ...parts, ...(teacherId ? { idNumber: teacherId } : {}), specializations: areas, maxUnits: E.maxHoursOf(employmentStatus),
        preferredDays: days && days.days.length ? days.days : E.DAYS.slice(),
        unavailableSlotIds: away ? away.ids : [], preferredSlotIds: [], preferredTimeSlotIds: preferredSlots ? preferredSlots.ids : [], employmentStatus,
        teachingTimes: teaching ? teaching.times : [],
      });
    });

    // 4. Subjects
    const sections = [], offeredRow = dict(), subjectRows = [];
    (tables.Subjects || []).forEach(r => {
      counts.sections++;
      subjectRows.push(r.row);
      const x = reader("Subjects", r);
      const subjectCode = x.text("code", true);
      const sectionName = x.text("section", true);
      if (subjectCode && sectionName) {
        const key = canonical(subjectCode) + "|" + canonical(sectionName);
        if (offeredRow[key]) x.fail("section", subjectCode + " is already offered to section " + sectionName + " on row " + offeredRow[key] + ".");
        else offeredRow[key] = r.row;
      }
      let program = x.text("program", false);
      if (program === "" && sectionName) {
        const prefix = sectionName.includes("-") ? sectionName.split("-")[0].trim() : "";
        if (prefix) { program = prefix; defaults.program++; }
        else x.fail("program", "Enter the program, or write the section as PROGRAM-SECTION (for example BSIT-2A).");
      }
      const subjectName = x.text("name", false);
      // A lab unit is 3 hours a week and a lecture unit 1 (E.hoursOf); a class with lab units needs a laboratory.
      const newUnits = r.has("lectureUnits") || r.has("labUnits");
      let units, labUnits, roomTypeRequired;
      if (newUnits) {
        const lecture = x.number("lectureUnits", 0, 10), lab = x.number("labUnits", 0, 10);
        if (lecture !== undefined && lab !== undefined) {
          if (lecture + lab < 1 || lecture + lab > 10) x.fail("lectureUnits", "Lecture units and Lab units together must be 1 to 10.");
          else { units = lecture + lab; labUnits = lab; roomTypeRequired = lab > 0 ? "laboratory" : "online"; }
        }
      } else units = x.number("units", 1, 10);
      const areaText = x.text("subjectArea", true);
      const requiredSpecialization = areaText ? area("Subjects", r.row, "Subject area", areaText) : areaText;
      if (!newUnits) {
        const type = canonical(r.get("classType"));
        if (!type) x.fail("classType", "This cell is required.");
        else if (type === "online" || type === "laboratory") roomTypeRequired = type;
        else x.fail("classType", "Use Online or Laboratory.");
        if (units !== undefined && roomTypeRequired) labUnits = roomTypeRequired === "laboratory" ? units : 0;
      }
      const enrolledStudents = x.number("students", 1, 300);
      const year = x.parsed("yearLevel", parseYearLevel, true);
      const semester = x.parsed("semester", parseSemester, true);
      let schoolYear = defaultSchoolYear;
      const sy = x.parsed("schoolYear", parseSchoolYear, false);
      if (sy === null) defaults.schoolYear++; else if (sy) schoolYear = sy.value;
      let category = "Major";
      const cat = canonical(r.get("category"));
      if (!cat) defaults.category++;
      else if (cat === "major" || cat === "minor") category = cat === "major" ? "Major" : "Minor";
      else x.fail("category", "Use Major or Minor.");
      let fixedSlotId = null;
      const dayBlank = isBlank(r.get("fixedDay")), periodBlank = isBlank(r.get("fixedPeriod"));
      if (dayBlank !== periodBlank) x.fail(dayBlank ? "fixedDay" : "fixedPeriod", "Give both Fixed day and Fixed period, or leave both empty.");
      else if (!dayBlank) {
        const day = DAY_BY_NAME[canonical(r.get("fixedDay"))];
        const period = parseWholeNumber(r.get("fixedPeriod"), 1, E.PERIODS);
        if (!day) x.fail("fixedDay", dayError(canonical(r.get("fixedDay"))));
        else if (period.error) x.fail("fixedPeriod", period.error);
        else fixedSlotId = slotId(day, period.value);
      }
      const prerequisite = x.text("prerequisite", false);
      const codes = {};
      E.PLATFORMS.forEach(p => {
        const c = readCode(r.get(p.key), r.shown(p.key), r.date(p.key));
        if (c.error) x.fail(p.key, c.error); else codes[p.key] = c.value;
      });
      sections.push(E.withCodes({
        id: sections.length, subjectCode, subjectName, sectionName, program, units, labUnits, requiredSpecialization, roomTypeRequired,
        enrolledStudents, yearLevel: year && year.value, semester: semester && semester.value, schoolYear, category,
        fixedSlotId, prerequisiteCode: prerequisite || null,
      }, codes));
    });

    // 5. Rooms (all laboratories; online classes need none)
    const rooms = [], roomRow = dict();
    (tables.Rooms || []).forEach(r => {
      counts.rooms++;
      const x = reader("Rooms", r);
      const name = x.text("name", true);
      if (name) {
        const key = canonical(name);
        if (roomRow[key]) x.fail("name", "Another room on row " + roomRow[key] + " has the same name.");
        else roomRow[key] = r.row;
      }
      rooms.push({ id: rooms.length, name, type: "laboratory", capacity: x.number("capacity", 1, 300) });
    });

    // 5b. Chairs (a sheet an older workbook does not have): the Deans and Program Chairs, whose accounts the upload can make
    const chairs = readChairs(tables.Chairs || [], options, faculty, (row, message) => add(errors, deans, row, null, message)).rows;
    if (found.Chairs) counts.chairs = (tables.Chairs || []).length;

    // 6. One note per kind of default used, so nothing changes silently.
    if (defaults.idNumber) add(notes, "Faculty", null, null, plural(defaults.idNumber, "teacher has", "teachers have") + " no ID number.");
    if (defaults.preferredDays) add(notes, "Faculty", null, null, plural(defaults.preferredDays, "teacher has", "teachers have") + " no preferred days: all days used.");
    if (defaults.teachingTime) add(notes, "Faculty", null, null, plural(defaults.teachingTime, "teacher has", "teachers have") + " no teaching time: they can be scheduled at any time of day.");
    if (defaults.employment) add(notes, "Faculty", null, null, plural(defaults.employment, "teacher has", "teachers have") + " no employment status: Full-time used.");
    if (defaults.contractual) add(notes, "Faculty", null, null, plural(defaults.contractual, "teacher was", "teachers were") + " Contractual: Part-time used.");
    if (defaults.program) add(notes, "Subjects", null, null, plural(defaults.program, "subject has", "subjects have") + " no program: it was taken from the section name (BSIT-2A → BSIT).");
    if (defaults.schoolYear) add(notes, "Subjects", null, null, plural(defaults.schoolYear, "subject has", "subjects have") + " no school year: " + defaultSchoolYear + " used.");
    if (defaults.category) add(notes, "Subjects", null, null, plural(defaults.category, "subject has", "subjects have") + " no category: Major used.");

    const ok = errors.length === 0;
    if (ok) addWarnings(faculty, sections, rooms, facultyRows, subjectRows, (sheet, row, column, message) => add(warnings, sheet, row, column, message));
    return { ok, data: ok ? { faculty, sections, rooms } : null, chairs: ok ? chairs.map(({ employeeNo, name, lastName, firstName, middleName, department, position }) => ({ employeeNo, name, lastName, firstName, middleName, department, position })) : [],
      roster: ok ? rosterOf(faculty) : [], counts, errors, warnings, notes };
  }

  // parseChairs(sheets, options): a list of only the Deans and Program Chairs (the Accounts page): the sheet "Deans and
  // Program Chairs" (or one of its older names), or the first.
  //   options: departments, accounts, teachers (the Faculty list), and shown and dates as for parseWorkbook, by the file's own
  //   sheet names.
  // Returns { ok, errors, notes, rows: [{ row, employeeNo, name, lastName, firstName, middleName, department, position }], make, kept }
  // (SchedDepartments.chairPlan). With an error nobody is made: a list is all or nothing.
  const chairsSheet = names => names.find(n => knownSheet(n) === "Chairs") || names[0];
  function parseChairs(sheets, options) {
    const errors = [], notes = [], sheet = chairsSheet(Object.keys(sheets || {})), given = (sheet !== undefined && sheets[sheet]) || [];
    const add = (kind, row, col, message) => (kind === "error" ? errors : notes).push({ sheet: deansLabel(sheet), row, column: col, message });
    const of = list => (options && options[list] && options[list][sheet]) || null;
    const headers = (given[0] || []).map(canonical);
    let out = { rows: [], make: [], kept: [] };
    if (!COLUMNS.Chairs.filter(c => c.required).every(c => headers.includes(canonical(c.header)) || (c.or && headers.includes("name")))) add("error", 1, null, "The first row needs the columns Employee No., Last name, First name and Department. Use Download template to get them.");
    else {
      const table = readTable("Chairs", given, { shown: of("shown"), dates: of("dates") }, add, deansLabel(sheet));
      if (table && !table.length) add("error", null, null, "The list has no Deans or Program Chairs (EXAMPLE rows are skipped).");
      if (table) out = readChairs(table, options, (options && options.teachers) || [], (row, message) => add("error", row, null, message));
    }
    return Object.assign({ ok: !errors.length, errors, notes }, errors.length ? { rows: out.rows, make: [], kept: [] } : out);
  }

  // Warnings: things that will not stop the upload but will show up in the schedule.
  function addWarnings(faculty, sections, rooms, facultyRows, subjectRows, warn) {
    const teachersByArea = dict();
    faculty.forEach(f => f.specializations.forEach(a => (teachersByArea[a] = teachersByArea[a] || []).push(f)));
    const neededAreas = new Set(sections.map(s => s.requiredSpecialization));
    const codes = new Set(sections.map(s => canonical(s.subjectCode)));
    const largestLab = rooms.reduce((m, r) => Math.max(m, r.capacity), 0);
    const name = s => s.subjectCode + " (" + s.sectionName + ")";
    sections.forEach((s, i) => {
      const row = subjectRows[i], teachers = teachersByArea[s.requiredSpecialization] || [];
      if (!teachers.length)
        warn("Subjects", row, "Subject area", "No teacher has the subject area '" + s.requiredSpecialization + "', so " + name(s) + " will show as Cannot be scheduled.");
      if (s.roomTypeRequired === "laboratory" && rooms.length && s.enrolledStudents > largestLab)
        warn("Subjects", row, "Students", name(s) + " has " + s.enrolledStudents + " students, but the largest lab seats " + largestLab + ", so it will show as Cannot be scheduled.");
      if (s.prerequisiteCode && !codes.has(canonical(s.prerequisiteCode)))
        warn("Subjects", row, "Prerequisite", "The prerequisite '" + s.prerequisiteCode + "' is not a subject code in the Subjects sheet.");
      // Real class lengths: a meeting must fit a day, and a fixed time is the start of the first meeting.
      const needs = E.needsOf(s), long = needs.some(n => n.halves > E.HALVES);
      const from = s.fixedSlotId == null || long ? -1 : E.startOfPeriod(s.fixedSlotId), late = from >= 0 && !E.fits(from, needs[0].halves);
      if (long)
        warn("Subjects", row, "Lab units", name(s) + " has a meeting longer than a school day, so it will show as Cannot be scheduled.");
      if (late)
        warn("Subjects", row, "Fixed period", name(s) + " cannot start at its fixed time: it would end after 8:30 PM, so it will show as Cannot be scheduled.");
      if (from >= 0 && !late && teachers.length && teachers.every(f => E.blockedAt(f, from, needs[0].halves)))
        warn("Subjects", row, "Fixed day", "Every teacher with the subject area '" + s.requiredSpecialization + "' is not available at the fixed time of " + name(s)
          + " (it is marked Not available, or outside their Teaching time).");
    });
    E.PLATFORMS.forEach(p => {
      const first = dict();
      sections.forEach((s, i) => {
        const key = E.idNumberKey(s[p.key]);                     // two codes are the same whatever the capitals and spaces
        if (!key) return;
        if (first[key]) warn("Subjects", subjectRows[i], p.header, name(first[key]) + " and " + name(s) + " have the same " + p.header + ".");
        else first[key] = s;
      });
    });
    const labs = sections.filter(s => s.roomTypeRequired === "laboratory").length;
    if (labs && !rooms.length)
      warn(null, null, null, plural(labs, "laboratory subject needs", "laboratory subjects need") + " a room, but there are no rooms, so they will show as Cannot be scheduled.");
    // Every subject in the file goes into one weekly timetable, so a whole year's offerings would be mixed.
    if (new Set(sections.map(s => s.semester)).size > 1)
      warn("Subjects", null, "Semester", "The Subjects sheet has subjects for both the 1st and the 2nd semester. SchedWiseAI puts every subject in the file into one weekly timetable, so upload one semester at a time.");
    const years = Array.from(new Set(sections.map(s => s.schoolYear))).sort();
    if (years.length > 1)
      warn("Subjects", null, "School year", "The Subjects sheet has subjects for more than one school year (" + years.join(", ") + "). SchedWiseAI puts every subject in the file into one weekly timetable, so upload one school year at a time.");
    const hours = sections.reduce((t, s) => t + E.hoursOf(s), 0), capacity = faculty.reduce((t, f) => t + f.maxUnits, 0);
    if (hours > capacity)
      warn(null, null, null, "The subjects add up to " + hours + " hours a week, but the teachers' maximum hours add up to " + capacity + ", so some classes will wait for a teacher.");
    faculty.forEach((f, i) => {
      if (!f.specializations.some(a => neededAreas.has(a)))
        warn("Faculty", facultyRows[i], "Subject areas", f.name + " has no subject to teach: no subject needs " + f.specializations.join("; ") + ".");
    });
  }

  // ---------------------------------------------------------------------
  // THE TEMPLATE AND "DOWNLOAD CURRENT DATA"
  // Both return sheets as rows (row 1 = the headers); app.jsx turns them
  // into an .xlsx file. Rows are built from COLUMNS, so they always match
  // what parseWorkbook reads.
  // ---------------------------------------------------------------------
  const headerRow = sheet => COLUMNS[sheet].map(c => c.header);
  const toRow = (sheet, values) => COLUMNS[sheet].map(c => (values[c.key] == null ? "" : values[c.key]));

  function instructionRows(departments) {
    const periods = SLOTS.filter(t => t.day === E.DAYS[0]).map(t => "   P" + t.period + "  " + t.time);
    const lines = [
      "SchedWiseAI school data template",
      "",
      "HOW TO USE IT",
      "1. Fill in the Faculty, Subjects and Rooms sheets: one row per teacher, one row per subject per section, and one row per laboratory room." + (departments ? " The Deans and Program Chairs sheet (one row per Dean or Program Chair) may be left empty." : ""),
      "2. Rows whose first cell starts with EXAMPLE are examples. They are skipped when you upload, so you may replace them or leave them.",
      "3. Keep row 1 (the column names) of each sheet. Columns marked * are required. You may reorder the columns; columns SchedWiseAI does not know are ignored.",
      "4. Save the file as an Excel Workbook (.xlsx) and upload it in SchedWiseAI on the Class Schedules page: press Upload school data under Set up with your school's data.",
      "   Nothing changes until you have read the check result and pressed Replace my data with this file.",
      "Names, subject areas and choices may be written in any capitals: 'accounting' and 'Accounting' are the same.",
      "",
      "FACULTY SHEET (one row per teacher)",
      "Last name *, First name * and Middle name: the teacher's name in parts (for example: Dela Cruz; Juan; Santos). The middle name may be empty."
        + " SchedWiseAI writes the name as First Middle Last (Juan Santos Dela Cruz), at most " + LIMITS.maxText + " characters. Every teacher needs a different name,"
        + " because a teacher's sign-in account is linked by name. A file from an older template, with one Name column instead, still works.",
      "ID number: the school's number for the teacher: letters, numbers, spaces and - . / _, at most 30 characters. Every teacher needs a different one. May be empty."
        + " It becomes the username of the teacher's account, if accounts are made when you upload. If Excel changes your numbers (into dates, or without their first zeros), format the column as Text and type them again.",
      "Subject areas *: what the teacher can teach, separated by ; (for example: Programming; Databases). Spell each area exactly as in the Subjects sheet.",
      "Employment status: Full-time or Part-time. If empty: Full-time. It sets the most hours a week the teacher may teach: Full-time " + E.MAX_HOURS["Full-time"]
        + ", Part-time " + E.MAX_HOURS["Part-time"] + ". A lecture unit counts 1 hour a week and a lab unit 3 hours (2 lecture + 1 lab units: 5 hours).",
      "Preferred days: days separated by ; (for example: Mon; Wed; Fri). If empty: no preference (all days).",
      "Not available: times the teacher cannot teach, separated by ; — a whole day (Sat), one period (Mon P1) or a range (Fri P4-P6). If empty: available all week.",
      "Preferred time slots: exact preferred period starts, separated by ; — a whole day (Sat), one period (Mon P1) or a range (Fri P4-P6). If empty: no exact-time preference. These are soft preferences; unavailable times and Teaching time remain hard rules.",
      "Teaching time: the part of the day the teacher teaches in: " + E.TEACHING_TIMES.map(t => {
        const first = SLOTS.find(s => s.period === t.periods[0]), last = SLOTS.find(s => s.period === t.periods[t.periods.length - 1]);
        return t.name + " (P" + t.periods[0] + "-P" + t.periods[t.periods.length - 1] + ", " + E.timeRangeLabel(first.start, last.end) + ")";
      }).join(", ") + ". Several may be listed, separated by ; (for example: Morning; Afternoon). Noon also means Afternoon, and Daytime means Morning and Afternoon."
        + " The schedule never puts the teacher outside these times. If empty: any time.",
      "",
      "SUBJECTS SHEET (one row per subject per section)",
      "Subject code *: for example IT101. The same code may appear once per section.",
      "Program: for example BSIT. If empty: taken from the section (BSIT-2A gives BSIT).",
      "Subject name: may be empty.",
      "Section *: for example BSIT-2A.",
      "Lecture units *: a whole number from 0 to 10. Each counts 1 hour a week in a teacher's load.",
      "Lab units *: a whole number from 0 to 10. Each counts 3 hours a week. A subject with lab units needs a laboratory with enough seats; one with lecture units only is held online."
        + " Lecture units and Lab units together: 1 to 10 (for example 2 and 1 for a 3-unit subject with a lab).",
      "Subject area *: must be spelled like one of a teacher's subject areas, otherwise the subject cannot be scheduled.",
      "Students *: a whole number from 1 to 300.",
      "Year level *: 1 to 4.",
      "Semester *: 1st or 2nd. Upload one semester at a time: every subject in the file goes into the same weekly timetable.",
      "School year: for example 2026-2027. If empty: the current school year.",
      "Category: Major or Minor. If empty: Major.",
      "Fixed day and Fixed period: for a subject whose time is set elsewhere (for example GE, PE or NSTP): a day from Mon to Sat and a period from 1 to " + E.PERIODS + ". Give both or leave both empty.",
      "Prerequisite: the code of a subject that must be taken first. May be empty.",
      E.PLATFORMS.map(p => p.header).join(" and ") + ": the codes that let people into the class on these platforms, at most 40 characters each. May be empty:"
        + " Class codes… in SchedWiseAI (on Class Schedules and Subjects) can add or change them at any time."
        + " If Excel changes your codes (into dates, or without their first zeros), format the columns as Text and type them again.",
      "",
      "ROOMS SHEET (one row per laboratory room)",
      "Room name *: every room needs a different name.",
      "Capacity *: the number of seats, a whole number from 1 to 300.",
      "Online classes need no room. If every class is online, leave this sheet with only row 1.",
      "",
    ].concat(departments ? [
      "DEANS AND PROGRAM CHAIRS SHEET (optional: one row per Dean or Program Chair)",
      "Employee No. *: their employee number: letters, numbers, spaces and - . / _, at most 30 characters. Every one needs a different one. It becomes the username of their account, if accounts are made when you upload.",
      "Last name *, First name *, Middle name: their name in parts, as on the Faculty sheet, without a title such as Dr. (the middle name may be left empty). A Dean or Program Chair who also teaches is written exactly as on the Faculty sheet.",
      "Department *: the one department whose classes, teachers and requests they see and change, spelled as here: " + departments.map(d => d.name).join("; ") + ". (The Super Admin can change the list on the Accounts page.)",
      "Position: Dean or Program Chair. If empty: Program Chair. A Dean and a Program Chair have the same access in SchedWiseAI: only the name of their account differs.",
      "A Dean or Program Chair who has an account already keeps it as it is (the Super Admin changes it on the Accounts page). When this file replaces the data, the accounts of Deans and Program Chairs who are not in this sheet can be deleted. With only row 1 here, or without this sheet, their accounts stay as they are.",
      "",
    ] : [], [
      "PERIODS (Monday to Saturday; there are no classes on Sunday)",
    ], periods, ["In this version of SchedWiseAI each subject section meets once a week, in one period."]);
    return lines.map(text => [text]);
  }

  // The Deans and Program Chairs sheet, with an example of each from the list of departments.
  function chairsTemplateRows({ departments }) {
    const example = (no, lastName, firstName, d, position) => toRow("Chairs", { employeeNo: "EXAMPLE " + no, lastName, firstName, department: d.name, position });
    return { [DEANS_SHEET]: [headerRow("Chairs"), example("2026-0101", "Dela Cruz", "Ana", departments[0], "Dean"), example("2026-0102", "Ramos", "Jose", departments[1] || departments[0], "Program Chair")] };
  }
  // options.departments: the list of departments; with it the template has the Chairs sheet as well.
  function templateRows(options) {
    const year = E.currentSchoolYear().replace("–", "-"), departments = (options && options.departments) || null;
    return {
      Instructions: instructionRows(departments),
      Faculty: [headerRow("Faculty"),
        toRow("Faculty", { lastName: "EXAMPLE Santos", firstName: "Maria", middleName: "Lopez", idNumber: "2026-0001", subjectAreas: "Programming; Databases", employmentStatus: "Full-time", preferredDays: "Mon; Wed; Fri", notAvailable: "Sat", teachingTime: "Morning; Afternoon", preferredTimeSlots: "Mon P2; Wed P3" }),
        toRow("Faculty", { lastName: "EXAMPLE Reyes", firstName: "Jose", idNumber: "2026-0002", subjectAreas: "Accounting", employmentStatus: "Part-time", preferredDays: "Tue; Thu", notAvailable: "Mon P7-P9", teachingTime: "Evening", preferredTimeSlots: "Tue P7; Thu P8" })],
      Subjects: [headerRow("Subjects"),
        toRow("Subjects", { code: "EXAMPLE IT101", program: "BSIT", name: "Introduction to Computing", section: "BSIT-1A", lectureUnits: 2, labUnits: 1, subjectArea: "Programming", students: 35, yearLevel: 1, semester: "1st", schoolYear: year, category: "Major", orangeAppsCode: "10000001", classInCode: "200000001" }),
        toRow("Subjects", { code: "EXAMPLE ACC101", program: "BSA", name: "Financial Accounting", section: "BSA-1A", lectureUnits: 3, labUnits: 0, subjectArea: "Accounting", students: 40, yearLevel: 1, semester: "1st", schoolYear: year, category: "Major", fixedDay: "Sat", fixedPeriod: 1 })],
      Rooms: [headerRow("Rooms"), toRow("Rooms", { name: "EXAMPLE Lab 101", capacity: 40 }), toRow("Rooms", { name: "EXAMPLE Lab 102", capacity: 30 })],
      ...(departments ? chairsTemplateRows({ departments }) : {}),
    };
  }

  // The app's current data in the template's layout, so it can be edited in Excel and uploaded again. data.chairs (the
  // accounts of the Deans and Program Chairs, { employeeNo, name, lastName, firstName, middleName, department, position }, which
  // are not part of the data)
  // may be left out.
  function currentDataRows(data) {
    const allDays = days => E.DAYS.every(d => (days || []).includes(d));
    const fixed = id => SLOTS.find(t => t.id === id) || null;
    const whole = (data.faculty || []).some(f => !f.lastName);           // teachers named before names had parts
    const wholeChair = (data.chairs || []).some(c => !c.lastName);       // and Deans or Program Chairs named before (2026-12-17)
    return {
      Faculty: [headerRow("Faculty").concat(whole ? ["Name"] : [])].concat((data.faculty || []).map(f => toRow("Faculty", {
        lastName: f.lastName, firstName: f.firstName, middleName: f.middleName, idNumber: f.idNumber, subjectAreas: (f.specializations || []).join("; "), employmentStatus: f.employmentStatus,
        preferredDays: allDays(f.preferredDays) ? "" : E.DAYS.filter(d => (f.preferredDays || []).includes(d)).join("; "),
        notAvailable: formatSlotList(f.unavailableSlotIds), teachingTime: formatTeachingTime(f.teachingTimes),
        preferredTimeSlots: formatSlotList(f.preferredTimeSlotIds),
      }).concat(whole ? [f.lastName ? "" : f.name] : []))),
      Subjects: [headerRow("Subjects")].concat((data.sections || []).map(s => {
        const slot = s.fixedSlotId == null ? null : fixed(s.fixedSlotId);
        return toRow("Subjects", {
          code: s.subjectCode, program: s.program, name: s.subjectName, section: s.sectionName,
          lectureUnits: s.units - E.labUnitsOf(s), labUnits: E.labUnitsOf(s), subjectArea: s.requiredSpecialization,
          students: s.enrolledStudents, yearLevel: s.yearLevel, semester: s.semester === "2nd Semester" ? "2nd" : "1st",
          schoolYear: s.schoolYear, category: s.category, fixedDay: slot ? slot.day : "", fixedPeriod: slot ? slot.period : "", prerequisite: s.prerequisiteCode,
          ...Object.fromEntries(E.PLATFORMS.map(p => [p.key, s[p.key]])),
        });
      })),
      Rooms: [headerRow("Rooms")].concat((data.rooms || []).map(r => toRow("Rooms", { name: r.name, capacity: r.capacity }))),
      ...(data.chairs ? { [DEANS_SHEET]: [headerRow("Chairs").concat(wholeChair ? ["Name"] : [])].concat(data.chairs.map(c => toRow("Chairs", c).concat(wholeChair ? [c.lastName ? "" : c.name] : []))) } : {}),
    };
  }

  // ---------------------------------------------------------------------
  // THE LIST OF CLASS CODES ("Class codes…")
  // An Excel list of all classes with the codes of each, to fill in and upload. Only the codes are read back, so
  // it can be used at any time, also while the schedule is locked. A class is found by its subject code and
  // section, which no two classes share. An empty cell leaves that code as it is.
  // ---------------------------------------------------------------------
  const CODES_SHEET = "Class codes";
  const CODE_HEADERS = dict({ "subject code": "subject", "course code": "subject", section: "section", lms: "orangeAppsCode", "lms code": "orangeAppsCode" });
  E.PLATFORMS.forEach(p => { CODE_HEADERS[canonical(p.header)] = p.key; CODE_HEADERS[canonical(p.label)] = p.key; });
  const CODE_COLUMNS = E.PLATFORMS.map(p => p.header);
  // The columns of a downloaded file that Excel must keep as text (so that a typed 00123 stays 00123).
  const TEXT_COLUMNS = { Subjects: CODE_COLUMNS, [CODES_SHEET]: CODE_COLUMNS };
  const textColumns = sheet => TEXT_COLUMNS[sheet] || (knownSheet(sheet) === "Chairs" ? [COLUMNS.Chairs[0].header] : []);
  // codesSheet(names): which of a file's sheets holds the list: the one called so, or the first.
  const codesSheet = names => names.find(n => canonical(n) === canonical(CODES_SHEET)) || names[0];
  const classKey = (subjectCode, sectionName) => canonical(subjectCode) + "|" + canonical(sectionName);
  const className = s => s.subjectCode + " · " + s.sectionName;

  // codesRows(sections, infoOf): the list. infoOf(section, index) -> { teacher, day, time } of the current schedule, for
  // the office to make the codes from; these columns are not read back.
  function codesRows(sections, infoOf) {
    const order = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true });
    const rows = sections.map((s, i) => ({ s, info: (infoOf && infoOf(s, i)) || {} }))
      .sort((a, b) => order(a.s.program, b.s.program) || order(a.s.sectionName, b.s.sectionName) || order(a.s.subjectCode, b.s.subjectCode))
      .map(({ s, info }) => [s.program || "", s.subjectCode, s.subjectName || "", s.sectionName, info.teacher || "", info.day || "", info.time || ""].concat(E.PLATFORMS.map(p => s[p.key] || "")));
    return { [CODES_SHEET]: [["Program", "Subject code", "Subject name", "Section", "Teacher", "Day", "Time"].concat(CODE_COLUMNS)].concat(rows) };
  }

  // parseCodes(sheets, sections, options): checks a filled list against the current classes and changes nothing.
  //   sheets, options.shown, options.dates: as for parseWorkbook; the sheet "Class codes", or the first one.
  // Returns { ok, errors: [{ row, column, message }], warnings: [text], changes: [{ id, name, key, label, from, to }],
  // counts: { rows, added, changed, same, missing } }: rows = classes in the list, missing = classes that are not,
  // the others count codes. With an error there are no changes: a list is all or nothing.
  function parseCodes(sheets, sections, options) {
    const errors = [], warnings = [], changes = [], counts = { rows: 0, added: 0, changed: 0, same: 0, missing: 0 };
    const fail = (row, col, message) => errors.push({ row, column: col, message });
    const done = () => ({ ok: !errors.length, errors, warnings: errors.length ? [] : warnings, changes: errors.length ? [] : changes, counts });
    const sheet = codesSheet(Object.keys(sheets || {}));
    const rows = (sheet !== undefined && sheets[sheet]) || [], index = {};
    (rows[0] || []).forEach((h, i) => { const key = CODE_HEADERS[canonical(h)]; if (key && index[key] === undefined) index[key] = i; });
    const platforms = E.PLATFORMS.filter(p => index[p.key] !== undefined);
    if (index.subject === undefined || index.section === undefined || !platforms.length) {
      fail(1, null, "The first row needs the columns Subject code and Section, and " + CODE_COLUMNS.join(" or ") + ". Use Download list to get them.");
      return done();
    }
    const data = rows.map((cells, r) => ({ r, cells: cells || [] })).filter(d => d.r > 0 && !d.cells.every(isBlank));
    if (data.length > LIMITS.maxRows) { fail(null, null, "The list has " + data.length + " rows. At most " + LIMITS.maxRows + " are allowed."); return done(); }
    const shown = (options && options.shown && options.shown[sheet]) || [], dates = (options && options.dates && options.dates[sheet]) || {};
    const classes = dict(), listed = new Set(), rowOf = dict();
    sections.forEach(s => { const k = classKey(s.subjectCode, s.sectionName); (classes[k] = classes[k] || []).push(s); });
    data.forEach(({ r, cells }) => {
      const row = r + 1, read = platforms.map(p => ({ p, code: readCode(cells[index[p.key]], (shown[r] || [])[index[p.key]], dates[r + ":" + index[p.key]]) }));
      const subject = cellText(cells[index.subject]), section = cellText(cells[index.section]);
      const key = classKey(subject, section), found = classes[key] || [];
      if (found.length) listed.add(key);
      if (!read.some(x => x.code.error || x.code.value)) return;                       // a row without a code changes nothing
      read.forEach(x => { if (x.code.error) fail(row, x.p.header, x.code.error); });
      if (!subject) return fail(row, "Subject code", "This cell is required.");
      if (!section) return fail(row, "Section", "This cell is required.");
      if (!found.length) return fail(row, "Subject code", "There is no class " + subject + " · " + section + ".");
      if (found.length > 1) return fail(row, "Subject code", "Two classes are " + subject + " · " + section + ", so this row could mean either. Type their codes in Subjects.");
      if (rowOf[key]) return fail(row, "Subject code", className(found[0]) + " is on row " + rowOf[key] + " already.");
      rowOf[key] = row;
      read.forEach(({ p, code }) => {
        const from = found[0][p.key] || "", to = code.value;
        if (!to) return;
        if (to === from) { counts.same++; return; }
        counts[from ? "changed" : "added"]++;
        changes.push({ id: found[0].id, name: className(found[0]), key: p.key, label: p.label, from, to });
      });
    });
    counts.rows = listed.size;
    counts.missing = sections.filter(s => !listed.has(classKey(s.subjectCode, s.sectionName))).length;
    // Two classes with the same code after this list: said once per code, and only about codes it changes.
    platforms.forEach(p => {
      const now = new Map(changes.filter(c => c.key === p.key).map(c => [c.id, c.to])), groups = dict();
      sections.forEach(s => {
        const code = now.has(s.id) ? now.get(s.id) : s[p.key] || "", k = E.idNumberKey(code);
        if (k) (groups[k] = groups[k] || { code, members: [], changed: false }).members.push(s);
        if (k && now.has(s.id)) groups[k].changed = true;
      });
      Object.keys(groups).forEach(k => {
        const g = groups[k], n = g.members.length;
        if (n < 2 || !g.changed) return;
        const some = g.members.slice(0, n > 4 ? 3 : n).map(className);
        const list = n > 4 ? some.join(", ") + " and " + (n - 3) + " more" : some.slice(0, -1).join(", ") + " and " + some[some.length - 1];
        warnings.push(list + " have the same " + p.header + " (" + g.code + ").");
      });
    });
    return done();
  }

  // codesLost(before, after): how many classes have a code now that the new data does not have for them
  // (the class is not in it, or has no code of that platform).
  function codesLost(before, after) {
    const next = dict();
    (after || []).forEach(s => { next[classKey(s.subjectCode, s.sectionName)] = s; });
    return (before || []).filter(s => { const t = next[classKey(s.subjectCode, s.sectionName)] || {}; return E.PLATFORMS.some(p => s[p.key] && !t[p.key]); }).length;
  }

  // ---------------------------------------------------------------------
  // PUBLIC API
  // ---------------------------------------------------------------------
  window.SchedImport = {
    SHEETS, ALL_SHEETS, DEANS_SHEET, knownSheet, LIMITS, COLUMNS,
    canonical, parseWholeNumber, parseDayList, parseSlotList, formatSlotList,
    parseTeachingTime, formatTeachingTime, parseYearLevel, parseSemester, parseSchoolYear,
    parseWorkbook, templateRows, currentDataRows, chairsSheet, parseChairs, chairsTemplateRows, CODES_SHEET, TEXT_COLUMNS, textColumns, codesSheet, codesRows, parseCodes, codesLost,
  };
})();
