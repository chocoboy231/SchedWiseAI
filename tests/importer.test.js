/* =====================================================================
   SchedWiseAI — importer tests  (tests/importer.test.js)
   ---------------------------------------------------------------------
   Tests for importer.js, which turns an uploaded Excel workbook (given as
   plain rows) into the app's teachers, subjects and rooms. No libraries.

   RUN WITH NODE (from the repository folder):
       node tests/importer.test.js
   RUN IN A BROWSER (no Node needed): serve the folder, then open
       tests/run.html   (it runs the engine tests and these)
   ===================================================================== */
(function () {
  const inNode = typeof module !== "undefined" && module.exports;
  if (inNode) { global.window = global; require("../engine.js"); require("../accounts.js"); require("../departments.js"); require("../importer.js"); }
  const E = window.SchedEngine, I = window.SchedImport, D = window.SchedDepartments;

  // ---------------- tiny test runner (same as tests/engine.test.js) ----------------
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

  const S = E.buildTimeSlots(), id = (d, p) => S.find(t => t.day === d && t.period === p).id;

  // ====================================================================
  // 1. VALUE READERS
  // ====================================================================
  test("canonical: ignores capitals, extra spaces and the required star", () => {
    eq(I.canonical("  Max   Units * "), "max units");
  });

  test("parseWholeNumber: numbers and digit text in range; decimals, text and blanks refused", () => {
    eq(I.parseWholeNumber(35, 1, 300).value, 35); eq(I.parseWholeNumber(" 35 ", 1, 300).value, 35); eq(I.parseWholeNumber(35.0, 1, 300).value, 35);
    assert(I.parseWholeNumber(2.5, 1, 300).error); assert(I.parseWholeNumber("abc", 1, 300).error); assert(I.parseWholeNumber("", 1, 300).error);
    assert(/1 to 300/.test(I.parseWholeNumber(0, 1, 300).error));
  });

  test("parseDayList: short or full names, ; or , separators, Sunday refused", () => {
    eq(I.parseDayList("fri; Monday ;WED").days.join(","), "Mon,Wed,Fri"); eq(I.parseDayList("Mon, Tue").days.join(","), "Mon,Tue");
    eq(I.parseDayList("").days.length, 0); assert(I.parseDayList("Mon; Sun").error); assert(I.parseDayList("Mon; Funday").error);
  });

  test("parseSlotList: whole day, one period, a range; bad entries refused", () => {
    eq(JSON.stringify(I.parseSlotList("Sat").ids), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9].map(p => id("Sat", p))), "a whole day is all nine periods");
    eq(JSON.stringify(I.parseSlotList("monday p2").ids), JSON.stringify([id("Mon", 2)]));
    eq(JSON.stringify(I.parseSlotList("Fri P4-P6; Mon P1").ids), JSON.stringify([id("Mon", 1), id("Fri", 4), id("Fri", 5), id("Fri", 6)]));
    eq(JSON.stringify(I.parseSlotList("Wed P7-P9").ids), JSON.stringify([id("Wed", 7), id("Wed", 8), id("Wed", 9)]), "the evening periods");
    eq(I.parseSlotList("").ids.length, 0);
    ["Mon P10", "Mon P0", "Fri P5-P3", "Fri P8-P12", "Sun", "Mon morning", "P1"].forEach(t => assert(I.parseSlotList(t).error, t));
    assert(/periods 1 to 9/.test(I.parseSlotList("Mon P10").error), "the message names the periods allowed");
  });

  test("formatSlotList is the inverse of parseSlotList", () => {
    ["Sat", "Mon P1", "Mon P1-P2; Fri P4-P6", "Tue; Thu P3", "Wed P7-P9"].forEach(t => eq(I.formatSlotList(I.parseSlotList(t).ids), t));
  });

  test("the template and workbook round trip preserve faculty preferred time slots", () => {
    assert(I.COLUMNS.Faculty.some(c => c.header === "Preferred time slots" && c.key === "preferredTimeSlots"), "the workbook has the optional column");
    const first = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT);
    assert(first.ok, JSON.stringify(first.errors));
    first.data.faculty[0].preferredTimeSlotIds = [id("Mon", 2), id("Wed", 3)];
    const rows = I.currentDataRows(first.data);
    eq(rows.Faculty[0].includes("Preferred time slots"), true);
    eq(rows.Faculty[1][rows.Faculty[0].indexOf("Preferred time slots")], "Mon P2; Wed P3");
    const roundTrip = I.parseWorkbook(rows, OPT);
    assert(roundTrip.ok, JSON.stringify(roundTrip.errors));
    eq(JSON.stringify(roundTrip.data.faculty[0].preferredTimeSlotIds), JSON.stringify([id("Mon", 2), id("Wed", 3)]));
  });

  test("parseTeachingTime: Morning, Afternoon (or Noon), Evening, several, Daytime; blank or Any time means any", () => {
    const t = text => JSON.stringify(I.parseTeachingTime(text).times);
    eq(t("Evening"), '["Evening"]'); eq(t("evening; MORNING"), '["Morning","Evening"]', "in day order, any case");
    eq(t("Noon"), '["Afternoon"]'); eq(t("Night"), '["Evening"]'); eq(t("Daytime"), '["Morning","Afternoon"]');
    eq(t("Morning, Afternoon"), '["Morning","Afternoon"]', "a comma works too");
    eq(t(""), "[]"); eq(t("Any time"), "[]"); eq(t("anytime"), "[]"); eq(t("Morning; Afternoon; Evening"), "[]", "all three is any time");
    ["Lunch", "Morning; Lunch", "constructor", "P1"].forEach(x => assert(I.parseTeachingTime(x).error, x));
    assert(/Morning, Afternoon \(or Noon\), Evening/.test(I.parseTeachingTime("Lunch").error), "the message lists the choices");
  });

  test("parseYearLevel, parseSemester, parseSchoolYear", () => {
    eq(I.parseYearLevel(2).value, 2); eq(I.parseYearLevel("3rd Year").value, 3); eq(I.parseYearLevel("Year 4").value, 4); assert(I.parseYearLevel(5).error);
    eq(I.parseSemester("1").value, "1st Semester"); eq(I.parseSemester("Second Semester").value, "2nd Semester"); assert(I.parseSemester("Summer").error);
    eq(I.parseSchoolYear("2026-2027").value, "2026–2027"); eq(I.parseSchoolYear("2026 – 2027").value, "2026–2027"); assert(I.parseSchoolYear("2026-2028").error);
  });

  // ====================================================================
  // 2. READING A WORKBOOK (parseWorkbook)
  // ====================================================================
  // The Faculty columns of a workbook made before the panel revisions (2026-12-12): a whole Name, Max units and Academic
  // rank. Most tests use them, because such a workbook must still upload; the template's own columns have their tests
  // (section 2b).
  const OLD_CHAIRS = ["Employee No. *", "Name *", "Department *", "Position"];
  const OLD_FACULTY = ["Name *", "ID number", "Subject areas *", "Max units *", "Employment status", "Academic rank", "Preferred days", "Not available", "Teaching time"];
  // The Subjects columns before 2026-12-13, with Units and Class type where the template now has Lecture units and Lab units.
  // Most tests use them too, because such a workbook must still upload; the new columns have their tests (section 3b).
  const OLD_SUBJECTS = ["Subject code *", "Program", "Subject name", "Section *", "Units *", "Subject area *", "Class type *", "Students *", "Year level *",
    "Semester *", "School year", "Category", "Fixed day", "Fixed period", "Prerequisite", "OrangeApps code", "ClassIn code"];
  // book({ Faculty: rows, ... }) puts each sheet's header row (from COLUMNS; Faculty: OLD_FACULTY; Subjects: OLD_SUBJECTS) in front of its rows.
  // A sheet given as null is left out; a sheet the template does not know is passed as it is.
  function book(sheets) {
    const out = {};
    Object.keys(sheets).forEach(name => {
      if (sheets[name] === null) return;
      // (The Faculty rows here are those of an older workbook, without the ID number column; see bookWithIds.)
      // (Chairs rows likewise: one whole Name, as before 2026-12-17; see the test of the name in parts.)
      const headers = name === "Faculty" ? OLD_FACULTY.filter(h => h !== "ID number") : name === "Subjects" ? OLD_SUBJECTS : name === "Chairs" ? OLD_CHAIRS : I.COLUMNS[name] && I.COLUMNS[name].map(c => c.header);
      out[name] = headers ? [headers].concat(sheets[name]) : sheets[name];
    });
    return out;
  }
  const cp = rows => rows.map(r => r.slice());
  const F = [["Maria Santos", "Programming; Databases", 21, "Full-time", "Instructor I", "Mon; Wed", "Sat", "Morning; Afternoon"],
             ["Jose Reyes", "Accounting", 12, "Part-time", "", "", "", ""]];
  const SUB = [["IT101", "BSIT", "Intro to Computing", "BSIT-1A", 3, "Programming", "Laboratory", 35, 1, "1st", "2026-2027", "Major", "", "", ""],
               ["ACC101", "", "Financial Accounting", "BSA-1A", 3, "accounting", "Online", 40, 1, "1st", "", "", "Sat", 1, ""]];
  const R = [["Lab 101", 40]];
  const OPT = { schoolYear: "2030–2031" };

  test("a correct workbook becomes the app's data model", () => {
    const r = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT);
    assert(r.ok, r.errors.map(e => e.message).join("; ")); eq(JSON.stringify(r.counts), '{"faculty":2,"sections":2,"rooms":1}');
    const [m, j] = r.data.faculty, [it, acc] = r.data.sections;
    eq(JSON.stringify(m), JSON.stringify({ id: 0, name: "Maria Santos", specializations: ["Programming", "Databases"], maxUnits: 24, preferredDays: ["Mon", "Wed"],
      unavailableSlotIds: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(p => id("Sat", p)), preferredSlotIds: [], preferredTimeSlotIds: [], employmentStatus: "Full-time",
      teachingTimes: ["Morning", "Afternoon"] }));
    eq(j.preferredDays.join(","), E.DAYS.join(",")); eq(JSON.stringify(j.teachingTimes), "[]", "blank: any time");
    // No academic rank since the panel revisions (2026-12-12): an older workbook's column is skipped, with the usual note.
    assert(r.data.faculty.every(f => !("academicRank" in f)), "no academic rank");
    assert(!I.COLUMNS.Faculty.some(c => /rank/i.test(c.header)), "not in the template");
    assert(r.notes.some(n => n.sheet === "Faculty" && n.message === "The column 'Academic rank' is not used, so it was ignored."), JSON.stringify(r.notes));
    // An older workbook without the Teaching time column still uploads, and its teachers can teach at any time.
    const old = book({ Faculty: F.map(row => row.slice(0, 7)), Subjects: SUB, Rooms: R });
    old.Faculty[0] = old.Faculty[0].slice(0, 7);
    const ro = I.parseWorkbook(old, OPT); assert(ro.ok, ro.errors.map(e => e.message).join("; "));
    eq(JSON.stringify(ro.data.faculty.map(f => f.teachingTimes)), "[[],[]]");
    eq(acc.requiredSpecialization, "Accounting"); eq(acc.program, "BSA"); eq(acc.roomTypeRequired, "online"); eq(acc.schoolYear, "2030–2031");
    eq(acc.category, "Major"); eq(acc.fixedSlotId, id("Sat", 1)); eq(acc.prerequisiteCode, null);
    eq(it.semester, "1st Semester"); eq(it.schoolYear, "2026–2027"); eq(it.roomTypeRequired, "laboratory");
    eq(JSON.stringify(r.data.rooms[0]), JSON.stringify({ id: 0, name: "Lab 101", type: "laboratory", capacity: 40 }));
  });

  // ---- the ID number column (second in the template) ----
  // ids: one value per Faculty row; shown: what Excel shows for it, when that differs; dates: { rowIndex: text } for date cells.
  function bookWithIds(ids) {
    const sheets = book({ Faculty: F, Subjects: SUB, Rooms: R });
    sheets.Faculty = [OLD_FACULTY].concat(ids.map((x, k) => { const row = (F[k] || F[1]).slice(); if (k > 1) row[0] = "Teacher " + k; return [row[0], x].concat(row.slice(1)); }));
    return sheets;
  }
  const shownAs = (sheets, texts) => ({ Faculty: sheets.Faculty.map((row, r) => row.map((v, c) => (r > 0 && c === 1 && texts[r - 1] != null ? texts[r - 1] : v == null ? null : String(v)))) });
  const parseIds = (ids, texts, dates) => { const b = bookWithIds(ids); return I.parseWorkbook(b, Object.assign({}, OPT, texts ? { shown: shownAs(b, texts) } : {}, dates ? { dates: { Faculty: dates } } : {})); };
  const problem = r => { assert(!r.ok, "should be refused"); const e = r.errors[0]; return [e.sheet, e.row, e.column, e.message].join(" | "); };

  test("ID number: read and trimmed, may be blank, and a workbook without the column works as before", () => {
    const r = parseIds(["  2023   0145 ", ""]); assert(r.ok, JSON.stringify(r.errors));
    eq(r.data.faculty[0].idNumber, "2023 0145"); eq("idNumber" in r.data.faculty[1], false);
    assert(r.notes.some(n => n.sheet === "Faculty" && n.message === "1 teacher has no ID number."), JSON.stringify(r.notes));
    const old = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT);
    assert(old.ok); assert(old.data.faculty.every(f => !("idNumber" in f))); assert(!old.notes.some(n => /ID number/.test(n.message)), "no note about a column the file does not have");
    const all = parseIds(["1001", "1002"]); assert(!all.notes.some(n => /ID number/.test(n.message)));
  });

  test("ID number: read as Excel shows it, so leading zeros stay; otherwise as it is stored", () => {
    eq(parseIds([123, ""], ["00123", null]).data.faculty[0].idNumber, "00123");
    eq(parseIds([123, ""]).data.faculty[0].idNumber, "123", "nothing known about how it is shown");
    eq(parseIds([123456789012345, ""], ["1.23457E+14", null]).data.faculty[0].idNumber, "123456789012345", "not the scientific form");
    eq(parseIds([20230145, ""], ["20,230,145", null]).data.faculty[0].idNumber, "20230145", "not with separators");
    eq(parseIds(["2023-0145", ""], ["2023-0145", null]).data.faculty[0].idNumber, "2023-0145");
  });

  test("ID number: one that Excel turned into a date is refused, with its row and what Excel shows", () => {
    eq(problem(parseIds(["1001", 44927], null, { "2:1": "Jan-23" })), "Faculty | 3 | ID number | Excel changed this ID number into a date (Jan-23). Format the column as Text and type it again.");
  });

  test("ID number: wrong characters, too long, and two teachers with the same one", () => {
    eq(problem(parseIds(["a@b", ""])), "Faculty | 2 | ID number | " + E.checkIdNumber("a@b"));
    eq(problem(parseIds(["1001", "x".repeat(31)])), "Faculty | 3 | ID number | An ID number can have at most 30 characters.");
    eq(problem(parseIds(["WCC 01", "1002", " wcc01 "])), "Faculty | 4 | ID number | Another teacher on row 2 has the same ID number.");
    assert(parseIds(["", "", ""]).ok, "several without one are fine");
  });

  // ---- the two code columns (last in the Subjects sheet) ----
  // codes: [OrangeApps, ClassIn] per Subjects row; shown: what Excel shows for them, when that differs; dates: { "r:c": text }.
  const CODE_COL = I.COLUMNS.Subjects.length - 2;
  function parseWithCodes(codes, shown, dates) {
    const b = book({ Faculty: F, Subjects: SUB, Rooms: R });
    b.Subjects = [b.Subjects[0]].concat(SUB.map((row, k) => row.concat(codes[k] || ["", ""])));
    const s = shown && { Subjects: b.Subjects.map((row, r) => row.map((v, c) => (r > 0 && c >= CODE_COL && (shown[r - 1] || [])[c - CODE_COL] != null ? shown[r - 1][c - CODE_COL] : v == null ? null : String(v)))) };
    return I.parseWorkbook(b, Object.assign({}, OPT, s ? { shown: s } : {}, dates ? { dates: { Subjects: dates } } : {}));
  }
  const codesIn = r => { assert(r.ok, JSON.stringify(r.errors)); return JSON.stringify(r.data.sections.map(s => [s.orangeAppsCode, s.classInCode])); };

  test("codes: the last two columns of the Subjects sheet, both optional; a workbook without them works as before", () => {
    eq(I.COLUMNS.Subjects.slice(-2).map(c => c.header + "/" + c.required).join(), "OrangeApps code/false,ClassIn code/false");
    eq(codesIn(parseWithCodes([["  00012  345 ", 284000001], ["", "x-1"]])), '[["00012 345","284000001"],[null,"x-1"]]');
    const none = parseWithCodes([]); eq(codesIn(none), "[[null,null],[null,null]]"); assert(none.data.sections.every(s => !("classInCode" in s) && !("orangeAppsCode" in s)), "left out, not empty");
    const old = book({ Faculty: F, Subjects: SUB, Rooms: R }); old.Subjects[0] = old.Subjects[0].slice(0, -2);
    const r = I.parseWorkbook(old, OPT); eq(codesIn(r), "[[null,null],[null,null]]"); assert(!r.notes.concat(r.warnings).some(n => /code/i.test(n.message)), "nothing is said about them");
  });

  test("codes: read as Excel shows them, so leading zeros stay; otherwise as they are stored", () => {
    eq(codesIn(parseWithCodes([[123, 45]], [["00123", "0045"]])), '[["00123","0045"],[null,null]]');
    eq(codesIn(parseWithCodes([[123, 45]])), '[["123","45"],[null,null]]', "nothing known about how they are shown");
    eq(codesIn(parseWithCodes([[123456789012345, 20230145]], [["1.23457E+14", "20,230,145"]])), '[["123456789012345","20230145"],[null,null]]');
    eq(codesIn(parseWithCodes([["1.2E+3", "12.50"]], [["1.2E+3", "12.50"]])), '[["1.2E+3","12.50"],[null,null]]', "text is text");
    eq(codesIn(parseWithCodes([[12.5, 7]], [["12.50", "####"]])), '[["12.5","7"],[null,null]]');
    eq(codesIn(parseWithCodes([[12.5, 284000001]], [["13", "284000"]])), '[["12.5","284000001"],[null,null]]', "never a rounded one");
  });

  test("codes: too long, invisible characters, a date, and a number too long for Excel are refused with row and column", () => {
    eq(problem(parseWithCodes([["", "x".repeat(41)]])), "Subjects | 2 | ClassIn code | A code can have at most 40 characters.");
    eq(problem(parseWithCodes([["1\u200b2", ""]])), "Subjects | 2 | OrangeApps code | A code cannot have invisible characters.");
    eq(problem(parseWithCodes([["1", ""], [44927, ""]], null, { ["2:" + CODE_COL]: "Jan-23" })), "Subjects | 3 | OrangeApps code | Excel changed this code into a date (Jan-23). Format the column as Text and type it again.");
    eq(problem(parseWithCodes([["", 1234567890123456]])), "Subjects | 2 | ClassIn code | Excel keeps only the first 15 digits of a number. Format the column as Text and type the code again.");
  });

  test("codes: two classes with the same code of one platform get a warning, not an error", () => {
    const r = parseWithCodes([["1", "7"], ["1", "8"]]); assert(r.ok);
    eq(r.warnings.filter(w => /code/i.test(w.message)).map(w => [w.sheet, w.row, w.column, w.message].join(" | ")).join(), "Subjects | 3 | OrangeApps code | IT101 (BSIT-1A) and ACC101 (BSA-1A) have the same OrangeApps code.");
    eq(parseWithCodes([["1", "2"], ["2", "1"]]).warnings.filter(w => /code/i.test(w.message)).length, 0, "the same code on different platforms is fine");
    eq(parseWithCodes([["AB 1", ""], ["ab1", ""]]).warnings.filter(w => /code/i.test(w.message)).length, 1, "whatever the capitals and spaces");
  });

  test("Contractual is read as Part-time, with a note; other statuses are refused", () => {
    const withStatus = list => { const f = cp(F); list.forEach((s, i) => { f[i][3] = s; }); return I.parseWorkbook(book({ Faculty: f, Subjects: SUB, Rooms: R }), OPT); };
    const one = withStatus(["Contractual"]);
    assert(one.ok, JSON.stringify(one.errors));
    eq(one.data.faculty[0].employmentStatus, "Part-time"); eq(one.data.faculty[0].maxUnits, 12, "and a Part-time maximum");
    assert(one.notes.some(n => n.sheet === "Faculty" && n.message === "1 teacher was Contractual: Part-time used."), JSON.stringify(one.notes));
    const two = withStatus(["contractual", " CONTRACTUAL "]);
    assert(two.notes.some(n => n.message === "2 teachers were Contractual: Part-time used."), JSON.stringify(two.notes));
    const bad = withStatus(["Temporary"]);
    eq(bad.errors[0].message, "Use Full-time or Part-time.");
    assert(!withStatus(["Part-time"]).notes.some(n => /Contractual/.test(n.message)), "nothing is said when there is none");
    assert(I.templateRows().Instructions.some(r => r[0] === "Employment status: Full-time or Part-time. If empty: Full-time. It sets the most hours a week the teacher may teach:"
      + " Full-time 24, Part-time 12. A lecture unit counts 1 hour a week and a lab unit 3 hours (2 lecture + 1 lab units: 5 hours)."), "the instructions");
    assert(!I.templateRows().Instructions.some(r => /^Max (hours|units)/.test(r[0])), "no Max hours line");
  });

  test("notes list every default and spelling change", () => {
    const n = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT).notes.map(x => x.message).join(" | ");
    ["'accounting'", "no preferred days", "no teaching time", "school year", "category", "program"].forEach(w => assert(n.toLowerCase().includes(w.toLowerCase()), w + " — notes: " + n));
  });

  test("columns matched by name in any order; extra columns and sheets ignored with a note", () => {
    const sheets = book({ Faculty: F, Subjects: SUB, Rooms: null });
    sheets.Rooms = [["Remarks", "Capacity *", "room name"], ["new", 30, "Lab 201"]]; sheets.Old = [["x"]]; sheets.Instructions = [["read me"]];
    const r = I.parseWorkbook(sheets, OPT); assert(r.ok, r.errors.map(e => e.message).join("; ")); eq(r.data.rooms[0].name, "Lab 201");
    const n = r.notes.map(x => x.message).join(" | "); assert(/Remarks/.test(n) && /Old/.test(n) && !/Instructions/.test(n), n);
  });

  test("blank rows and EXAMPLE rows are skipped; row numbers match Excel", () => {
    const r = I.parseWorkbook(book({ Faculty: [["EXAMPLE Ana", "Programming", 21], [], F[0], ["Ben Cruz", "", 21]], Subjects: SUB, Rooms: R }), OPT);
    assert(!r.ok); eq(r.data, null);
    const e = r.errors[0]; eq(e.sheet, "Faculty"); eq(e.row, 5); eq(e.column, "Subject areas");
    assert(r.notes.some(x => /1 example row/.test(x.message)), r.notes.map(x => x.message).join(" | "));
  });

  test("numbers typed as text and codes that look like numbers", () => {
    const s = cp(SUB); s[0][0] = 101; s[0][4] = "3"; s[0][7] = "35 ";
    const r = I.parseWorkbook(book({ Faculty: F, Subjects: s, Rooms: R }), OPT); assert(r.ok, r.errors.map(e => e.message).join("; "));
    eq(r.data.sections[0].subjectCode, "101"); eq(r.data.sections[0].units, 3); eq(r.data.sections[0].enrolledStudents, 35);
  });

  test("formula-looking text stays plain text", () => {
    const f = cp(F); f[1][0] = '=HYPERLINK("x","y")';
    eq(I.parseWorkbook(book({ Faculty: f, Subjects: SUB, Rooms: R }), OPT).data.faculty[1].name, '=HYPERLINK("x","y")');
  });

  test("every error kind blocks and points to sheet, row and column", () => {
    const withF = change => { const f = cp(F); change(f); return book({ Faculty: f, Subjects: SUB, Rooms: R }); };
    const withS = change => { const s = cp(SUB); change(s); return book({ Faculty: F, Subjects: s, Rooms: R }); };
    const cases = [
      ["missing Subjects sheet", () => book({ Faculty: F, Subjects: null, Rooms: R }), ["Subjects", null, null]],
      ["missing required column", () => { const b = book({ Faculty: F, Subjects: SUB, Rooms: null }); b.Rooms = [["Room name *"], ["Lab 101"]]; return b; }, ["Rooms", 1, "Capacity"]],
      ["Faculty has no data rows", () => book({ Faculty: [], Subjects: SUB, Rooms: R }), ["Faculty", null, null]],
      ["required cell empty", () => withS(s => { s[0][4] = ""; }), ["Subjects", 2, "Units"]],
      ["out of range", () => withS(s => { s[0][7] = 301; }), ["Subjects", 2, "Students"]],
      ["not whole", () => withS(s => { s[0][4] = 2.5; }), ["Subjects", 2, "Units"]],
      ["value not allowed", () => withS(s => { s[0][6] = "Lecture"; }), ["Subjects", 2, "Class type"]],
      ["bad preferred days", () => withF(f => { f[0][5] = "Mon; Sun"; }), ["Faculty", 2, "Preferred days"]],
      ["bad not available", () => withF(f => { f[0][6] = "Mon P10"; }), ["Faculty", 2, "Not available"]],
      ["bad teaching time", () => withF(f => { f[1][7] = "Lunch"; }), ["Faculty", 3, "Teaching time"]],
      ["bad employment status", () => withF(f => { f[0][3] = "Volunteer"; }), ["Faculty", 2, "Employment status"]],
      ["duplicate teacher", () => withF(f => { f[1][0] = "MARIA  santos"; }), ["Faculty", 3, "Name"], /row 2\b.*sign-in account is linked by name/],
      ["duplicate subject+section", () => withS(s => { s[1] = s[0].slice(); }), ["Subjects", 3, "Section"]],
      ["duplicate room", () => book({ Faculty: F, Subjects: SUB, Rooms: [["Lab 101", 40], ["lab 101", 30]] }), ["Rooms", 3, "Room name"]],
      ["only one fixed field", () => withS(s => { s[1][13] = ""; }), ["Subjects", 3, "Fixed period"]],
      ["text too long", () => withF(f => { f[0][0] = "x".repeat(121); }), ["Faculty", 2, "Name"]],
      ["too many rows", () => book({ Faculty: F, Subjects: SUB, Rooms: Array.from({ length: 2001 }, (_, i) => ["Lab " + i, 30]) }), ["Rooms", null, null]],
      ["no program and no -", () => withS(s => { s[1][1] = ""; s[1][3] = "BSA1A"; }), ["Subjects", 3, "Program"]],
    ];
    cases.forEach(([name, make, [sheet, row, column], message]) => {
      const r = I.parseWorkbook(make(), OPT);
      assert(!r.ok && r.data === null, name + ": should be refused");
      const e = r.errors[0];
      eq(JSON.stringify([e.sheet, e.row, e.column]), JSON.stringify([sheet, row, column]), name + " (" + e.message + ")");
      if (message) assert(message.test(e.message), name + ": " + e.message);
    });
  });

  test("warnings explain problems but do not block", () => {
    const nursing = ["NUR101", "BSN", "Nursing Care Basics", "BSN-1A", 3, "Nursing", "Online", 30, 1, "1st", "", "", "", "", ""];
    const cases = [
      ["subject area no teacher has", book({ Faculty: F, Subjects: SUB.concat([nursing]), Rooms: R }), ["Subjects", 4], /Nursing/],
      ["lab bigger than every room", (() => { const s = cp(SUB); s[0][7] = 60; return book({ Faculty: F, Subjects: s, Rooms: [["Lab 101", 40]] }); })(), ["Subjects", 2], /60/],
      ["laboratory subjects but no rooms", book({ Faculty: F, Subjects: SUB, Rooms: null }), [null, null], /no rooms/i],
      ["more hours than the teachers' maximums", (() => { const f = cp(F); f[0][3] = "Part-time"; return book({ Faculty: f, Subjects: SUB.concat([["IT102", "BSIT", "Programming 2", "BSIT-1B", 5, "Programming", "Laboratory", 35, 1, "1st", "2026-2027", "Major", "", "", ""]]), Rooms: R }); })(), [null, null], /wait for a teacher/],
      ["prerequisite not in the sheet", (() => { const s = cp(SUB); s[0][14] = "IT999"; return book({ Faculty: F, Subjects: s, Rooms: R }); })(), ["Subjects", 2], /IT999/],
      ["teacher whose areas no subject needs", book({ Faculty: F.concat([["Ana Lim", "Nursing", 18]]), Subjects: SUB, Rooms: R }), ["Faculty", 4], /Ana Lim/],
      ["fixed time when every qualified teacher is away", (() => { const f = cp(F); f[1][6] = "Sat"; return book({ Faculty: f, Subjects: SUB, Rooms: R }); })(), ["Subjects", 3], /fixed time/],
      ["fixed time outside every qualified teacher's teaching time", (() => { const f = cp(F); f[1][7] = "Evening"; return book({ Faculty: f, Subjects: SUB, Rooms: R }); })(), ["Subjects", 3], /fixed time/],
      // Real class lengths: a lab unit is 3 hours in one meeting.
      ["class lengths: a lab longer than a school day", (() => { const s = cp(SUB); s[0][4] = 5; return book({ Faculty: F, Subjects: s, Rooms: R }); })(), ["Subjects", 2], /has a meeting longer than a school day/],
      ["class lengths: a fixed time too late for the lab", (() => { const s = cp(SUB); s[0][4] = 1; s[0][12] = "Mon"; s[0][13] = 9; return book({ Faculty: F, Subjects: s, Rooms: R }); })(), ["Subjects", 2], /cannot start at its fixed time: it would end after 8:30 PM/],
      ["class lengths: teachers away in the second period of a fixed 3-hour lab", (() => { const s = cp(SUB), f = cp(F); s[0][4] = 1; s[0][12] = "Mon"; s[0][13] = 1; f[0][6] = "Mon P2"; return book({ Faculty: f, Subjects: s, Rooms: R }); })(), ["Subjects", 2], /not available at the fixed time/],
    ];
    cases.forEach(([name, sheets, [sheet, row], word]) => {
      const r = I.parseWorkbook(sheets, OPT);
      assert(r.ok && r.data !== null, name + ": warnings must not block (" + r.errors.map(e => e.message).join("; ") + ")");
      assert(r.warnings.some(w => w.sheet === sheet && w.row === row && word.test(w.message)),
        name + ": expected a warning on " + JSON.stringify([sheet, row]) + " matching " + word + " — got " + JSON.stringify(r.warnings));
    });
    // With OPT the blank school year of ACC101 becomes 2030–2031 while IT101 says 2026-2027 (see the next test),
    // so the base workbook is checked with a default year equal to IT101's.
    eq(I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), { schoolYear: "2026–2027" }).warnings.length, 0, "the base workbook has no warnings");
  });

  test("a file with both semesters or several school years gets a warning", () => {
    // Every subject in the file goes into one weekly timetable, so a whole year's offerings would be mixed.
    const sameYear = { schoolYear: "2026–2027" };
    const s = cp(SUB); s[1][9] = "2nd";
    const both = I.parseWorkbook(book({ Faculty: F, Subjects: s, Rooms: R }), sameYear);
    assert(both.ok && both.data !== null, "a warning must not block");
    assert(both.warnings.some(w => w.sheet === "Subjects" && w.row === null && w.column === "Semester"
      && /1st and the 2nd semester/.test(w.message) && /one semester at a time/.test(w.message)), JSON.stringify(both.warnings));
    const years = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT);   // 2026–2027 and (blank) 2030–2031
    assert(years.warnings.some(w => w.sheet === "Subjects" && w.row === null && w.column === "School year"
      && /2026–2027/.test(w.message) && /2030–2031/.test(w.message)), JSON.stringify(years.warnings));
  });

  test("names of built-in JavaScript objects are read as plain text", () => {
    // Lookup tables that are plain {} objects would find "constructor" or "__proto__" already in them.
    const f = [["Constructor", "__proto__; toString", 21], ["hasOwnProperty", "Accounting", 12]];
    const s = [["IT101", "BSIT", "x", "BSIT-1A", 3, "__proto__", "Online", 35, 1, "1st"], ["ACC101", "BSA", "x", "BSA-1A", 3, "accounting", "Online", 40, 1, "1st"]];
    const r = I.parseWorkbook(book({ Faculty: f, Subjects: s, Rooms: [["constructor", 40], ["valueOf", 30]] }), OPT);
    assert(r.ok, r.errors.map(e => e.message).join("; "));
    eq(JSON.stringify(r.data.faculty.map(x => [x.name, x.specializations])), JSON.stringify([["Constructor", ["__proto__", "toString"]], ["hasOwnProperty", ["Accounting"]]]));
    eq(JSON.stringify(r.data.sections.map(x => x.requiredSpecialization)), JSON.stringify(["__proto__", "Accounting"]));
    eq(r.data.rooms.map(x => x.name).join(","), "constructor,valueOf");
    eq(r.warnings.length, 0, JSON.stringify(r.warnings));
    // The same words where a day or a status is expected are refused like any unknown word, not crashed on.
    const withF = change => { const x = cp(F); change(x); return book({ Faculty: x, Subjects: SUB, Rooms: R }); };
    const withS = change => { const x = cp(SUB); change(x); return book({ Faculty: F, Subjects: x, Rooms: R }); };
    [["Not available", withF(x => { x[0][6] = "constructor P1"; }), ["Faculty", 2, "Not available"]],
     ["Preferred days", withF(x => { x[0][5] = "constructor"; }), ["Faculty", 2, "Preferred days"]],
     ["Teaching time", withF(x => { x[0][7] = "__proto__"; }), ["Faculty", 2, "Teaching time"]],
     ["Employment status", withF(x => { x[0][3] = "constructor"; }), ["Faculty", 2, "Employment status"]],
     ["Fixed day", withS(x => { x[1][12] = "constructor"; }), ["Subjects", 3, "Fixed day"]]].forEach(([name, sheets, where]) => {
      let res;
      try { res = I.parseWorkbook(sheets, OPT); } catch (e) { throw new Error(name + ": the check crashed (" + e.message + ")"); }
      assert(!res.ok, name + ": should be refused");
      eq(JSON.stringify([res.errors[0].sheet, res.errors[0].row, res.errors[0].column]), JSON.stringify(where), name + " (" + res.errors[0].message + ")");
    });
  });

  // ====================================================================
  // 2b. THE TEMPLATE'S OWN FACULTY COLUMNS (since the panel revisions, 2026-12-12)
  // ====================================================================
  // tBook([{ key: value }]): a workbook whose Faculty sheet has the template's columns (I.COLUMNS), one row per object.
  const tBook = list => Object.assign(book({ Faculty: [], Subjects: SUB, Rooms: R }),
    { Faculty: [I.COLUMNS.Faculty.map(c => c.header)].concat(list.map(o => I.COLUMNS.Faculty.map(c => (o[c.key] == null ? "" : o[c.key])))) });
  const T1 = { lastName: "Santos", firstName: "Maria", subjectAreas: "Programming; Databases" }, T2 = { lastName: "Reyes", firstName: "Jose", subjectAreas: "Accounting", employmentStatus: "Part-time" };
  const tParse = list => I.parseWorkbook(tBook(list), OPT);

  test("the maximum hours come from the Employment status (Full-time 24, Part-time 12); a Max units or Max hours column is not read, with a note", () => {
    assert(!I.COLUMNS.Faculty.some(c => /^max/i.test(c.header) || c.key === "maxUnits"), "not in the template");
    const r = tParse([T1, T2, Object.assign({}, T1, { firstName: "Ana", employmentStatus: "Contractual" })]); assert(r.ok, r.errors.map(e => e.message).join("; "));
    eq(JSON.stringify(r.data.faculty.map(f => f.maxUnits)), "[24,12,12]", "no status: Full-time; Contractual: Part-time");
    assert(!r.notes.some(n => /Max/.test(n.message)), "no note without the column");
    const why = h => "The column '" + h + "' is not read: a teacher's maximum hours come from the Employment status (Full-time 24, Part-time 12).";
    const old = I.parseWorkbook(book({ Faculty: [F[0], ["Ben Cruz", "Programming", 0, "Part-time"]], Subjects: SUB, Rooms: R }), OPT);
    assert(old.ok, "an older file's number is not checked: " + old.errors.map(e => e.message).join("; "));
    eq(JSON.stringify(old.data.faculty.map(f => f.maxUnits)), "[24,12]", "its own numbers (21 and 0) are not used");
    assert(old.notes.some(n => n.sheet === "Faculty" && n.row === 1 && n.column === "Max units *" && n.message === why("Max units")), JSON.stringify(old.notes));
    const mid = tBook([T1, T2]); mid.Faculty = mid.Faculty.map((row, i) => row.concat([i ? 60 : "Max hours *"]));   // a file from 2026-12-12 to 2026-12-13
    const m = I.parseWorkbook(mid, OPT); assert(m.ok, m.errors.map(e => e.message).join("; "));
    eq(JSON.stringify(m.data.faculty.map(f => f.maxUnits)), "[24,12]"); assert(m.notes.some(n => n.message === why("Max hours")), JSON.stringify(m.notes));
  });

  const nameOf = f => JSON.stringify(["name", "lastName", "firstName", "middleName"].filter(k => k in f).map(k => k + "=" + f[k]));
  test("Name in parts: Last name, First name and Middle name make the name (First Middle Last); an older workbook's Name is the whole name", () => {
    eq(I.COLUMNS.Faculty.slice(0, 3).map(c => c.header).join("|"), "Last name *|First name *|Middle name");
    const r = tParse([Object.assign({}, T1, { lastName: " Dela  Cruz ", firstName: "Juan", middleName: "Santos" }), T2]); assert(r.ok, r.errors.map(e => e.message).join("; "));
    eq(nameOf(r.data.faculty[0]), JSON.stringify(["name=Juan Santos Dela Cruz", "lastName=Dela Cruz", "firstName=Juan", "middleName=Santos"]));
    eq(nameOf(r.data.faculty[1]), JSON.stringify(["name=Jose Reyes", "lastName=Reyes", "firstName=Jose"]), "no middle name: left out");
    assert(!r.notes.some(n => /column .Name/.test(n.message)), "no note for the template's own columns");
    const old = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT); assert(old.ok, old.errors.map(e => e.message).join("; "));
    eq(nameOf(old.data.faculty[0]), JSON.stringify(["name=" + F[0][0]]), "a whole name, without parts");
    assert(old.notes.some(n => n.sheet === "Faculty" && n.row === 1 && n.message === "The column 'Name' is read as the whole name (the template now has Last name, First name and Middle name)."), JSON.stringify(old.notes));
    eq(problem(I.parseWorkbook(book({ Faculty: [F[0], ["", "Programming", 21]], Subjects: SUB, Rooms: R }), OPT)), "Faculty | 3 | Name | This cell is required.", "an old file's error names its own column");
    const ex = tParse([Object.assign({}, T1, { lastName: "EXAMPLE Santos" }), T1, T2]); assert(ex.ok); eq(ex.data.faculty.length, 2, "an EXAMPLE row is found by its Last name");
  });

  test("the workbook roster keeps every Faculty row for Add Faculty (2026-12-15): parts, ID, areas, status, days, times and slots", () => {
    const r = tParse([
      Object.assign({}, T1, { middleName: "Lopez", idNumber: " 2023-0145 ", employmentStatus: "Part-time", preferredDays: "Mon; Wed", notAvailable: "Sat P1", teachingTime: "Morning; Evening", preferredTimeSlots: "Mon P2; Wed P3" }),
      T2,
    ]);
    assert(r.ok, r.errors.map(e => e.message).join("; "));
    const [f0, f1] = r.data.faculty, [m, j] = r.roster;
    eq(r.roster.length, 2);
    assert(!("id" in m) && !("maxUnits" in m) && !("preferredSlotIds" in m), "no id, maxUnits or removed preferredSlotIds");
    eq(m.name, "Maria Lopez Santos"); eq(m.lastName, "Santos"); eq(m.firstName, "Maria"); eq(m.middleName, "Lopez");
    eq(m.idNumber, "2023-0145"); eq(m.employmentStatus, "Part-time");
    eq(JSON.stringify(m.specializations), '["Programming","Databases"]');
    eq(JSON.stringify(m.preferredDays), '["Mon","Wed"]');
    eq(JSON.stringify(m.unavailableSlotIds), JSON.stringify([id("Sat", 1)]));
    eq(JSON.stringify(m.preferredTimeSlotIds), JSON.stringify([id("Mon", 2), id("Wed", 3)]));
    eq(JSON.stringify(m.teachingTimes), '["Morning","Evening"]');
    assert(!("idNumber" in j), "a row with no ID keeps none");
    eq(j.name, "Jose Reyes"); eq(j.firstName, "Jose"); eq(j.lastName, "Reyes"); eq("middleName" in j, false);
    eq(JSON.stringify(j.preferredDays), JSON.stringify(f1.preferredDays));
    // An older whole-name workbook row keeps the whole name only.
    const old = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT); assert(old.ok, old.errors.map(e => e.message).join("; "));
    eq(old.roster[0].name, "Maria Santos"); assert(!("lastName" in old.roster[0]) && !("firstName" in old.roster[0]) && !("middleName" in old.roster[0]), "no name parts");
    eq(JSON.stringify(old.roster[0].specializations), JSON.stringify(old.data.faculty[0].specializations));
    // Lists are copies: changing the roster never changes the Faculty list.
    r.roster[0].specializations.push("Art"); r.roster[0].preferredDays.push("Fri");
    r.roster[0].unavailableSlotIds.push(99); r.roster[0].preferredTimeSlotIds.push(99); r.roster[0].teachingTimes.push("Afternoon");
    assert(!f0.specializations.includes("Art") && !f0.preferredDays.includes("Fri") && !f0.unavailableSlotIds.includes(99)
      && !f0.preferredTimeSlotIds.includes(99) && !f0.teachingTimes.includes("Afternoon"), "independent copies");
    // A file with errors changes nothing: no roster.
    const bad = tParse([T1, Object.assign({}, T2, { subjectAreas: "" })]); assert(!bad.ok); eq(bad.roster.length, 0);
  });

  test("Name in parts: a missing last or first name is refused on its cell; so are two teachers whose names come out the same", () => {
    eq(problem(tParse([Object.assign({}, T1, { firstName: "" }), T2])), "Faculty | 2 | First name | This cell is required.");
    eq(problem(tParse([Object.assign({}, T1, { lastName: "", middleName: "Lopez" }), T2])), "Faculty | 2 | Last name | This cell is required.");
    eq(problem(tParse([T1, T2, Object.assign({}, T2, { subjectAreas: "Programming" }), Object.assign({}, T1, { lastName: "", firstName: "" })])),
      "Faculty | 4 | Last name | Another teacher on row 3 has the same name. Names must be different, because a teacher's sign-in account is linked by name.");
    eq(problem(tParse([Object.assign({}, T1, { firstName: "Maria Lopez" }), Object.assign({}, T1, { lastName: "lopez santos", firstName: " MARIA " })])),
      "Faculty | 3 | Last name | Another teacher on row 2 has the same name. Names must be different, because a teacher's sign-in account is linked by name.", "the same name from other parts");
    eq(problem(tParse([Object.assign({}, T1, { lastName: "", firstName: "" }), T2])), "Faculty | 2 | Last name | This cell is required.", "no name at all");
    const long = "x".repeat(60);   // each part may have 120 characters, the whole name too
    eq(problem(tParse([Object.assign({}, T1, { lastName: long, firstName: long }), T2])).replace(/\(.*\)/, "(…)"), "Faculty | 2 | Last name | The whole name (…) is longer than 120 characters.");
  });

  test("the subjects' hours against the teachers' maximum hours: a laboratory unit counts 3", () => {
    // Maria (Programming, Full-time: 24) and Jose (Accounting, Part-time: 12): a 3-unit laboratory class (9 hours) and a 3-unit
    // online class (3 hours); then three more 3-unit laboratory classes (27 hours).
    const w = (list, more) => { const b = tBook(list); if (more) b.Subjects = b.Subjects.concat(more); return I.parseWorkbook(b, OPT).warnings.map(x => x.message).filter(m => /maximum hours/.test(m)).join(" | "); };
    eq(w([T1, T2]), "", "36 hours of maximums for 12 hours of classes");
    const labs = ["B", "C", "D"].map(x => ["IT102", "BSIT", "Programming 2", "BSIT-1" + x, 3, "Programming", "Laboratory", 35, 1, "1st", "2026-2027", "Major", "", "", ""]);
    eq(w([T1, T2], labs), "The subjects add up to 39 hours a week, but the teachers' maximum hours add up to 36, so some classes will wait for a teacher.");
  });

  // ====================================================================
  // 3. THE TEMPLATE AND "DOWNLOAD CURRENT DATA"
  // ====================================================================
  test("the template has four sheets, exact headers and EXAMPLE rows that are skipped", () => {
    const t = I.templateRows(); eq(Object.keys(t).join(","), "Instructions,Faculty,Subjects,Rooms");
    I.SHEETS.forEach(s => { eq(t[s][0].join("|"), I.COLUMNS[s].map(c => c.header).join("|")); eq(t[s].length, 3); });
    const text = t.Instructions.map(r => r.join(" ")).join("\n"); assert(/P1 +7:00-8:30 AM/.test(text) && /P4 +11:30 AM-1:00 PM/.test(text) && /EXAMPLE/.test(text), "the periods are listed with 12-hour times");
    assert(/different name, because a teacher's sign-in account is linked by name/.test(text) && !/sign in (with it|by name)/.test(text), "the Name line explains the sign-in account link");
    assert(/Teaching time: .*Morning \(P1-P3, 7:00-11:30 AM\).*Afternoon \(P4-P6, 11:30 AM-4:00 PM\).*Evening \(P7-P9, 4:00-8:30 PM\)/.test(text), "the Teaching time line lists the three times");
    assert(/never/.test(text.split("\n").find(l => /^Teaching time:/.test(l)) || ""), "and says the schedule never goes outside them");
    eq(I.COLUMNS.Faculty[3].header, "ID number", "after the name parts, and not required");
    const codeLine = text.split("\n").find(l => /^OrangeApps code and ClassIn code:/.test(l)) || ""; assert(/May be empty/.test(codeLine) && /Class codes/.test(codeLine) && /Text/.test(codeLine), "the codes line: " + codeLine);
    const line = text.split("\n").find(l => /^ID number:/.test(l)) || ""; assert(/different/.test(line) && /May be empty/.test(line) && /username/.test(line) && /Text/.test(line), "the ID number line: " + line);
    const r = I.parseWorkbook(t); assert(!r.ok); assert(r.errors.some(e => e.sheet === "Faculty" && e.row === null), "only the examples, so no data");
  });

  // ---- 3b. Lecture units and Lab units (2026-12-13, panel items 1 and 6): they replace Units and Class type ----
  // newSubjects(rows): a workbook whose Subjects sheet has the template's own columns. subRow: code, section, lecture, lab, area.
  const newSubjects = rows => Object.assign(book({ Faculty: F, Subjects: null, Rooms: R }), { Subjects: [I.COLUMNS.Subjects.map(c => c.header)].concat(rows) });
  const subRow = (code, section, lecture, lab, area) => [code, "", "", section, lecture, lab, area || "Programming", 30, 1, "1st"];
  const unitsOf = r => JSON.stringify(r.data.sections.map(s => [s.units, s.labUnits, s.roomTypeRequired, E.hoursOf(s)]));
  const problems = r => r.errors.map(e => [e.sheet, e.row, e.column, e.message].join(" | ")).join(" / ");

  test("the template's Subjects sheet has Lecture units and Lab units, not Units and Class type, and says what they count", () => {
    eq(I.COLUMNS.Subjects.slice(4, 7).map(c => c.header).join(), "Lecture units *,Lab units *,Subject area *");
    assert(!I.COLUMNS.Subjects.some(c => /^(units|class type)/i.test(c.header)), "no Units or Class type");
    const t = I.templateRows(), h = t.Subjects[0], at = name => h.indexOf(name);
    eq(t.Subjects.slice(1).map(row => row[0] + " " + row[at("Lecture units *")] + "+" + row[at("Lab units *")]).join(), "EXAMPLE IT101 2+1,EXAMPLE ACC101 3+0");
    const text = t.Instructions.map(r => r[0]).join("\n");
    assert(/^Lecture units \*: a whole number from 0 to 10/m.test(text) && /^Lab units \*: a whole number from 0 to 10/m.test(text), "a line for each");
    assert(/2 lecture \+ 1 lab units: 5 hours/.test(text) && /needs a laboratory/.test(text) && /held online/.test(text), "what they count and need");
    assert(!/^(Units|Class type) \*/m.test(text) && !/9 hours/.test(text), "no line for the old columns");
  });

  test("Lecture units and Lab units: the units are their sum, lab units make a laboratory class, and each lab unit counts 3 hours", () => {
    const r = I.parseWorkbook(newSubjects([subRow("IT101", "BSIT-1A", 2, 1), subRow("ACC101", "BSA-1A", 3, 0, "Accounting"), subRow("IT102", "BSIT-1A", 0, 1)]), OPT);
    assert(r.ok, problems(r));
    eq(unitsOf(r), '[[3,1,"laboratory",5],[3,0,"online",3],[1,1,"laboratory",3]]');
    assert(!r.notes.some(n => /Units|Class type/.test(n.message)), "no note about the old columns: " + JSON.stringify(r.notes));
  });

  test("Lecture units and Lab units: whole numbers from 0 to 10, both required, together 1 to 10", () => {
    const one = row => problems(I.parseWorkbook(newSubjects([row]), OPT));
    eq(one(subRow("IT101", "BSIT-1A", 0, 0)), "Subjects | 2 | Lecture units | Lecture units and Lab units together must be 1 to 10.");
    eq(one(subRow("IT101", "BSIT-1A", 8, 3)), "Subjects | 2 | Lecture units | Lecture units and Lab units together must be 1 to 10.");
    eq(one(subRow("IT101", "BSIT-1A", "", 1)), "Subjects | 2 | Lecture units | This cell is required.");
    eq(one(subRow("IT101", "BSIT-1A", 2, 1.5)), "Subjects | 2 | Lab units | Use a whole number from 0 to 10.");
    eq(one(subRow("IT101", "BSIT-1A", -1, 1)), "Subjects | 2 | Lecture units | Use a whole number from 0 to 10.");
    const b = newSubjects([subRow("IT101", "BSIT-1A", 2, 1)]); b.Subjects[0][5] = "Something else";
    assert(/The required column 'Lab units' is missing from row 1/.test(problems(I.parseWorkbook(b, OPT))), "a missing column: " + problems(I.parseWorkbook(b, OPT)));
  });

  test("an older workbook's Units and Class type still upload: a Laboratory class's units are all lab units (as counted before), with a note", () => {
    const r = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT);
    assert(r.ok, problems(r));
    eq(unitsOf(r), '[[3,3,"laboratory",9],[3,0,"online",3]]');
    assert(r.notes.some(n => n.sheet === "Subjects" && n.message === "The columns 'Units' and 'Class type' are from an older template: a Laboratory class's units are read as lab units (3 hours each), an Online class's as lecture units (1 hour each)."), JSON.stringify(r.notes));
  });

  test("the current data downloads with Lecture units and Lab units; a class saved before keeps its hours", () => {
    const s = (over) => Object.assign({ id: 0, subjectCode: "IT101", subjectName: "", sectionName: "BSIT-1A", program: "BSIT", units: 3, requiredSpecialization: "Programming",
      roomTypeRequired: "laboratory", enrolledStudents: 30, yearLevel: 1, semester: "1st Semester", schoolYear: "2030–2031", category: "Major", fixedSlotId: null, prerequisiteCode: null }, over);
    const rows = I.currentDataRows({ faculty: [], rooms: [], sections: [s({ labUnits: 1 }), s({ id: 1, sectionName: "BSIT-1B" }), s({ id: 2, sectionName: "BSIT-1C", roomTypeRequired: "online", labUnits: 0 })] }).Subjects;
    const at = name => rows[0].indexOf(name);
    eq(rows.slice(1).map(row => row[at("Lecture units *")] + "+" + row[at("Lab units *")]).join(), "2+1,0+3,3+0");
  });

  test("current data -> workbook rows -> back again gives the same data", () => {
    const d = E.generateExpandedData(3);
    d.faculty.forEach(f => { f.preferredSlotIds = []; f.unavailableSlotIds.sort((a, b) => a - b); f.preferredDays = E.DAYS.filter(x => f.preferredDays.includes(x)); });
    const times = [["Evening"], ["Morning", "Afternoon"], [], ["Afternoon", "Evening"]];
    d.faculty.forEach((f, i) => { f.teachingTimes = times[i % times.length]; });
    d.faculty[4].idNumber = "";                              // one teacher without an ID number
    delete d.faculty[5].lastName; delete d.faculty[5].firstName; d.faculty[5].name = "Whole Name Only";   // a teacher from before names had parts
    d.faculty[6].middleName = "Lopez"; d.faculty[6].name = E.fullName(d.faculty[6]);                      // one with a middle name
    d.sections[0] = E.withCodes(d.sections[0], { orangeAppsCode: "00007", classInCode: "" });   // a code with zeros, and one class without the other
    d.sections[1] = E.withCodes(d.sections[1], { orangeAppsCode: "", classInCode: "" });
    const r = I.parseWorkbook(I.currentDataRows(d), { schoolYear: d.sections[0].schoolYear });
    assert(r.ok, r.errors.map(e => e.message).join("; "));
    const pick = (list, keys) => JSON.stringify(list.map(x => keys.map(k => x[k])));
    eq(JSON.stringify(r.data.faculty.map(f => f.idNumber)), JSON.stringify(d.faculty.map(f => f.idNumber || undefined)));
    eq(JSON.stringify(r.data.faculty.map(nameOf)), JSON.stringify(d.faculty.map(nameOf)), "the names, in parts or whole");
    eq(pick(r.data.faculty, ["name", "specializations", "maxUnits", "preferredDays", "unavailableSlotIds", "employmentStatus", "teachingTimes"]),
       pick(d.faculty, ["name", "specializations", "maxUnits", "preferredDays", "unavailableSlotIds", "employmentStatus", "teachingTimes"]));
    eq(pick(r.data.sections, ["subjectCode", "subjectName", "sectionName", "program", "units", "labUnits", "requiredSpecialization", "roomTypeRequired", "enrolledStudents", "yearLevel", "semester", "schoolYear", "category", "fixedSlotId", "prerequisiteCode"]),
       pick(d.sections, ["subjectCode", "subjectName", "sectionName", "program", "units", "labUnits", "requiredSpecialization", "roomTypeRequired", "enrolledStudents", "yearLevel", "semester", "schoolYear", "category", "fixedSlotId", "prerequisiteCode"]));
    eq(pick(r.data.rooms, ["name", "capacity"]), pick(d.rooms, ["name", "capacity"]));
    eq(JSON.stringify(r.data.sections.map(E.codesOf)), JSON.stringify(d.sections.map(E.codesOf)), "the codes");
    eq(JSON.stringify(I.TEXT_COLUMNS), JSON.stringify({ Subjects: ["OrangeApps code", "ClassIn code"], "Class codes": ["OrangeApps code", "ClassIn code"] }), "the columns a downloaded file keeps as text");
  });

  // ====================================================================
  // 4. THE LIST OF CLASS CODES
  // ====================================================================
  const CLASSES = [
    { id: 11, program: "BSIT", subjectCode: "IT301", subjectName: "Systems", sectionName: "BSIT-3A", orangeAppsCode: "0001", classInCode: "2001" },
    { id: 12, program: "BSIT", subjectCode: "IT302", subjectName: "Integration", sectionName: "BSIT-3A", orangeAppsCode: "0002" },
    { id: 13, program: "BSCS", subjectCode: "GE101", subjectName: "", sectionName: "BSCS-1A" },
    { id: 14, program: "BSIT", subjectCode: "IT301", subjectName: "Systems", sectionName: "BSIT-3B", classInCode: "2004" },
  ];
  const HEAD = ["Subject code", "Section", "OrangeApps code", "ClassIn code"];
  const list = (rows, head) => ({ "Class codes": [head || HEAD].concat(rows) });
  const codes = (rows, head, options) => I.parseCodes(list(rows, head), CLASSES, options);
  const fine = r => { assert(r.ok, JSON.stringify(r.errors)); return r; };
  const brief = r => fine(r).changes.map(c => c.id + " " + c.label + " " + (c.from || "-") + ">" + c.to).join(", ");
  const bad = r => { assert(!r.ok, "should be refused"); eq(r.changes.length, 0, "nothing to apply"); return r.errors.map(e => [e.row, e.column, e.message].join(" | ")).join(" || "); };

  test("the list of class codes: one row per class, by program, section and subject, with what the office needs to know; read back it changes nothing", () => {
    const rows = I.codesRows(CLASSES, s => ({ teacher: "T" + s.id, day: "Mon", time: "7:00-8:30 AM" }))["Class codes"];
    eq(rows[0].join("|"), "Program|Subject code|Subject name|Section|Teacher|Day|Time|OrangeApps code|ClassIn code");
    eq(rows.slice(1).map(r => r.join("|")).join("\n"), ["BSCS|GE101||BSCS-1A|T13|Mon|7:00-8:30 AM||", "BSIT|IT301|Systems|BSIT-3A|T11|Mon|7:00-8:30 AM|0001|2001", "BSIT|IT302|Integration|BSIT-3A|T12|Mon|7:00-8:30 AM|0002|", "BSIT|IT301|Systems|BSIT-3B|T14|Mon|7:00-8:30 AM||2004"].join("\n"));
    const r = fine(I.parseCodes({ "Class codes": rows }, CLASSES)); eq(r.changes.length, 0); eq(JSON.stringify(r.counts), JSON.stringify({ rows: 4, added: 0, changed: 0, same: 4, missing: 0 }));
    eq(I.codesRows(CLASSES)["Class codes"][1].slice(4, 7).join("|"), "||", "before there is a schedule");
    eq(CLASSES.map(c => c.id).join(), "11,12,13,14", "the classes are not reordered");
  });

  test("the list: new, changed and unchanged codes; an empty cell leaves the code as it is; classes not in it are counted", () => {
    const r = codes([["IT301", "BSIT-3A", "0001", "9001"], [" it302 ", "bsit-3a", "", "2002"], ["GE101", "BSCS-1A", "", ""]]);
    eq(brief(r), "11 ClassIn 2001>9001, 12 ClassIn ->2002");
    eq(JSON.stringify(r.counts), JSON.stringify({ rows: 3, added: 1, changed: 1, same: 1, missing: 1 }));
    eq(JSON.stringify(r.changes[0]), JSON.stringify({ id: 11, name: "IT301 · BSIT-3A", key: "classInCode", label: "ClassIn", from: "2001", to: "9001" }));
    eq(JSON.stringify(CLASSES[0]), JSON.stringify({ id: 11, program: "BSIT", subjectCode: "IT301", subjectName: "Systems", sectionName: "BSIT-3A", orangeAppsCode: "0001", classInCode: "2001" }), "nothing is changed by the check");
    eq(brief(codes([])), ""); eq(brief(codes([["", "", "", ""], [null, null, null, null]])), "", "blank rows");
  });

  test("the list: columns in any order, other spellings, others ignored; only one platform is fine; another sheet name when it is the only one", () => {
    eq(brief(codes([["x", 5, "BSCS-1A", "GE101", "y"]], ["Teacher", "ClassIn", "Section *", " subject  CODE", "Notes"])), "13 ClassIn ->5");
    eq(brief(codes([["GE101", "BSCS-1A", "7", "8"]], ["Course code", "Section", "LMS", "CLASSIN"])), "13 OrangeApps ->7, 13 ClassIn ->8");
    eq(brief(codes([["GE101", "BSCS-1A", "7"]], ["Subject code", "Section", "LMS code"])), "13 OrangeApps ->7");
    eq(brief(codes([["GE101", "BSCS-1A", "7"]], ["Subject code", "Section", "OrangeApps"])), "13 OrangeApps ->7");
    eq(brief(I.parseCodes({ Sheet1: [HEAD, ["GE101", "BSCS-1A", "", "8"]] }, CLASSES)), "13 ClassIn ->8");
    eq(brief(I.parseCodes({ Other: [["x"]], "class CODES": [HEAD, ["GE101", "BSCS-1A", "", "8"]] }, CLASSES)), "13 ClassIn ->8", "the sheet of that name");
  });

  test("the list: which sheet of a file holds it", () => {
    eq(I.codesSheet(["2026", "class CODES", "x"]), "class CODES", "the one of that name");
    eq(I.codesSheet(["Codes", "2026"]), "Codes", "otherwise the file's first one"); eq(I.codesSheet([]), undefined);
  });

  test("the list: read as Excel shows it; a date or a too long number is refused", () => {
    const opt = (shown, dates) => ({ shown: { "Class codes": [HEAD, ["GE101", "BSCS-1A"].concat(shown)] }, dates: { "Class codes": dates || {} } });
    eq(brief(codes([["GE101", "BSCS-1A", 7, 284000001]], null, opt(["00007", "284000001"]))), "13 OrangeApps ->00007, 13 ClassIn ->284000001");
    eq(bad(codes([["GE101", "BSCS-1A", 44927, ""]], null, opt(["Jan-23", null], { "1:2": "Jan-23" }))), "2 | OrangeApps code | Excel changed this code into a date (Jan-23). Format the column as Text and type it again.");
    eq(bad(codes([["GE101", "BSCS-1A", "", 1234567890123456]])), "2 | ClassIn code | Excel keeps only the first 15 digits of a number. Format the column as Text and type the code again.");
  });

  test("the list: every mistake is named by row and column, and one mistake refuses the whole list", () => {
    eq(bad(codes([["IT301", "BSIT-3A", "", "9001"], ["IT999", "BSIT-3A", "1", ""]])), "3 | Subject code | There is no class IT999 · BSIT-3A.");
    eq(bad(codes([["IT301", "BSIT-9Z", "1", ""]])), "2 | Subject code | There is no class IT301 · BSIT-9Z.");
    eq(bad(codes([["", "BSIT-3A", "1", ""]])), "2 | Subject code | This cell is required."); eq(bad(codes([["IT301", " ", "1", ""]])), "2 | Section | This cell is required.");
    eq(bad(codes([["IT301", "BSIT-3A", "1", ""], ["it301", " BSIT-3A", "", "2"]])), "3 | Subject code | IT301 · BSIT-3A is on row 2 already.");
    eq(bad(codes([["GE101", "BSCS-1A", "x".repeat(41), "1\u200b"]])), "2 | OrangeApps code | A code can have at most 40 characters. || 2 | ClassIn code | A code cannot have invisible characters.");
    const twins = CLASSES.concat([{ id: 15, subjectCode: "ge101", sectionName: "BSCS-1A" }]);
    eq(bad(I.parseCodes(list([["GE101", "BSCS-1A", "1", ""]]), twins)), "2 | Subject code | Two classes are GE101 · BSCS-1A, so this row could mean either. Type their codes in Subjects.");
    eq(brief(codes([["IT999", "BSIT-3A", "", ""], ["", "", "", ""], ["IT301", "BSIT-3A", "", ""], ["IT301", "BSIT-3A", "", "9001"]])), "11 ClassIn 2001>9001", "a row without a code is never a mistake");
    const many = codes(Array.from({ length: 2001 }, (_, i) => ["X" + i, "Y", "1", ""])); eq(bad(many), " |  | The list has 2001 rows. At most 2000 are allowed.");
  });

  test("the list: a file that is not one", () => {
    const need = " | Row 1 | The first row needs the columns Subject code and Section, and OrangeApps code or ClassIn code. Use Download list to get them.".replace(" | Row 1", "1 | ");
    [[["Subject code", "OrangeApps code"]], [["Section", "ClassIn code"]], [["Subject code", "Section"]], [[]], [], [["Name", "Max units"]]].forEach(rows => eq(bad(I.parseCodes({ "Class codes": rows }, CLASSES)), need, JSON.stringify(rows)));
    eq(bad(I.parseCodes({}, CLASSES)), need); eq(bad(I.parseCodes(null, CLASSES)), need);
  });

  test("the list: the same code on two classes of one platform is a warning about the codes it changes", () => {
    eq(JSON.stringify(fine(codes([["GE101", "BSCS-1A", "", "2001"]])).warnings), JSON.stringify(["IT301 · BSIT-3A and GE101 · BSCS-1A have the same ClassIn code (2001)."]));
    eq(fine(codes([["IT301", "BSIT-3A", "", "5"], ["GE101", "BSCS-1A", "", "2001"]])).warnings.length, 0, "the other one changes away in the same list");
    eq(fine(codes([["GE101", "BSCS-1A", "2001", ""]])).warnings.length, 0, "another platform");
    const twice = CLASSES.map(c => Object.assign({}, c, { orangeAppsCode: "same" })); eq(fine(I.parseCodes(list([["GE101", "BSCS-1A", "", "8"]]), twice)).warnings.length, 0, "not about codes it leaves alone");
  });

  test("codesLost: how many classes have a code that the new data does not have for them", () => {
    const file = (...l) => l.map(([subjectCode, sectionName, o, c], i) => E.withCodes({ id: i, subjectCode, sectionName }, { orangeAppsCode: o, classInCode: c }));
    eq(I.codesLost(CLASSES, file(["IT301", "BSIT-3A", "0001", "9"], ["it302", "bsit-3a ", "5", ""], ["GE101", "BSCS-1A", "", ""], ["IT301", "BSIT-3B", "", "2004"])), 0, "kept or replaced");
    eq(I.codesLost(CLASSES, file(["IT301", "BSIT-3A", "0001", ""])), 3, "one lacks a code, two are not in the file; a class without codes has none to lose");
    eq(I.codesLost([], file(["IT301", "BSIT-3A", "1", "2"])), 0); eq(I.codesLost(null, null), 0);
  });

  test("the template says where to upload it: the Class Schedules page", () => {
    const text = I.templateRows().Instructions.map(r => r.join(" ")).join("\n");
    assert(/upload it in SchedWiseAI on the Class Schedules page/.test(text), "the upload step names Class Schedules");
    assert(!/Settings/.test(text), "the template no longer sends people to Settings");
  });

  // ====================================================================
  // THE CHAIRS SHEET (Department Chairs: deans and program heads)
  // ====================================================================
  const DEPTS = () => JSON.parse(JSON.stringify(D.DEFAULT_DEPARTMENTS));
  const CHAIRS = () => DEPTS().map((d, k) => ["2026-C" + k, "Dean " + k, d.name]);
  const withChairs = rows => book({ Faculty: F, Subjects: SUB, Rooms: R, Chairs: rows });
  const errorsOf = r => r.errors.map(e => [e.sheet, e.row, e.column, e.message].join(" | "));

  test("the template's sheet is Deans and Program Chairs; sheets called Deans and Program Heads or Chairs are read the same way", () => {
    eq(I.DEANS_SHEET, "Deans and Program Chairs");
    eq(Object.keys(I.templateRows({ departments: DEPTS() })).join(), "Instructions,Faculty,Subjects,Rooms,Deans and Program Chairs");
    eq(Object.keys(I.chairsTemplateRows({ departments: DEPTS() })).join(), "Deans and Program Chairs");
    eq(JSON.stringify(I.textColumns("Deans and Program Chairs")), JSON.stringify(["Employee No. *"])); eq(JSON.stringify(I.textColumns("Deans and Program Heads")), JSON.stringify(["Employee No. *"]));
    eq(I.knownSheet("deans and  program chairs"), "Chairs"); eq(I.knownSheet("deans and  program heads"), "Chairs"); eq(I.knownSheet("Chairs"), "Chairs"); eq(I.knownSheet("faculty"), "Faculty"); eq(I.knownSheet("Other"), undefined);
    const rows = withChairs(CHAIRS()).Chairs, base = () => book({ Faculty: F, Subjects: SUB, Rooms: R });
    const as = name => I.parseWorkbook(Object.assign(base(), { [name]: rows }), OPT), asNew = as("Deans and Program Chairs");
    for (const name of ["Deans and Program Heads", "Chairs"]) { const old = as(name); assert(asNew.ok && old.ok, errorsOf(asNew).concat(errorsOf(old)).join("; ")); eq(JSON.stringify(asNew.chairs), JSON.stringify(old.chairs), name); }
    eq(asNew.counts.chairs, DEPTS().length);
    const bad = rows.concat([["", "Dean X", "Nursing"]]);
    for (const name of ["Deans and Program Chairs", "Deans and Program Heads", "Chairs"])
      eq(errorsOf(I.parseWorkbook(Object.assign(base(), { [name]: bad }), OPT)).join(), name + " | 12 |  | The Employee No. is missing.", "the sheet is named as in the file");
    const alone = I.parseChairs({ "Deans and Program Chairs": rows }, { departments: DEPTS() }); assert(alone.ok, JSON.stringify(alone.errors)); eq(alone.make.length, DEPTS().length);
    eq(I.parseChairs({ "Deans and Program Chairs": [rows[0]] }, { departments: DEPTS() }).errors[0].message, "The list has no Deans or Program Chairs (EXAMPLE rows are skipped).");
    eq(I.chairsSheet(["Instructions", "Deans and Program Chairs"]), "Deans and Program Chairs"); eq(I.chairsSheet(["Instructions", "Deans and Program Heads"]), "Deans and Program Heads"); eq(I.chairsSheet(["Chairs"]), "Chairs");
    assert(I.templateRows({ departments: DEPTS() }).Instructions.some(r => /^DEANS AND PROGRAM CHAIRS SHEET/.test(r[0])), "the instructions name the sheet");
  });

  test("EVERY DEPARTMENT: the Position column says Dean or Program Chair; without it, or empty, a Program Chair; anything else stops the upload", () => {
    const positions = ["Dean", "Program Chair", "program head", "", "DEAN", "Chairperson", "Department Chair", "Program Chairperson", "Department Head", "College Dean"];
    const sheet = CHAIRS().map((r, k) => r.concat(positions[k]));
    eq(I.COLUMNS.Chairs.map(c => c.header).join("|"), "Employee No. *|Last name *|First name *|Middle name|Department *|Position", "optional, and last: an older sheet is the first three");
    const r = I.parseWorkbook(withChairs(sheet), OPT); assert(r.ok, errorsOf(r).join("; "));
    eq(JSON.stringify(r.chairs.map(c => c.position)), JSON.stringify(positions), "as the file says");
    const p = I.parseChairs({ "Deans and Program Chairs": withChairs(sheet).Chairs }, { departments: DEPTS() }); assert(p.ok, JSON.stringify(p.errors));
    eq(p.make.map(m => m.role).join(), "dean,chair,chair,chair,dean,chair,chair,chair,chair,dean");
    // the column anywhere, in any capitals
    const moved = [["POSITION", "Department", "Name", "Employee No."]].concat(sheet.map(([no, name, dept, pos]) => [pos, dept, name, no]));
    eq(I.parseChairs({ x: moved }, { departments: DEPTS() }).make.map(m => m.role).join(), p.make.map(m => m.role).join());
    DEPTS().forEach((d, k) => {
      const wrong = sheet.map((row, j) => (j === k ? row.slice(0, 3).concat("Registrar") : row));
      eq(errorsOf(I.parseWorkbook(withChairs(wrong), OPT)).join(), "Chairs | " + (k + 2) + " |  | The Position “Registrar” is not Dean or Program Chair. Write one of these, or leave it empty for a Program Chair.");
      eq(I.parseChairs({ Chairs: withChairs(wrong).Chairs }, { departments: DEPTS() }).make.length, 0, "all or nothing");
    });
  });

  test("EVERY DEPARTMENT: the Chairs sheet names its chair, by employee number, name and department", () => {
    const r = I.parseWorkbook(withChairs(CHAIRS()), OPT); assert(r.ok, errorsOf(r).join("; "));
    eq(JSON.stringify(r.chairs), JSON.stringify(DEPTS().map((d, k) => ({ employeeNo: "2026-C" + k, name: "Dean " + k, department: d.name, position: "" })))); eq(r.counts.chairs, 10);
    eq(Object.keys(r.data).join(), "faculty,sections,rooms", "accounts are not part of the school's data"); eq(r.warnings.length + 0, I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT).warnings.length);
    DEPTS().forEach((d, k) => {
      // one only; capitals, spaces, the order of the columns and other columns do not matter; EXAMPLE and empty rows are skipped
      const sheet = [["department", "Office", " NAME*", "employee no."], ["x", "", "y", "EXAMPLE 1"], [], ["  " + d.name.toUpperCase() + " ", "Room 1", " Dean  " + k, " 2026-C" + k + " "], [null, null, "  ", ""]];
      const b = book({ Faculty: F, Subjects: SUB, Rooms: R }); b[" chairs "] = sheet; const q = I.parseWorkbook(b, OPT); assert(q.ok, errorsOf(q).join("; "));
      eq(JSON.stringify(q.chairs), JSON.stringify([{ employeeNo: "2026-C" + k, name: "Dean " + k, department: d.name.toUpperCase(), position: "" }])); eq(q.counts.chairs, 1);
      assert(q.notes.some(n => n.sheet === "Chairs" && /1 example row skipped/.test(n.message)) && q.notes.some(n => n.sheet === "Chairs" && /'Office' is not used/.test(n.message)));
      // alone, for the Accounts page: the sheet called Chairs, or the first one
      for (const s of [{ Chairs: sheet }, { Instructions: [["x"]], chairs: sheet }, { Sheet1: sheet, Sheet2: [] }]) { const p = I.parseChairs(s, { departments: DEPTS() }); assert(p.ok, JSON.stringify(p.errors)); eq(JSON.stringify(p.make), JSON.stringify([{ name: "Dean " + k, employeeNo: "2026-C" + k, username: "2026-c" + k, department: d.id, role: "chair" }])); eq(p.kept.length, 0); eq(JSON.stringify(p.rows.map(x => x.row)), "[4]"); }
    });
  });

  test("an older workbook, without a Chairs sheet, imports as before; with an empty one as well", () => {
    const r = I.parseWorkbook(book({ Faculty: F, Subjects: SUB, Rooms: R }), OPT); assert(r.ok); eq(JSON.stringify(r.counts), '{"faculty":2,"sections":2,"rooms":1}'); eq(JSON.stringify(r.chairs), "[]");
    assert(!r.notes.concat(r.warnings).some(n => /chair/i.test(n.message) || n.sheet === "Chairs"), "nothing is said about it");
    for (const sheet of [withChairs([]), Object.assign(book({ Faculty: F, Subjects: SUB, Rooms: R }), { Chairs: withChairs([]).Chairs.concat([["EXAMPLE 1", "x", "y"]]) })]) { const q = I.parseWorkbook(sheet, OPT); assert(q.ok, errorsOf(q).join("; ")); eq(q.chairs.length, 0); eq(q.counts.chairs, 0); }
    const none = Object.assign(book({ Faculty: F, Subjects: SUB, Rooms: R }), { Chairs: [] }); assert(!I.parseWorkbook(none, OPT).ok, "a Chairs sheet without its columns is not one");
    eq(errorsOf(I.parseWorkbook(none, OPT)).join(" / "), "Chairs | 1 | Employee No. | The required column 'Employee No.' is missing from row 1. / Chairs | 1 | Last name | The required column 'Last name' is missing from row 1. / Chairs | 1 | First name | The required column 'First name' is missing from row 1. / Chairs | 1 | Department | The required column 'Department' is missing from row 1.");
  });

  test("EVERY DEPARTMENT: a bad row of the Chairs sheet gets exactly one clear error, and stops the upload", () => {
    DEPTS().forEach((d, k) => {
      const bad = [[["", "Dean", d.name], "The Employee No. is missing."], [["12", "Dean", d.name], "The Employee No. “12” cannot be a username: it needs 3 to 32 letters or numbers."], [["E@100", "Dean", d.name], "The Employee No. “E@100” can use only letters, numbers, spaces, dashes (-), dots (.), slashes (/) and underscores (_)."],
        [["x".repeat(31), "Dean", d.name], "The Employee No. “" + "x".repeat(31) + "” can have at most 30 characters."], [["E-100", "", d.name], "The Name is missing."], [["E-100", "x".repeat(81), d.name], "The name can have at most 80 characters."],
        [["E-100", "Dean", ""], "The Department is missing."], [["E-100", "Dean", d.name + "x"], "The Department “" + d.name + "x” is not in the list of departments."], [["E-100", "Dean", d.id === "it" ? "BSIT" : d.id + "?"], "The Department “" + (d.id === "it" ? "BSIT" : d.id + "?") + "” is not in the list of departments."],
        [["2026-c" + k, "Dean", d.name], "The Employee No. “2026-c" + k + "” is also in another row."], [["", "", "x"], "The Employee No. is missing."], [["1", "", ""], "The Employee No. “1” cannot be a username: it needs 3 to 32 letters or numbers."]];
      for (const [row, message] of bad) { const r = I.parseWorkbook(withChairs(CHAIRS().concat([row])), OPT); eq(errorsOf(r).join(" / "), "Chairs | 12 |  | " + message); assert(!r.ok && r.data === null && r.chairs.length === 0); }
      const all = I.parseWorkbook(withChairs(CHAIRS().concat(bad.map(b => b[0]))), OPT); eq(all.errors.length, bad.length, "one for each"); eq(all.errors.map(e => e.row).join(), bad.map((b, i) => 12 + i).join());
      const p = I.parseChairs({ Chairs: withChairs(CHAIRS().concat(bad.map(b => b[0]))).Chairs }, { departments: DEPTS() }); eq(p.ok, false); eq(p.errors.map(e => e.row + e.message).join(), all.errors.map(e => e.row + e.message).join()); eq(p.make.length + p.kept.length, 0, "all or nothing");
      // the list of departments is the Administrator's
      const list = DEPTS().filter(x => x.id !== d.id); eq(errorsOf(I.parseWorkbook(withChairs(CHAIRS()), Object.assign({ departments: list }, OPT))).join(" / "), "Chairs | " + (k + 2) + " |  | The Department “" + d.name + "” is not in the list of departments.");
      // accounts that are there: a chair is kept, another role stops it; a teacher's number in the Faculty sheet
      const accounts = [{ username: "2026-c" + k, name: "Somebody", role: "chair", department: d.id }], kept = I.parseChairs({ Chairs: withChairs(CHAIRS()).Chairs }, { departments: DEPTS(), accounts }); eq([kept.ok, kept.make.length, JSON.stringify(kept.kept)].join(), ["true", 9, JSON.stringify([{ row: k + 2, username: "2026-c" + k, name: "Dean " + k, differs: false, positionDiffers: false }])].join());
      accounts[0].role = "admin"; eq(errorsOf(I.parseWorkbook(withChairs(CHAIRS()), Object.assign({ accounts }, OPT))).join(), "Chairs | " + (k + 2) + " |  | The Employee No. “2026-C" + k + "” is already the username of Somebody (Super Admin). Change that account's role on the Accounts page instead.");
      const ids = bookWithIds(["2026-C" + k, "x-1"]); ids.Chairs = withChairs(CHAIRS()).Chairs; eq(errorsOf(I.parseWorkbook(ids, OPT)).join(), "Chairs | " + (k + 2) + " |  | The Employee No. “2026-C" + k + "” is the ID number of the teacher Maria Santos.");
      ids.Chairs[k + 1][1] = "maria  santos"; assert(I.parseWorkbook(ids, OPT).ok, "a dean who also teaches");
      eq(I.parseChairs({ Chairs: withChairs(CHAIRS()).Chairs }, { departments: DEPTS(), teachers: [{ name: "Ana", idNumber: "2026-C" + k }] }).errors.length, 1, "the Faculty list that is there");
    });
  });

  test("an Employee No. keeps its zeros, and one that Excel changed is refused", () => {
    const sheets = withChairs([[123, "Dean A", "Nursing"], [20230145, "Dean B", "Pharmacy"], [45000, "Dean C", "Nursing"]]), shown = { Chairs: sheets.Chairs.map(r => r.map(String)) }; shown.Chairs[1][0] = "00123";
    const r = I.parseWorkbook(sheets, Object.assign({ shown }, OPT)); assert(r.ok, errorsOf(r).join("; ")); eq(r.chairs.map(c => c.employeeNo).join(), "00123,20230145,45000");
    const d = I.parseWorkbook(sheets, Object.assign({ shown, dates: { Chairs: { "3:0": "3/15/23" } } }, OPT)); eq(errorsOf(d).join(), "Chairs | 4 |  | Excel changed this Employee No. into a date (3/15/23). Format the column as Text and type it again.");
    const p = I.parseChairs(sheets, { departments: DEPTS(), shown, dates: { Chairs: { "3:0": "3/15/23" } } }); eq(p.errors.map(e => e.row + ": " + e.message).join(), "4: Excel changed this Employee No. into a date (3/15/23). Format the column as Text and type it again."); eq(p.make.length, 0);
    const two = withChairs([["", "Dean", "Nursing"], [45000, "Dean", "Nursing"], ["E-9", "Dean", "x"]]), opts = { dates: { Chairs: { "2:0": "3/15/23" } } };
    eq(I.parseWorkbook(two, Object.assign({}, opts, OPT)).errors.map(e => e.row).join(), "2,3,4", "in the order of the rows"); eq(I.parseChairs(two, opts).errors.map(e => e.row).join(), "2,3,4");
    const b = Object.assign({}, sheets); b.Chairs = b.Chairs.concat([["=1+1", "Dean", "Nursing"]]); assert(!I.parseWorkbook(b, OPT).ok, "a formula's text is no number");
  });

  test("a file that is no list of chairs says so; too many rows are refused", () => {
    for (const s of [{}, { Sheet1: [] }, { Faculty: [["Name *", "Max units *"]] }]) { const p = I.parseChairs(s, { departments: DEPTS() }); eq(p.ok, false); eq(p.errors.length, 1); eq(p.errors[0].message, "The first row needs the columns Employee No., Last name, First name and Department. Use Download template to get them."); }
    const many = { Chairs: withChairs(Array.from({ length: 501 }, (_, k) => ["E-" + k, "Dean " + k, "Nursing"])).Chairs }; eq(I.parseChairs(many, { departments: DEPTS() }).errors.map(e => e.message).join(), "The Chairs sheet has 501 rows. At most 500 are allowed.");
    const w = book({ Faculty: F, Subjects: SUB, Rooms: R }); w.Chairs = many.Chairs; eq(errorsOf(I.parseWorkbook(w, OPT)).join(), "Chairs |  |  | The Chairs sheet has 501 rows. At most 500 are allowed.");
    eq(I.parseChairs({ Chairs: withChairs([]).Chairs }, { departments: DEPTS() }).errors.map(e => e.message).join(), "The list has no Deans or Program Chairs (EXAMPLE rows are skipped).");
  });

  test("EVERY DEPARTMENT: the template has a Deans and Program Chairs sheet and its instructions name it; its examples are skipped; the Deans and Program Chairs that are there can be written back", () => {
    const t = I.templateRows({ departments: DEPTS() }), text = t.Instructions.map(r => r[0]).join("\n"), S = "Deans and Program Chairs";
    eq(t[S][0].join("|"), "Employee No. *|Last name *|First name *|Middle name|Department *|Position"); eq(t[S].length, 3); assert(t[S].slice(1).every(r => /^EXAMPLE/.test(r[0]) && DEPTS().some(d => d.name === r[4])));
    eq(t[S].slice(1).map(r => r[5]).join(), "Dean,Program Chair", "one example of each");
    eq(t[S].slice(1).map(r => r[1] + "/" + r[2]).join(), "Dela Cruz/Ana,Ramos/Jose", "examples in parts, without a title"); assert(!/Dr\./.test(JSON.stringify(t[S])), "no title in the examples");
    DEPTS().forEach(d => assert(text.includes(d.name), d.name)); assert(/DEANS AND PROGRAM CHAIRS SHEET/.test(text) && /username/.test(text));
    assert(/^Position: Dean or Program Chair\. If empty: Program Chair\./m.test(text) && /the same access/.test(text), "the instructions explain Position");
    assert(!/Deans?\/Program|PROGRAM HEADS/.test(text), "the old name is gone from the instructions");
    const own = DEPTS().slice(0, 2).map(d => Object.assign(d, { name: "Own " + d.name })), o = I.templateRows({ departments: own }); assert(o.Instructions.some(r => r[0].includes("Own Nursing")) && !o.Instructions.some(r => r[0].includes("Pharmacy")), "the Super Admin's own list"); assert(o[S].slice(1).every(r => /^Own /.test(r[4])));
    const filled = Object.assign(book({ Faculty: F, Subjects: SUB, Rooms: R }), { Chairs: t[S], Instructions: t.Instructions }), r = I.parseWorkbook(filled, OPT); assert(r.ok); eq(r.chairs.length, 0);
    const only = I.chairsTemplateRows({ departments: DEPTS() }); eq(Object.keys(only).join(), S); eq(JSON.stringify(only[S]), JSON.stringify(t[S])); eq(I.parseChairs(only, { departments: DEPTS() }).errors.map(e => e.message).join(), "The list has no Deans or Program Chairs (EXAMPLE rows are skipped).");
    eq(I.textColumns("Chairs").join(), "Employee No. *", "kept as text by Excel"); eq(I.textColumns("Subjects"), I.TEXT_COLUMNS.Subjects); eq(I.textColumns("Rooms").length, 0); eq(Object.keys(t).join(), "Instructions,Faculty,Subjects,Rooms," + S); eq(I.ALL_SHEETS.join(), "Faculty,Subjects,Rooms,Chairs");
    // the accounts of the Deans and Program Chairs, in the workbook of the current data, with their positions
    const chairs = DEPTS().map((d, k) => ({ employeeNo: "2026-c" + k, name: "Dean " + k, department: d.name, position: k % 2 ? "Program Chair" : "Dean" })), cur = I.currentDataRows({ faculty: [], sections: [], rooms: [], chairs });
    eq(cur[S][0].join("|"), "Employee No. *|Last name *|First name *|Middle name|Department *|Position|Name", "accounts named before: their whole name in a Name column");
    eq(JSON.stringify(cur[S].slice(1)), JSON.stringify(chairs.map(c => [c.employeeNo, "", "", "", c.department, c.position, c.name])));
    const back = I.parseChairs(cur, { departments: DEPTS() }); eq(JSON.stringify(back.rows.map(x => [x.employeeNo, x.name, x.department, x.position])), JSON.stringify(chairs.map(c => [c.employeeNo, c.name, c.department, c.position])));
    eq(back.make.map(m => m.role).join(), chairs.map(c => (c.position === "Dean" ? "dean" : "chair")).join(), "uploaded again, the same positions");
    eq(Object.keys(I.currentDataRows({ faculty: [], sections: [], rooms: [] })).join(), "Faculty,Subjects,Rooms", "without accounts: as before");
  });

  test("the Deans and Program Chairs sheet takes the name in parts, as the Faculty sheet does; a file with one Name still loads", () => {
    const head = I.COLUMNS.Chairs.map(c => c.header), d = DEPTS()[0], S = "Deans and Program Chairs";
    const sheet = [head, ["2026-D1", "Dela Cruz", "Ana", "Lopez", d.name, "Dean"], ["2026-D2", " Ramos ", "Jose", "", d.name, ""]];
    const p = I.parseChairs({ [S]: sheet }, { departments: DEPTS() }); assert(p.ok, JSON.stringify(p.errors));
    eq(JSON.stringify(p.make), JSON.stringify([{ name: "Ana Lopez Dela Cruz", lastName: "Dela Cruz", firstName: "Ana", middleName: "Lopez", employeeNo: "2026-D1", username: "2026-d1", department: d.id, role: "dean" },
      { name: "Jose Ramos", lastName: "Ramos", firstName: "Jose", employeeNo: "2026-D2", username: "2026-d2", department: d.id, role: "chair" }]), "First Middle Last, as teachers");
    for (const [row, message] of [[["2026-D3", "", "Ana", "", d.name], "The Last name is missing."], [["2026-D3", "Cruz", "", "Lopez", d.name], "The First name is missing."], [["2026-D3", "", "", "", d.name], "The Name is missing."]])
      eq(I.parseChairs({ [S]: [head, row] }, { departments: DEPTS() }).errors.map(e => e.message).join(), message);
    const r = I.parseWorkbook(Object.assign(book({ Faculty: F, Subjects: SUB, Rooms: R }), { [S]: sheet }), OPT); assert(r.ok, errorsOf(r).join("; "));
    eq(r.chairs.map(c => [c.lastName, c.firstName, c.middleName || ""].join("/")).join(), "Dela Cruz/Ana/Lopez,Ramos/Jose/", "parts kept for the accounts");
    const chairs = [{ employeeNo: "2026-D1", name: "Ana Lopez Dela Cruz", lastName: "Dela Cruz", firstName: "Ana", middleName: "Lopez", department: d.name, position: "Dean" }];
    const cur = I.currentDataRows({ faculty: [], sections: [], rooms: [], chairs });
    eq(JSON.stringify(cur[S]), JSON.stringify([head, ["2026-D1", "Dela Cruz", "Ana", "Lopez", d.name, "Dean"]]), "no Name column when every account has parts");
    eq(JSON.stringify(I.parseChairs(cur, { departments: DEPTS() }).make.map(m => m.name)), JSON.stringify(["Ana Lopez Dela Cruz"]), "uploaded again, the same name");
    const old = I.parseChairs({ [S]: [["Employee No. *", "Name *", "Department *"], ["2026-D9", "Maria Santos", d.name]] }, { departments: DEPTS() }); assert(old.ok, JSON.stringify(old.errors));
    eq(JSON.stringify(old.make[0]), JSON.stringify({ name: "Maria Santos", employeeNo: "2026-D9", username: "2026-d9", department: d.id, role: "chair" }), "an older file: one whole name, no parts");
  });

  // ---------------- run everything ----------------
  show("\nImporter tests");
  const t0 = Date.now();
  let passed = 0, failed = 0;
  tests.forEach(t => {
    const s = Date.now();
    try { t.fn(); passed++; show("  ok   " + t.name + "  (" + (Date.now() - s) + " ms)"); }
    catch (e) { failed++; show("  FAIL " + t.name + "\n         " + e.message); }
  });
  show("\n" + passed + " passed, " + failed + " failed  (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  window.__importerTestResult = { passed, failed };
  if (inNode) process.exit(failed ? 1 : 0);
})();
