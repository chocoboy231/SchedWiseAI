/* SchedWiseAI build. DO NOT EDIT: this file is app.jsx compiled by tools/build.html.
   Built 2026-12-17T05:45:01.106Z with Babel 7.23.5. source-hash: dd11d4177b107 */
function _extends() { _extends = Object.assign ? Object.assign.bind() : function (target) { for (var i = 1; i < arguments.length; i++) { var source = arguments[i]; for (var key in source) { if (Object.prototype.hasOwnProperty.call(source, key)) { target[key] = source[key]; } } } return target; }; return _extends.apply(this, arguments); }
/* =====================================================================
   SchedWiseAI — USER INTERFACE  (app.jsx)
   ---------------------------------------------------------------------
   Written in React (JSX). tools/build.html compiles it into app.js, which
   loader.js starts (or, if app.jsx changed since, compiles app.jsx in the
   browser with Babel). The SchedWiseAI server (server/, started with
   start-server.cmd) serves the files.

   HOW THE PIECES FIT TOGETHER
     engine.js   → the AI scheduling logic (Genetic Algorithm). It exposes
                   `window.SchedEngine`, which this file calls "E".
     accounts.js → the account rules (roles and permissions, passwords,
                   two-step codes). It exposes `window.SchedAccounts`,
                   which this file calls "SA". The server uses the same file.
     app.jsx     → everything you see and click: pages, forms, tables.
     server/     → the server: accounts, sessions, the security log and the
                   school's data, in a SQLite database (see `api` below).
     styles.css  → a few global styles (colors, print layout).
     index.html  → loads the libraries and the files above.

   HOW REACT WORKS HERE (quick primer)
     • A "component" is a function that returns what should be on screen,
       e.g. function StatCard({ label, value }) { return <div>...</div>; }
     • useState(x) creates a value the component remembers. Changing it
       with its setter (e.g. setFaculty(...)) makes React redraw the screen.
     • useEffect(fn, [a, b]) runs fn after the screen updates, whenever a
       or b changes — used here for saving data and syncing history.
     • Props are the inputs passed into a component: <Panel title="X" />.

   WHERE THE DATA LIVES
     In the server's database on this computer. App() asks the server who
     is signed in; SchoolApp() holds the school's data in state while it is
     on screen and saves every change to the server (PUT /api/data), with
     the version it was based on, so two people cannot overwrite each
     other's work. Accounts, sessions and the security log are the
     server's too. The browser keeps only small view choices.

   MAP OF THIS FILE (top to bottom)
     1. Icons ........................ small SVG icon components
     2. Roles & navigation ........... who can see which page
     3. CSV / export helpers ......... downloadCSV, parseCSV
    3b. Display & data helpers ....... roomLabel, yearLabel, describeSlots,
                                       normalizeData (upgrades old saved data)
     4. Saving & loading ............. dataFromServer, freshData, backups
     5. Form building blocks ......... Modal, Field, CheckboxGroup
     6. Forms (modals) ............... Faculty, Subject, Room, Assignment,
                                       Profile, SlotPicker, CSV Import
     7. Sign-in, accounts & notifications .. SetupScreen, SignInScreen,
                                       ChangePasswordScreen, AccountsPage,
                                       YourAccountCard, NotificationPanel
     8. Charts & cards ............... StatCard, ConvergenceChart, ConvergenceCard, BarChart
     9. App(), SchoolApp() ........... who is signed in; the main component: all state + page switching
    10. Overview pages ............... one per role (Admin, Chair, Faculty)
    11. Other pages .................. Faculty, Subjects, Rooms, Departments,
                                       Workload, Schedules, History,
                                       Conflicts, Reports, Settings
   ===================================================================== */

// Pull React's "hooks" out of the global React object (loaded from a CDN in index.html).
const {
  useState,
  useEffect,
  useRef,
  useMemo
} = React;

// stripTitle(name): drops leading titles so "Dr. Maria Cruz" -> "Maria Cruz".
// firstName(name): the first real name ("Maria"); initials(name): up to two letters.
// Without this, a sign-in name like "Dr. Maria" greeted the user as just "Dr.".
const NAME_TITLES = /^(dr|dra|engr|prof|mr|mrs|ms|mx|atty|sir|madam|ma'am)\.?$/i;
function stripTitle(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  const i = parts.findIndex(p => !NAME_TITLES.test(p));
  return (i === -1 ? parts : parts.slice(i)).join(" "); // a name that is ALL titles is left as typed
}
function firstName(name) {
  return stripTitle(name).split(" ")[0];
}
function initials(name) {
  return stripTitle(name).split(" ").map(p => p[0]).slice(0, 2).join("");
}
// Shortcut to the scheduling engine defined in engine.js (E.runGA, E.DAYS, etc.).
const E = window.SchedEngine;
// Shortcut to the sign-in accounts defined in accounts.js (SA.makeAccount, SA.verifyPassword, etc.).
const SA = window.SchedAccounts;
// Shortcut to the backup encryption defined in cipher.js (SC.protectText, SC.openProtected).
const SC = window.SchedCipher;
// Shortcut to the departments' rules defined in departments.js (DEP.engineView, DEP.repair, etc.).
const DEP = window.SchedDepartments;

// api: the SchedWiseAI server on this computer (server/ in the project folder, started with
// start-server.cmd). It keeps the accounts, the sessions, the security log and the school's data.
// Every call sends this browser's session cookie and the header X-SchedWiseAI: the server refuses a
// change without that header, and another website cannot add it.
//   api.get(path), api.send(method, path, body) -> the server's JSON answer
// A refusal throws { status, message, body }: `message` is the server's own words for the screen,
// `body` its flags (signedOut, locked, changed ...). A server that cannot be reached, or an answer
// that is not the SchedWiseAI server's, throws status 0.
// HOSTED: opened from the school's online server (Railway, always https), not from this computer (http://localhost).
const HOSTED = location.protocol === "https:";
const SERVER_DOWN = HOSTED ? "The SchedWiseAI server is not answering. Wait a minute, then try again." : "The SchedWiseAI server is not answering. Check that its window (start-server.cmd) is still open.";
const api = {
  async call(method, path, body) {
    let r;
    try {
      r = await fetch(path, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: body === undefined ? {
          "X-SchedWiseAI": "1"
        } : {
          "X-SchedWiseAI": "1",
          "Content-Type": "application/json"
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      throw {
        status: 0,
        message: SERVER_DOWN,
        body: {}
      };
    }
    let json = null;
    try {
      json = await r.json();
    } catch (e) {/* not JSON: not the SchedWiseAI server */}
    if (!json || typeof json !== "object") throw {
      status: 0,
      message: SERVER_DOWN,
      body: {}
    };
    if (!r.ok) throw {
      status: r.status,
      message: json.error || "The server refused this.",
      body: json
    };
    return json;
  },
  get(path) {
    return api.call("GET", path);
  },
  send(method, path, body) {
    return api.call(method, path, body === undefined ? {} : body);
  }
};

/* ---------------------------------------------------------------------
   1. ICONS
   Each icon is a tiny SVG drawing. `Icon` is the shared wrapper (size,
   stroke style); each IconXxx just supplies its own shape via `d`.
   Hand-drawn so the app doesn't depend on an external icon library.
   --------------------------------------------------------------------- */
function Icon({
  d,
  size = 18,
  className = ""
}) {
  return /*#__PURE__*/React.createElement("svg", {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    className: className
  }, d);
}
const IconHome = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M3 11l9-8 9 8M5 10v10a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V10"
  })
}));
const IconUsers = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "9",
    cy: "8",
    r: "3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M2 20c0-3.3 3-6 7-6s7 2.7 7 6"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "17",
    cy: "8",
    r: "2.5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M22 20c0-2.5-2-4.7-5-5.5"
  }))
}));
const IconGauge = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M12 14 15 10"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "14",
    r: "1.2",
    fill: "currentColor"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M4 14a8 8 0 0 1 16 0"
  }))
}));
const IconBook = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4z M18 20H7a3 3 0 0 1-3-3"
  })
}));
const IconFilter = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M22 3H2l8 9.46V19l4 2v-8.54z"
  })
}));
const IconCalendar = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "3",
    y: "5",
    width: "18",
    height: "16",
    rx: "2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 3v4M8 3v4M3 10h18"
  }))
}));
const IconDoor = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "5",
    y: "3",
    width: "14",
    height: "18",
    rx: "1"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "15",
    cy: "12",
    r: "1",
    fill: "currentColor"
  }))
}));
const IconBuilding = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "4",
    y: "3",
    width: "16",
    height: "18"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1"
  }))
}));
const IconChart = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M4 20V10M10 20V4M16 20v-7M22 20H2"
  }))
}));
const IconBell = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M6 8a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6zM10 20a2 2 0 0 0 4 0"
  })
}));
const IconSettings = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "3"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9c.2.7.7 1.2 1.5 1.4h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
  }))
}));
const IconSearch = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "11",
    cy: "11",
    r: "7"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M21 21l-4.3-4.3"
  }))
}));
const IconCheckCircle = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8.5 12.5l2.3 2.3L16 10"
  }))
}));
const IconPlus = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M12 5v14M5 12h14"
  })
}));
const IconEdit = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
  })
}));
const IconTrash = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6h12z"
  })
}));
const IconX = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M18 6L6 18M6 6l12 12"
  })
}));
const IconRefresh = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M21 12a9 9 0 1 1-3-6.7M21 4v5h-5"
  })
}));
const IconAlert = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M12 3l10 18H2L12 3z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 10v4M12 17h.01"
  }))
}));
const IconZap = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M13 2 3 14h7l-1 8 11-14h-7l1-6z"
  })
}));
const IconMenu = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M3 6h18M3 12h18M3 18h18"
  })
}));
const IconEye = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "3"
  }))
}));
const IconChevronDown = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M6 9l6 6 6-6"
  })
}));
const IconAlertCircle = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 8v5M12 16h.01"
  }))
}));
const IconDownload = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M12 3v12"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 10l5 5 5-5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M4 21h16"
  }))
}));
const IconUpload = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M12 21V9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M7 14l5-5 5 5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M4 3h16"
  }))
}));
const IconPrinter = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "6",
    y: "9",
    width: "12",
    height: "7",
    rx: "1"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 9V4h12v5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 17v3h12v-3"
  }))
}));
const IconCalendarPlus = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "3",
    y: "5",
    width: "18",
    height: "16",
    rx: "2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 3v4M8 3v4M12 11v6M9 14h6"
  }))
}));
const IconCheck = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M5 12.5l4.5 4.5L19 7.5"
  })
}));
const IconInfo = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 11v5M12 8h.01"
  }))
}));
const IconLock = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("rect", {
    x: "5",
    y: "11",
    width: "14",
    height: "9",
    rx: "2"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M8 11V8a4 4 0 0 1 8 0v3"
  }))
}));
const IconLogOut = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M9 21H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M16 17l5-5-5-5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M21 12H9"
  }))
}));
const IconKey = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("circle", {
    cx: "8",
    cy: "15",
    r: "4"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M11 12l9-9M16 7l3 3M14 9l2 2"
  }))
}));
const IconHistory = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("g", null, /*#__PURE__*/React.createElement("path", {
    d: "M3 12a9 9 0 1 0 3-6.7"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 4v5h5"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M12 7v5l3 3"
  }))
}));
const IconThumbsUp = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M7 22V11M2 13v7a2 2 0 0 0 2 2h12.7a2 2 0 0 0 2-1.6l1.3-6A2 2 0 0 0 18 11h-5l1-5a2 2 0 0 0-2-2.4L7 11"
  })
}));
const IconThumbsDown = p => /*#__PURE__*/React.createElement(Icon, _extends({}, p, {
  d: /*#__PURE__*/React.createElement("path", {
    d: "M17 2v11M22 11V4a2 2 0 0 0-2-2H7.3a2 2 0 0 0-2 1.6l-1.3 6A2 2 0 0 0 6 12h5l-1 5a2 2 0 0 0 2 2.4L17 13"
  })
}));

/* ---------------------------------------------------------------------
   2. ROLES & NAVIGATION
   ROLES: the user types from the study's respondent groups (a Dean and a Program Chair are one group, with the same access).
   NAV_ITEMS: every sidebar page, and the list of roles allowed to see it.
   This is the Role-Based Access Control (RBAC): if a role isn't listed
   for a page, that page never appears in that role's sidebar.
   --------------------------------------------------------------------- */
// The labels are accounts.js's (SA.ROLE_LABELS): Super Admin, Dean, Program Chair, Faculty Member.
const ROLES = SA.ROLE_KEYS.map(key => ({
  key,
  label: SA.ROLE_LABELS[key]
}));

// The sidebar's pages. WHO sees each one is not decided here: the permission table in
// accounts.js (SA.canSeePage) says which pages each role gets.
const NAV_ITEMS = [{
  key: "dashboard",
  label: "Overview",
  icon: IconHome
}, {
  key: "faculty",
  label: "Faculty",
  icon: IconUsers
}, {
  key: "subjects",
  label: "Subjects",
  icon: IconBook
}, {
  key: "schedules",
  label: "Class Schedules",
  icon: IconCalendar
}, {
  key: "rooms",
  label: "Rooms",
  icon: IconDoor
}, {
  key: "departments",
  label: "Departments",
  icon: IconBuilding
}, {
  key: "conflicts",
  label: "Conflict Detection",
  icon: IconAlert
}, {
  key: "reports",
  label: "Reports",
  icon: IconChart
}, {
  key: "accounts",
  label: "Accounts",
  icon: IconKey
}];

/* ---------------------------------------------------------------------
   3. CSV / EXPORT HELPERS
   --------------------------------------------------------------------- */

// downloadCSV(filename, headers, rows)
// Turns a table (a header row + data rows) into a .csv file and makes the
// browser download it. CSV files open directly in Excel or Google Sheets.
// Values containing commas, quotes, or line breaks are wrapped in quotes
// (the standard CSV escaping rule). After downloading, it announces a
// "schedwise:export" event so the export is written in the activity log.
// Text that starts with = + - @ (or a tab / carriage return) would be run as a FORMULA by
// Excel or Google Sheets (for example a teacher named =HYPERLINK(...)). Such text gets a
// leading apostrophe, which spreadsheets hide and which makes them show it as plain text.
// Real numbers are left alone, so -5 stays a number.
function downloadCSV(filename, headers, rows) {
  const escape = v => {
    let s = String(v == null ? "" : v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [headers.map(escape).join(",")].concat(rows.map(r => r.map(escape).join(",")));
  const csv = lines.join("\r\n");
  // Create an in-memory file, point a hidden link at it, and "click" the link to download.
  const blob = new Blob([csv], {
    type: "text/csv;charset=utf-8;"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : filename + ".csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  window.dispatchEvent(new CustomEvent("schedwise:export", {
    detail: {
      filename: a.download,
      rows: rows.length
    }
  }));
}

// parseCSV(text)
// The reverse of downloadCSV: reads pasted CSV text into { headers, rows }.
// It walks each line character by character so that commas INSIDE quotes
// (e.g. "Santos, Maria") are not mistaken for column separators.
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0) return {
    headers: [],
    rows: []
  };
  const parseLine = line => {
    const out = [];
    let cur = "",
      inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQuotes) {
        if (c === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (c === '"') {
          inQuotes = false;
        } else cur += c;
      } else {
        if (c === '"') inQuotes = true;else if (c === ",") {
          out.push(cur);
          cur = "";
        } else cur += c;
      }
    }
    out.push(cur);
    return out;
  };
  const headers = parseLine(lines[0]).map(h => h.trim());
  const rows = lines.slice(1).filter(l => l.trim().length > 0).map(parseLine);
  return {
    headers,
    rows
  };
}

/* ---------------------------------------------------------------------
   3b. DISPLAY & DATA HELPERS
   --------------------------------------------------------------------- */

// Text shown for a scheduled class's room. Online classes (roomId -2) have
// no physical room, so they show "Online".
function roomLabel(roomId, roomById) {
  if (roomId === E.ONLINE_ROOM_ID) return "Online";
  const room = roomById[roomId];
  return room ? room.name : "—";
}

// "Online" or "Laboratory", for tables and CSV exports.
function classTypeLabel(section) {
  return E.isOnline(section) ? "Online" : "Laboratory";
}

// Academic year level as words: 1 -> "1st Year".
const YEAR_LABELS = {
  1: "1st Year",
  2: "2nd Year",
  3: "3rd Year",
  4: "4th Year"
};
function yearLabel(n) {
  return YEAR_LABELS[n] || "—";
}

// Teaching time (see E.TEACHING_TIMES): Morning, Afternoon and Evening with their hours.
//   teachingTimeHint()              -> "Morning 7:00-11:30 AM · Afternoon 11:30 AM-4:00 PM · Evening 4:00-8:30 PM."
//   teachingTimesOrAny(["Evening"]) -> ["Evening"]; none or all three -> [] (any time)
//   describeTeachingTime(["Evening"]) -> "Evening (4:00-8:30 PM)"; [] -> "Any time"
function teachingTimeHours(t) {
  const monday = E.buildTimeSlots().filter(s => s.day === E.DAYS[0]);
  const first = monday.find(s => s.period === t.periods[0]),
    last = monday.find(s => s.period === t.periods[t.periods.length - 1]);
  return E.timeRangeLabel(first.start, last.end);
}
function teachingTimeHint() {
  return E.TEACHING_TIMES.map(t => t.name + " " + teachingTimeHours(t)).join(" · ") + ".";
}
function teachingTimesOrAny(times) {
  const list = E.TEACHING_TIMES.map(t => t.name).filter(n => (times || []).includes(n));
  return list.length === E.TEACHING_TIMES.length ? [] : list;
}
function describeTeachingTime(times) {
  const list = teachingTimesOrAny(times);
  return list.length ? list.map(n => n + " (" + teachingTimeHours(E.TEACHING_TIMES.find(t => t.name === n)) + ")").join(", ") : "Any time";
}

// whyNotText(reasons, sections, teacher): the reasons from E.whyNotAt in plain words,
// e.g. "Maria Garcia already teaches IT101 · BSIT-2B then". `teacher` is a name.
function whyNotText(reasons, sections, teacher) {
  return reasons.map(b => {
    const other = b.index != null ? sections[b.index] : null;
    if (b.kind === "unavailable") return teacher + " is unavailable then";
    if (b.kind === "elsewhere") return teacher + " teaches for another department then";
    if (b.kind === "teachingTime") return teacher + " teaches only in the " + b.times.join(" and ");
    if (b.kind === "fixed") return "the subject has a fixed time";
    if (b.kind === "tooLong") return "it would end after 8:30 PM";
    if (b.kind === "teacher") return teacher + " already teaches " + other.subjectCode + " · " + other.sectionName + " then";
    if (b.kind === "section") return other.sectionName + " already has " + other.subjectCode + " then";
    return "no suitable lab is free then";
  }).join(", and ");
}

// whyNotAt(copy, timeSlots, genes, i, facultyId, start): E.whyNotAt for the data this browser has, copy = { faculty, rooms,
// sections, busy }. A Dean's or Program Chair's copy has other departments' classes only as busy times.
function whyNotAt(copy, timeSlots, genes, i, facultyId, start) {
  const v = DEP.engineView(copy);
  return E.whyNotAt(v.faculty, v.rooms, v.sections, timeSlots, genes, i, facultyId, start);
}

// whyUnplaced(i, data): why an update that moves no other class (the schedule is locked, or it is a Dean's or Program Chair's)
// found no place for class i, and what would help. data = { faculty, rooms, sections, timeSlots, genes, busy }; what a
// chair (busy) cannot change, the Super Admin can.
function whyUnplaced(i, {
  faculty,
  rooms,
  sections,
  timeSlots,
  genes,
  busy
}) {
  const s = sections[i],
    teachers = E.qualifiedFaculty(faculty, s),
    chair = !!busy;
  if (!teachers.length) return "no teacher has the subject area " + s.requiredSpecialization + ". Add one in Faculty, or " + (chair ? "ask a Super Admin." : "change the subject's area.");
  if (!E.validRooms(rooms, s).length) return "no laboratory seats " + s.enrolledStudents + " students. " + (chair ? "Ask a Super Admin." : "Add a larger one in Rooms.");
  if (s.fixedSlotId != null) {
    const taken = whyNotAt({
      faculty,
      rooms,
      sections,
      busy
    }, timeSlots, genes, i, teachers[0], E.startOfPeriod(s.fixedSlotId)).filter(r => r.kind === "section" || r.kind === "room");
    return "its fixed time (" + E.describeSlots([s.fixedSlotId], Object.fromEntries(timeSlots.map(t => [t.id, t]))) + ") does not work: " + (taken.length ? whyNotText(taken, sections, "") : "no qualified teacher is free then") + ". Change its fixed time in Subjects, or " + (chair ? "ask a Super Admin." : "unlock the schedule.");
  }
  const lab = !E.isOnline(s);
  return "at no time are a qualified teacher, the section" + (lab ? " and a laboratory" : "") + " all free. Another teacher for " + s.requiredSpecialization + (lab && !chair ? " or another laboratory" : "") + " would help, or " + (chair ? "a Super Admin, who can move other classes." : "unlocking the schedule, so that other classes can move.");
}
// changeTexts(change, section, tables) -> ["Mon 7:00-9:00 AM · Ana Cruz", "Wed 10:00 AM-12:00 PM · Ana Cruz"]: where a
// class was and where it goes (two times with " + "); with the room when that changes. tables = { facultyById, roomById }
function changeTexts(c, sec, {
  facultyById,
  roomById
}) {
  const held = g => E.meetingsOf(sec, g).length > 0;
  const withRoom = !held(c.from) || c.from.roomId !== c.to.roomId;
  const room = id => id === E.ONLINE_ROOM_ID || roomById[id] ? roomLabel(id, roomById) : "a removed room";
  return [c.from, c.to].map(g => !held(g) ? "not scheduled" : [E.timeText(sec, g), facultyById[g.facultyId] ? facultyById[g.facultyId].name : "a removed teacher", withRoom && room(g.roomId)].filter(Boolean).join(" · "));
}
const nameOfClass = sec => sec.subjectCode + " · " + sec.sectionName;
// namesText(["A", "B", ...]): the first eight names, and how many more there are.
const namesText = names => names.slice(0, 8).join(", ") + (names.length > 8 ? " and " + (names.length - 8) + " more" : "");
// codeValues(section): a class's platform codes as text, in the platforms' order ("" for none), for the files.
const codeValues = sec => E.PLATFORMS.map(p => sec[p.key] || "");

// describeSlots([30,31,...], slotById) -> "Fri P4–P6 · Sat (all day)"
// Turns a list of time-slot ids into short readable text, grouped by day.
// Runs of back-to-back periods are shown as a range (P4–P6). It lives in engine.js (shared with the server).
function describeSlots(slotIds, slotById) {
  return E.describeSlots(slotIds, slotById);
}

// upgradeSlots(data)
// Times (teachers' unavailable times, fixed times, the classes of the schedule and
// its saved versions) are stored as slot numbers. Data saved
// before the evening periods were added had six periods a day and no `periodsPerDay`;
// every time is converted so it keeps its day and period, and a whole old day
// becomes the whole new day (see E.upgradeSlotId / E.upgradeSlotList). Data that
// already has the current number of periods is returned unchanged.
function upgradeSlots(d) {
  const from = d && d.periodsPerDay != null ? d.periodsPerDay : 6;
  if (!d || from === E.PERIODS) return d;
  const one = id => E.upgradeSlotId(id, from);
  const list = ids => E.upgradeSlotList(ids, from);
  const gene = g => g && typeof g === "object" ? {
    ...g,
    slotId: one(g.slotId)
  } : g;
  const schedule = s => {
    if (!s || typeof s !== "object") return s;
    const u = s.updateSummary,
      n = s.needsRegeneration;
    return {
      ...s,
      genes: Array.isArray(s.genes) ? s.genes.map(gene) : s.genes,
      updateSummary: u && Array.isArray(u.changes) ? {
        ...u,
        changes: u.changes.map(c => ({
          ...c,
          from: gene(c.from),
          to: gene(c.to)
        }))
      } : u,
      needsRegeneration: n && Array.isArray(n.triggers) ? {
        ...n,
        triggers: n.triggers.map(t => ({
          ...t,
          slotIds: list(t.slotIds),
          preferredSlotIds: list(t.preferredSlotIds)
        }))
      } : n
    };
  };
  return {
    ...d,
    periodsPerDay: E.PERIODS,
    faculty: Array.isArray(d.faculty) ? d.faculty.map(f => ({
      ...f,
      unavailableSlotIds: list(f.unavailableSlotIds),
      preferredSlotIds: list(f.preferredSlotIds),
      preferredTimeSlotIds: list(f.preferredTimeSlotIds)
    })) : d.faculty,
    sections: Array.isArray(d.sections) ? d.sections.map(s => s.fixedSlotId == null ? s : {
      ...s,
      fixedSlotId: one(s.fixedSlotId)
    }) : d.sections,
    result: schedule(d.result),
    scheduleHistory: Array.isArray(d.scheduleHistory) ? d.scheduleHistory.map(schedule) : d.scheduleHistory
  };
}

// normalizeData(data)
// Upgrades data saved by OLDER versions of the prototype so it works with
// this version, without losing anything:
//   • always use the current time-slot list (now includes Saturday; the
//     Mon–Fri ids are unchanged, so old schedules still line up)
//   • "lecture" classes become "online" classes (no room needed)
//   • old "lecture" rooms become laboratory rooms (the only rooms still used)
//   • schedule genes for online classes get roomId -2, and conflicts are
//     re-counted so the numbers on screen are accurate
//   • leave and availability requests (removed 2026-12-14) are left out
//   • teachers lose their academic rank (none since the panel revisions, 2026-12-12)
//   • a teacher's maximum hours come from their employment status (E.maxHoursOf: Full-time 24, Part-time 12), whatever
//     was saved; a shared teacher's in a chair's copy is the server's, less their hours elsewhere (departments.js)
//   • subjects get a School Year, Major/Minor category, "no fixed time", and a
//     Program taken from the section name (BSIT-2A -> BSIT)
// keepCounts: keep the schedules' conflict counts as they are. A Faculty Member's copy of the data
// holds only their own teacher record, so counting again would call every other class unstaffed.
function normalizeData(d, options) {
  const keepCounts = !!(options && options.keepCounts);
  const sections = (d.sections || []).map(s => ({
    ...s,
    roomTypeRequired: s.roomTypeRequired === "lecture" ? "online" : s.roomTypeRequired,
    schoolYear: s.schoolYear || E.currentSchoolYear(),
    // Older data had no Major/Minor field: GE subjects are treated as Minor, the rest as Major.
    category: s.category || ((s.subjectCode || "").startsWith("GE") ? "Minor" : "Major"),
    fixedSlotId: s.fixedSlotId == null ? null : s.fixedSlotId,
    // Program (curriculum) the section belongs to, e.g. "BSIT-2A" -> "BSIT".
    program: s.program || (s.sectionName || "").split("-")[0] || "BSIT"
  }));
  const rooms = (d.rooms || []).map(r => r.type === "lecture" ? {
    ...r,
    type: "laboratory"
  } : r);
  // ({ academicRank, ...f }): no academic rank since the panel revisions (2026-12-12), so older data loses it.
  const faculty = (d.faculty || []).map(({
    academicRank,
    ...f
  }) => ({
    ...f,
    unavailableSlotIds: f.unavailableSlotIds || [],
    preferredSlotIds: f.preferredSlotIds || [],
    preferredTimeSlotIds: f.preferredTimeSlotIds || [],
    teachingTimes: teachingTimesOrAny(f.teachingTimes),
    // older data has no teaching time: any time
    employmentStatus: SchedData.employmentStatusOf(f.employmentStatus),
    // Contractual is Part-time now (datacheck.js)
    maxUnits: f.shared ? f.maxUnits : E.maxHoursOf(SchedData.employmentStatusOf(f.employmentStatus))
  }));
  // The workbook roster (data.facultyRoster, 2026-12-15): the Faculty sheet of the last upload, for choosing a teacher in
  // Add Faculty. Older data and samples have none: an empty list. It is not a teacher, so nothing here is worked out.
  const facultyRoster = (d.facultyRoster || []).map(({
    academicRank,
    ...r
  }) => ({
    ...r,
    specializations: r.specializations || [],
    preferredDays: r.preferredDays || [],
    unavailableSlotIds: r.unavailableSlotIds || [],
    preferredTimeSlotIds: r.preferredTimeSlotIds || [],
    teachingTimes: r.teachingTimes || [],
    employmentStatus: SchedData.employmentStatusOf(r.employmentStatus)
  }));
  const timeSlots = E.buildTimeSlots();
  function fixSchedule(res, isCurrent) {
    if (!res || !res.genes || res.genes.length !== sections.length) return res;
    // The current schedule, when it is locked (or a department has approved: options.held), changes only through a change
    // that says so: there, only the classes of an old file's "lecture" subjects lose their room (not those of a subject
    // changed to online since).
    const keep = isCurrent && (E.isLocked(res) || !!(options && options.held));
    const toOnline = i => E.isOnline(sections[i]) && (!keep || d.sections[i].roomTypeRequired === "lecture");
    const genes = res.genes.map((g, i) => toOnline(i) && g.facultyId !== -1 ? {
      ...g,
      roomId: E.ONLINE_ROOM_ID
    } : g);
    if (keepCounts) return {
      ...res,
      genes
    };
    const violations = E.countViolations(faculty, rooms, sections, timeSlots, genes);
    return {
      ...res,
      genes,
      violations,
      feasible: violations.total === 0
    };
  }
  return {
    ...d,
    sections,
    rooms,
    faculty,
    facultyRoster,
    timeSlots,
    result: fixSchedule(d.result, true),
    scheduleHistory: (d.scheduleHistory || []).map(h => fixSchedule(h, false))
  };
}

/* ---------------------------------------------------------------------
   3c. TEST CONFLICT GENERATOR (Settings → Testing tools)
   makeTestConflict(kind, data) deliberately breaks ONE rule in the current
   schedule so testers can see Conflict Detection, the red conflict label and
   "Update affected classes" at work. It never changes the input; it returns
   new arrays plus a plain-language message, or { error } if the current data
   has no suitable class for that kind of conflict.
     data = { faculty, rooms, sections, timeSlots, genes }
   Kinds:
     teacher      two classes taught by one teacher at the same time
     room         two laboratory classes in one lab at the same time
     section      two classes of one section (the same students) at the same time
     unqualified  a class given a teacher without the needed specialization
     unavailable  a class moved into a time its teacher marked unavailable
     capacity     a laboratory class put in a lab that is too small
     roomType     an online class given a physical lab
     fixed        a subject pinned to a day/period it is not scheduled at
   --------------------------------------------------------------------- */
const TEST_CONFLICT_KINDS = [["teacher", "Teacher double-booking"], ["room", "Room double-booking"], ["section", "Section double-booking"], ["unqualified", "Unqualified teacher"], ["unavailable", "Teacher unavailable"], ["capacity", "Room too small"], ["roomType", "Online class given a room"], ["fixed", "Fixed time not respected"]];
function makeTestConflict(kind, data) {
  const {
    faculty,
    rooms,
    sections,
    timeSlots
  } = data;
  const genes = data.genes.map(g => ({
    ...g
  }));
  const fById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const rById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const slotLabel = (t, halves) => E.timeOf(t, halves).label;
  const name = i => sections[i].subjectCode + " · " + sections[i].sectionName;
  // A test conflict moves a class's main meeting: its lab, or the only one (slotId); a lecture beside a lab stays.
  const needsOf = i => E.needsOf(sections[i]);
  const mainHalves = i => needsOf(i)[needsOf(i).length - 1].halves;
  const meetings = k => sections[k] ? E.meetingsOf(sections[k], genes[k]) : [];
  const scheduled = i => meetings(i).length > 0;
  // Classes already part of a conflict are left alone, so a new test conflict never undoes an earlier one.
  const involved = new Set(E.listConflicts(faculty, rooms, sections, timeSlots, genes).flatMap(e => e.indices));
  const secKey = i => E.sectionKey(sections[i]); // the students a class is for (null: no section name)
  const idx = genes.map((_, i) => i).filter(i => scheduled(i) && !involved.has(i));
  const notFixed = i => sections[i].fixedSlotId == null;
  // Who/what is busy during [t, t + halves): a meeting of a class other than `skip` (the one being moved) that pick takes.
  const busy = (t, halves, skip, pick) => genes.some((g, k) => !skip.includes(k) && meetings(k).some(m => pick(m, k, g) && E.overlaps(t, halves, m.start, m.halves)));
  const facBusy = (fid, t, halves, ...skip) => busy(t, halves, skip, (m, k, g) => g.facultyId === fid);
  const roomBusy = (rid, t, halves, ...skip) => rid !== E.ONLINE_ROOM_ID && busy(t, halves, skip, m => m.roomId === rid);
  // Would class j's main meeting at t clash with its section's other classes, or with its own lecture? (Moves for the other
  // kinds avoid that, so each button adds exactly one kind of conflict.)
  const ownClash = (j, t) => needsOf(j).length > 1 && genes[j].lectureSlotId >= 0 && E.overlaps(t, mainHalves(j), genes[j].lectureSlotId, needsOf(j)[0].halves);
  const secBusy = (j, t, ...skip) => ownClash(j, t) || secKey(j) !== null && busy(t, mainHalves(j), [j, ...skip], (m, k) => secKey(k) === secKey(j));
  const qualified = (f, i) => f.specializations.includes(sections[i].requiredSpecialization);
  const free = (f, t, halves) => !E.blockedAt({
    unavailableSlotIds: f.unavailableSlotIds
  }, t, halves);
  const load = id => genes.reduce((a, g, k) => g.facultyId === id && sections[k] ? a + E.hoursOf(sections[k]) : a, 0); // a teacher's hours a week
  const out = (msg, extra) => ({
    genes,
    sections: extra && extra.sections || sections,
    faculty: extra && extra.faculty || faculty,
    message: msg
  });
  if (kind === "teacher") {
    // Give class j the same teacher AND time as class i (j is online, so no room clash is added).
    for (const i of idx) for (const j of idx) {
      if (i === j || !notFixed(j) || !E.isOnline(sections[j])) continue;
      const fi = fById[genes[i].facultyId],
        t = genes[i].slotId,
        h = mainHalves(j);
      if (!fi || !qualified(fi, j) || genes[j].slotId === t || !E.fits(t, h) || E.blockedAt(fi, t, h) || secBusy(j, t) || facBusy(fi.id, t, h, i, j)) continue;
      if (genes[j].facultyId !== fi.id && load(fi.id) + E.hoursOf(sections[j]) > fi.maxUnits) continue; // over their maximum: a second conflict
      genes[j] = {
        facultyId: fi.id,
        roomId: E.ONLINE_ROOM_ID,
        slotId: t
      };
      return out(name(j) + " moved to " + slotLabel(t, h) + " with " + fi.name + ", who already teaches " + name(i) + " then.");
    }
    return {
      error: "No online class could be paired with another class's teacher."
    };
  }
  if (kind === "room") {
    // Put lab class j in the same lab AND time as lab class i (keeping j's own, free, teacher).
    for (const i of idx) for (const j of idx) {
      if (i === j || !notFixed(j) || E.isOnline(sections[i]) || E.isOnline(sections[j])) continue;
      const fj = fById[genes[j].facultyId],
        ri = rById[genes[i].roomId],
        t = genes[i].slotId,
        h = mainHalves(j);
      if (!fj || !ri || ri.capacity < sections[j].enrolledStudents || !E.fits(t, h) || E.blockedAt(fj, t, h) || facBusy(fj.id, t, h, j) || secBusy(j, t) || roomBusy(ri.id, t, h, i, j)) continue;
      genes[j] = {
        ...genes[j],
        roomId: ri.id,
        slotId: t
      };
      return out(name(j) + " moved into " + ri.name + " at " + slotLabel(t, h) + ", where " + name(i) + " already meets.");
    }
    return {
      error: "Needs two laboratory classes; none could share a lab without other problems."
    };
  }
  if (kind === "section") {
    // Move class j to the time another class i of the SAME section meets, keeping j's own
    // teacher (free and available then) and a free suitable room, so only the section clashes.
    for (const i of idx) for (const j of idx) {
      if (i === j || !notFixed(j) || secKey(j) === null || secKey(j) !== secKey(i) || genes[j].slotId === genes[i].slotId) continue;
      const fj = fById[genes[j].facultyId],
        t = genes[i].slotId,
        h = mainHalves(j);
      if (!fj || !E.fits(t, h) || ownClash(j, t) || E.blockedAt(fj, t, h) || facBusy(fj.id, t, h, j)) continue;
      const rid = [genes[j].roomId].concat(E.validRooms(rooms, sections[j])).find(r => !roomBusy(r, t, h, j));
      if (rid === undefined) continue;
      genes[j] = {
        ...genes[j],
        roomId: rid,
        slotId: t
      };
      return out(name(j) + " moved to " + slotLabel(t, h) + ", when " + sections[j].sectionName + " already has " + sections[i].subjectCode + ".");
    }
    return {
      error: "No two classes of one section could be put at the same time without other problems."
    };
  }
  if (kind === "unqualified") {
    for (const j of idx) for (const f of faculty) {
      if (qualified(f, j) || meetings(j).some(m => !free(f, m.start, m.halves) || facBusy(f.id, m.start, m.halves, j))) continue;
      genes[j] = {
        ...genes[j],
        facultyId: f.id
      };
      return out(name(j) + " now taught by " + f.name + ", who does not have " + sections[j].requiredSpecialization + ".");
    }
    return {
      error: "Every teacher is qualified or busy."
    };
  }
  if (kind === "unavailable") {
    for (const j of idx) {
      if (!notFixed(j)) continue;
      const f = fById[genes[j].facultyId],
        h = mainHalves(j);
      if (!f) continue;
      const t = (f.unavailableSlotIds || []).map(E.startOfPeriod).find(t => t !== genes[j].slotId && E.fits(t, h) && !facBusy(f.id, t, h, j) && !roomBusy(genes[j].roomId, t, h, j) && !secBusy(j, t));
      if (t == null) continue;
      genes[j] = {
        ...genes[j],
        slotId: t
      };
      return out(name(j) + " moved to " + slotLabel(t, h) + ", a time " + f.name + " marked unavailable.");
    }
    return {
      error: "No teacher has an unavailable time that a class could be moved into."
    };
  }
  if (kind === "capacity") {
    const maxCap = Math.max(0, ...rooms.map(r => r.capacity));
    for (const j of idx) {
      if (E.isOnline(sections[j])) continue;
      const t = genes[j].slotId;
      const small = rooms.filter(r => r.capacity < sections[j].enrolledStudents && !roomBusy(r.id, t, mainHalves(j), j));
      if (small.length) {
        genes[j] = {
          ...genes[j],
          roomId: small[0].id
        };
        return out(name(j) + " (" + sections[j].enrolledStudents + " students) moved into " + small[0].name + ", which seats " + small[0].capacity + ".");
      }
    }
    // Every lab is big enough for every class: raise one class's enrollment above its lab's size
    // (still within the biggest lab, so "Update affected classes" can fix it).
    for (const j of idx) {
      if (E.isOnline(sections[j])) continue;
      const r = rById[genes[j].roomId];
      if (!r || r.capacity >= maxCap) continue;
      const newCount = Math.min(maxCap, r.capacity + 5);
      const secs = sections.map((s2, k) => k === j ? {
        ...s2,
        enrolledStudents: newCount
      } : s2);
      return out(name(j) + "'s enrollment raised to " + newCount + "; it stays in " + r.name + ", which seats " + r.capacity + ".", {
        sections: secs
      });
    }
    return {
      error: "Needs a laboratory class and labs of different sizes."
    };
  }
  if (kind === "roomType") {
    for (const j of idx) {
      if (!E.isOnline(sections[j])) continue;
      const r = rooms.find(r2 => !roomBusy(r2.id, genes[j].slotId, mainHalves(j), j));
      if (!r) continue;
      genes[j] = {
        ...genes[j],
        roomId: r.id
      };
      return out(name(j) + " is an online class but was given " + r.name + ".");
    }
    return {
      error: "No online class with a free lab at its time."
    };
  }
  if (kind === "fixed") {
    for (const j of idx) {
      if (!notFixed(j)) continue;
      const f = fById[genes[j].facultyId],
        first = meetings(j)[0]; // the fixed time is the first meeting's
      // Pin it to a period its teacher could actually make, so an update can fix it.
      const target = f && timeSlots.find(p => {
        const t = E.startOfPeriod(p.id),
          h = first.halves;
        return t !== first.start && E.fits(t, h) && !E.blockedAt(f, t, h) && !facBusy(f.id, t, h, j) && !busy(t, h, [j], (m, k) => secKey(j) !== null && secKey(k) === secKey(j));
      });
      if (!target) continue;
      const secs = sections.map((s2, k) => k === j ? {
        ...s2,
        fixedSlotId: target.id
      } : s2);
      return out(name(j) + " is now fixed to " + slotLabel(E.startOfPeriod(target.id), first.halves) + " but is still scheduled at " + slotLabel(first.start, first.halves) + ".", {
        sections: secs
      });
    }
    return {
      error: "No class could be pinned to another time."
    };
  }
  return {
    error: "Unknown conflict type: " + kind
  };
}

/* ---------------------------------------------------------------------
   4. SAVING & LOADING
   The school's data is kept by the SchedWiseAI server (GET and PUT
   /api/data; see SchoolLoader and SchoolApp). The Super Admin, who edits,
   uploads, resets or restores it, receives all of it and saves it back
   whole. A Dean or Program Chair receives and saves their department's
   copy, which the server merges (departments.js). A Faculty Member receives
   their own part.
   --------------------------------------------------------------------- */
const SAVE_ACTIONS = ["editSchedule", "uploadData", "resetData", "backup"];
// canSaveData(role): this role saves the data it receives (the server's rule too).
const canSaveData = role => SAVE_ACTIONS.some(action => SA.can(role, action));

// dataFromServer({ data, version, approvals }, role) -> { initial, version, approvals, averageUnits }: the data as the
// app uses it. Before anything is saved (data null), a role that saves starts from the first-visit
// sample, which SchoolApp then saves; a Faculty Member starts with nothing to show. (A Dean or Program Chair
// always gets a copy, perhaps an empty one; its conflict counts go by the busy times, so they are kept.)
function dataFromServer(answer, role) {
  const canSave = canSaveData(role);
  const raw = answer.data ? upgradeSlots(answer.data) // upgradeSlots: data saved with six periods a day
  : canSave ? freshData() : {
    faculty: [],
    rooms: [],
    sections: [],
    result: null
  };
  const held = (answer.approvals || []).some(a => a.status === "approved"); // their classes keep their rooms (normalizeData)
  return {
    initial: normalizeData(raw, {
      keepCounts: !canSave || SA.isScoped(role),
      held
    }),
    version: answer.version,
    approvals: answer.approvals || [],
    averageUnits: answer.data && typeof answer.data.averageUnits === "number" ? answer.data.averageUnits : null
  };
}

/* ---------------------------------------------------------------------
   4b. BACKUP & RESTORE (Settings → Backup and restore)
   All data lives in the server's database on this computer. A backup is a
   small .json file the user keeps (or moves to another computer). It holds the
   data (faculty, subjects, rooms, schedule, history, notifications)
   but NOT who is signed in. It holds personal information and leaves the
   computer, so it is always saved locked with a password the person chooses
   (cipher.js); backups made before that are plain and still restore.
   parseBackup() checks a chosen file thoroughly BEFORE anything is replaced,
   so a wrong or damaged file can never break the app.
   --------------------------------------------------------------------- */
const BACKUP_APP = "SchedWiseAI";
const BACKUP_VERSION = 1;
const BACKUP_MAX_BYTES = 10 * 1024 * 1024;
const BACKUP_KEYS = ["faculty", "facultyRoster", "rooms", "sections", "result", "notifications", "scheduleHistory", "activityLog", "chairDept", "datasetKind", "datasetInfo", "sampleChosen", "periodsPerDay"];

// makeBackup(state): the object that is written to the .json file. `periodsPerDay` says how
// the times in it are numbered (a backup without it was made with six periods a day), and
// `timeGrid: 30` that its timetables are in half hours (classes have their real lengths).
function makeBackup(state) {
  const data = {};
  BACKUP_KEYS.forEach(k => {
    data[k] = state[k] === undefined ? null : state[k];
  });
  data.periodsPerDay = E.PERIODS;
  data.timeGrid = 30;
  return {
    app: BACKUP_APP,
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data
  };
}

// downloadJSON(filename, object): same idea as downloadCSV, for a .json file.
function downloadJSON(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A password-protected file holds the backup encrypted, in base64 (about a third bigger).
const PROTECTED_BACKUP_MAX_BYTES = Math.ceil(BACKUP_MAX_BYTES * 1.4);

// openBackupText(text, password): the backup's own text, from a chosen file that may be
// password-protected. -> { text, protectedFile }, { needsPassword, message } (no password yet,
// or a wrong one), or { error }. A plain file is passed on unchanged: parseBackup checks it.
async function openBackupText(text, password) {
  if (typeof text !== "string" || !text || text.length > PROTECTED_BACKUP_MAX_BYTES) return {
    error: "That file is empty or too large to be a SchedWiseAI backup."
  };
  let outer = null;
  try {
    outer = JSON.parse(text);
  } catch (e) {
    return {
      text,
      protectedFile: false
    };
  }
  if (!SC.isProtected(outer)) return {
    text,
    protectedFile: false
  };
  if (password == null) return {
    needsPassword: true
  };
  const opened = await SC.openProtected(outer, password);
  if (opened.error === "wrong-password") return {
    needsPassword: true,
    message: "Wrong password, or the file has been changed. Nothing was changed."
  };
  if (opened.error === "newer") return {
    error: "That backup was made by a newer version of SchedWiseAI and cannot be read by this one."
  };
  if (opened.error) return {
    error: "That backup file is damaged and cannot be opened. Nothing was changed."
  };
  return {
    text: opened.text,
    protectedFile: true
  };
}

/* ---------------------------------------------------------------------
   4d. PRIVACY NOTICE (Data Privacy Act of 2012, Republic Act No. 10173)
   The notice (PrivacyNotice) says what SchedWiseAI keeps about people, why, where,
   who can see it, how long, and people's rights. It names the school's Data
   Protection Officer, whom a Super Admin enters in Settings. That and who accepted
   the notice at set-up are kept by the server apart from the school's data (like the
   accounts), so resets, uploads and restored backups keep them (GET/PUT /api/privacy).
   --------------------------------------------------------------------- */

/* ---------------------------------------------------------------------
   4c. EXCEL WORKBOOKS (the Excel importer card on Class Schedules)
   These only turn an .xlsx file into plain rows and back; importer.js
   (window.SchedImport) does all the checking. The spreadsheet library
   (vendor/xlsx.full.min.js, about 1 MB) is loaded the first time one of
   them is used, so normal page loads stay fast.
   --------------------------------------------------------------------- */
let sheetLibraryPromise = null;
function loadSheetLibrary() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!sheetLibraryPromise) {
    sheetLibraryPromise = new Promise((resolve, reject) => {
      const failed = () => {
        sheetLibraryPromise = null;
        reject(new Error("The spreadsheet reader could not be loaded."));
      };
      const s = document.createElement("script");
      s.src = "vendor/xlsx.full.min.js";
      s.onload = () => window.XLSX ? resolve(window.XLSX) : failed();
      s.onerror = failed;
      document.head.appendChild(s);
    });
  }
  return sheetLibraryPromise;
}

// readWorkbookFile(file) -> { sheets, shown, dates }. sheets: { "Faculty": rows, ... } with rows[0] = Excel
// row 1, even when a sheet's data does not start in cell A1, so every message can name the row Excel shows.
// shown: the same cells as the texts Excel shows (an ID number stored as 123 may be shown as 00123);
// dates: for each sheet, the cells Excel holds as dates, { "row:column": text }, counted from 0.
// Only the template's sheets are turned into rows (other sheets come back empty, for the
// "not used" note), or only the sheet onlySheet(names) picks when it is given (the list of
// class codes; the others are left out then); and a sheet that reaches past row 2,001 or column CV is refused before
// any rows are built, so a stray cell far away cannot make the page build millions of cells.
const MAX_SHEET_COLUMNS = 100; // columns A to CV; the widest template sheet uses 17
async function readWorkbookFile(file, onlySheet) {
  if (file.size > SchedImport.LIMITS.maxFileBytes) throw new Error("The file is larger than 5 MB.");
  const notWorkbook = new Error("This file could not be read as an Excel workbook (.xlsx).");
  const bytes = new Uint8Array(await file.arrayBuffer());
  // An .xlsx file is a ZIP archive, which starts with "PK\x03\x04". Anything else (a CSV or a photo
  // renamed to .xlsx, a password-protected workbook) is refused before the library sees it.
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) throw notWorkbook;
  const XLSX = await loadSheetLibrary();
  // nodim: each sheet's size is worked out from the cells it really holds, not from the size the
  // file claims (a wrong claim could leave rows out, or make the reader build millions of empty cells).
  let wb;
  try {
    wb = XLSX.read(bytes, {
      type: "array",
      cellFormula: false,
      cellHTML: false,
      cellNF: true,
      nodim: true
    });
  } catch (e) {
    throw notWorkbook;
  }
  const maxRows = SchedImport.LIMITS.maxRows,
    n = x => x.toLocaleString("en-US");
  const sheets = {},
    shown = {},
    dates = {};
  (onlySheet ? [onlySheet(wb.SheetNames)] : wb.SheetNames).forEach(name => {
    const ws = wb.Sheets[name];
    const known = onlySheet ? name : SchedImport.knownSheet(name);
    if (!known || !ws || !ws["!ref"]) {
      sheets[name] = [];
      return;
    }
    const end = XLSX.utils.decode_range(ws["!ref"]).e;
    if (end.r + 1 > maxRows + 1) throw new Error("The " + name + " sheet goes down to row " + n(end.r + 1) + ". At most " + n(maxRows) + " rows of data are allowed, in rows 2 to " + n(maxRows + 1) + ". Remove the extra rows (or anything typed below your data), save, and choose the file again.");
    if (end.c + 1 > MAX_SHEET_COLUMNS) throw new Error("The " + name + " sheet has something in column " + XLSX.utils.encode_col(end.c) + ". SchedWiseAI reads columns A to " + XLSX.utils.encode_col(MAX_SHEET_COLUMNS - 1) + " only: delete anything to the right of your data, save, and choose the file again.");
    try {
      const as = raw => XLSX.utils.sheet_to_json(ws, {
        header: 1,
        raw,
        defval: null,
        blankrows: true,
        range: XLSX.utils.encode_range({
          s: {
            r: 0,
            c: 0
          },
          e: end
        })
      });
      sheets[name] = as(true);
      if (!shown[known]) {
        shown[known] = as(false);
        dates[known] = {};
        Object.keys(ws).forEach(address => {
          const cell = ws[address];
          if (address[0] === "!" || !cell || cell.t !== "n" || !cell.z || !XLSX.SSF.is_date(cell.z)) return;
          const at = XLSX.utils.decode_cell(address);
          dates[known][at.r + ":" + at.c] = cell.w || String(cell.v);
        });
      }
    } catch (e) {
      throw notWorkbook;
    }
  });
  return {
    sheets,
    shown,
    dates
  };
}

// keepAsText(XLSX, ws, name, rows): formats the columns of SchedImport.textColumns as Text, so that Excel keeps a
// typed 00123 as it is: their values, their empty cells (with nothing in them but the format) and, on a sheet of the
// school workbook, the rows below, where more is typed.
const TEXT_ROWS_BELOW = 1000;
function keepAsText(XLSX, ws, name, rows) {
  const columns = SchedImport.textColumns(name).map(header => rows[0].indexOf(header)).filter(c => c >= 0);
  if (!columns.length) return;
  const last = SchedImport.knownSheet(name) ? Math.min(rows.length + TEXT_ROWS_BELOW, SchedImport.LIMITS.maxRows + 1) : rows.length;
  columns.forEach(c => {
    for (let r = 1; r < last; r++) {
      const v = (rows[r] || [])[c];
      ws[XLSX.utils.encode_cell({
        r,
        c
      })] = v == null || v === "" ? {
        t: "z",
        z: "@"
      } : {
        t: "s",
        v: String(v),
        z: "@"
      };
    }
  });
  const range = XLSX.utils.decode_range(ws["!ref"]);
  range.e.r = Math.max(range.e.r, last - 1);
  ws["!ref"] = XLSX.utils.encode_range(range);
}

// downloadWorkbook(filename, { "Sheet name": rows, ... }): one sheet per key, in key order.
async function downloadWorkbook(filename, sheets) {
  const XLSX = await loadSheetLibrary();
  const wb = XLSX.utils.book_new();
  Object.keys(sheets).forEach(name => {
    const ws = XLSX.utils.aoa_to_sheet(sheets[name]);
    const widths = [];
    sheets[name].forEach(row => row.forEach((v, i) => {
      widths[i] = Math.min(40, Math.max(widths[i] || 8, String(v == null ? "" : v).length + 2));
    }));
    ws["!cols"] = widths.map(wch => ({
      wch
    }));
    keepAsText(XLSX, ws, name, sheets[name]);
    XLSX.utils.book_append_sheet(wb, ws, name);
  });
  XLSX.writeFile(wb, filename);
}

// parseBackup(text) -> { error } or { data, counts, exportedAt }.
// `data` has been through normalizeData(), exactly like data loaded at startup.
function parseBackup(text) {
  if (typeof text !== "string" || text.length > BACKUP_MAX_BYTES) return {
    error: "That file is empty or too large to be a SchedWiseAI backup."
  };
  let b;
  try {
    b = JSON.parse(text);
  } catch (e) {
    return {
      error: "That file is not valid JSON, so it cannot be a SchedWiseAI backup."
    };
  }
  if (!b || b.app !== BACKUP_APP || !b.data || typeof b.data !== "object") return {
    error: "That file is not a SchedWiseAI backup."
  };
  if (!(b.backupVersion >= 1) || b.backupVersion > BACKUP_VERSION) return {
    error: "That backup was made by a newer version of SchedWiseAI and cannot be read by this one."
  };
  const d = {};
  BACKUP_KEYS.forEach(k => {
    if (b.data[k] !== undefined) d[k] = b.data[k];
  });
  // Every field a page DISPLAYS is checked for the right type (datacheck.js: the same checks the
  // server runs on data it is sent), because one wrong type (for example a notification whose
  // message is an object) would stop the whole app from drawing.
  const problem = SchedData.checkData(d, {
    where: "the backup"
  });
  if (problem) return {
    error: problem
  };
  for (const k of ["notifications", "scheduleHistory", "activityLog"]) d[k] = d[k] == null ? [] : d[k];
  d.faculty = d.faculty.map(f => ({
    ...f,
    preferredDays: f.preferredDays || []
  }));
  // A timetable from before classes had their real lengths cannot be used: the data is restored without it.
  let note = "";
  if (b.data.timeGrid !== 30 && (d.result || d.scheduleHistory.length)) {
    d.result = null;
    d.scheduleHistory = [];
    note = "The timetable in this backup has the old 1.5-hour classes, so it is not restored. Generate the schedule again afterwards.";
  }
  const u = upgradeSlots(d); // a backup made when days had six periods
  const hasViolations = !!u.result && !!u.result.violations && typeof u.result.violations === "object" && !Array.isArray(u.result.violations);
  if (u.result && !hasViolations) u.result.violations = E.countViolations(u.faculty, u.rooms, u.sections, E.buildTimeSlots(), u.result.genes);
  const data = normalizeData(u);
  return {
    data,
    note,
    exportedAt: b.exportedAt || null,
    counts: {
      faculty: data.faculty.length,
      sections: data.sections.length,
      rooms: data.rooms.length,
      hasSchedule: !!data.result,
      versions: data.scheduleHistory.length
    }
  };
}

// freshData(): creates a brand-new sample dataset (9 faculty, 18 sections, 6 rooms)
// with a random seed, used on first visit and by "Reset Data".
function freshData(kind) {
  const seed = 100 + Math.floor(Math.random() * 900);
  // "expanded" = the larger multi-program sample (BSIT, BSCS, BSIS; about 22 faculty,
  // 48 subjects, 10 labs). Anything else = the standard sample (9 faculty, 18 subjects, 6 labs).
  const d = kind === "expanded" ? E.generateExpandedData(seed) : E.generateSyntheticData(9, 18, 6, seed);
  return {
    faculty: d.faculty,
    rooms: d.rooms,
    sections: d.sections,
    timeSlots: d.timeSlots,
    result: null,
    datasetKind: kind === "expanded" ? "expanded" : "standard"
  };
}

// canGenerateFrom(datasetKind, sampleChosen) -> may a schedule be generated from the current data?
// Only from data someone put in: the school's own (an uploaded workbook, datasetKind "school"),
// or a sample a Super Admin loaded on purpose (Testing tools or Reset
// Data set sampleChosen). The sample a first visit starts with is for looking around.
function canGenerateFrom(datasetKind, sampleChosen) {
  return datasetKind === "school" || sampleChosen === true;
}

// An approved schedule is locked (E.isLocked): what the screen refuses, the server refuses too (server/lock.js).
// lockedText(role): why something is refused, and who can unlock it.
function lockedText(role) {
  return "The schedule is approved and locked. " + (SA.can(role, "approveSchedule") ? "Unlock it first (Class Schedules → Unlock)." : "A Super Admin can unlock it (Class Schedules → Unlock).");
}
// waitingCount(result, sections): the subjects added after the schedule was made that no update has placed yet.
function waitingCount(result, sections) {
  return result ? Math.max(0, sections.length - result.genes.length) + (result.violations && result.violations.waiting || 0) : 0;
}

/* ---------------------------------------------------------------------
   5. FORM BUILDING BLOCKS
   --------------------------------------------------------------------- */
// LockedNote: why the buttons beside it are off while the schedule is locked (`why` is lockedText, or "" when it is not).
function LockedNote({
  why
}) {
  return why ? /*#__PURE__*/React.createElement("p", {
    className: "flex items-start gap-2 text-xs text-slate-700 bg-slate-100 rounded-lg px-3 py-2"
  }, /*#__PURE__*/React.createElement(IconLock, {
    size: 14,
    className: "shrink-0 mt-px"
  }), why) : null;
}

// Modal: a pop-up dialog. Clicking the dark background closes it;
// clicking inside the white box does not (stopPropagation).
// Keyboard and screen-reader support: Esc closes the pop-up (the one on top, when there are
// two), focus moves into it when it opens (first box, else the close button) and goes back to whatever was focused before
// when it closes, and it is announced as a dialog with its title.
// Accordion: a titled section that opens and closes (its header is one button). summary: a few words on the right of the
// header. forceOpen: opens it (and keeps it open), e.g. when "Upload school data" asks for the importer inside. The body
// stays in the page while closed, so what is typed in it is kept. shortcut: open state is not saved; save it per account
// if users ask.
// quiet: no shadow and a plainer border, for the Overview's "Also here" rows, which come after its cards.
function Accordion({
  title,
  icon: Ic,
  summary,
  defaultOpen,
  forceOpen,
  quiet,
  children
}) {
  const [open, setOpen] = useState(!!defaultOpen);
  if (forceOpen && !open) setOpen(true);
  const id = React.useId();
  return /*#__PURE__*/React.createElement("div", {
    className: "no-print bg-white rounded-2xl border overflow-hidden " + (quiet ? "border-[#E6EAF1]" : "shadow-sm border-slate-100")
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    "aria-expanded": open,
    "aria-controls": id,
    onClick: () => setOpen(!open),
    className: "w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
  }, Ic && /*#__PURE__*/React.createElement(Ic, {
    size: 16,
    className: "text-slate-500 shrink-0"
  }), /*#__PURE__*/React.createElement("span", {
    className: "flex-1 font-medium text-slate-800 text-sm"
  }, title), summary && /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-medium text-slate-500 text-right"
  }, summary), /*#__PURE__*/React.createElement(IconChevronDown, {
    size: 18,
    className: "text-slate-400 shrink-0 transition-transform " + (open ? "rotate-180" : "")
  })), /*#__PURE__*/React.createElement("div", {
    id: id,
    hidden: !open,
    className: "px-4 pb-4 pt-1"
  }, children));
}

// MenuButton: a button that opens a short list of choices under it (items: [{ label, icon, onClick }]). The list closes
// on a choice, on Escape and on a click anywhere else.
function MenuButton({
  label,
  items
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const esc = e => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return /*#__PURE__*/React.createElement("div", {
    ref: ref,
    className: "relative"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setOpen(!open),
    "aria-haspopup": "menu",
    "aria-expanded": open,
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, label, " ", /*#__PURE__*/React.createElement(IconChevronDown, {
    size: 16
  })), open && /*#__PURE__*/React.createElement("div", {
    role: "menu",
    className: "absolute right-0 top-full mt-1.5 z-30 w-64 bg-white rounded-xl shadow-lg border border-slate-100 p-1.5"
  }, items.map(it => {
    const Ic = it.icon;
    return /*#__PURE__*/React.createElement("button", {
      key: it.label,
      type: "button",
      role: "menuitem",
      onClick: () => {
        setOpen(false);
        it.onClick();
      },
      className: "w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm text-slate-700 hover:bg-slate-50"
    }, Ic && /*#__PURE__*/React.createElement(Ic, {
      size: 16,
      className: "text-slate-500"
    }), it.label);
  })));
}
function Modal({
  title,
  onClose,
  children,
  wide
}) {
  const boxRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // always the latest onClose, without re-running the effect
  const titleId = React.useId();
  useEffect(() => {
    const before = document.activeElement;
    const box = boxRef.current;
    const first = box && box.querySelector("input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea");
    (first || box && box.querySelector("button") || box).focus();
    const onKey = e => {
      const open = document.querySelectorAll("[role=dialog]");
      if (e.key === "Escape" && open[open.length - 1] === boxRef.current) {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (before && before.focus && document.contains(before)) before.focus();
    };
  }, []);
  return /*#__PURE__*/React.createElement("div", {
    className: "fixed inset-0 !m-0 bg-black/40 flex items-center justify-center z-50 p-4",
    onClick: onClose
  }, /*#__PURE__*/React.createElement("div", {
    ref: boxRef,
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": titleId,
    tabIndex: -1,
    className: "bg-white rounded-2xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto focus:outline-none " + (wide === "table" ? "max-w-5xl" : wide ? "max-w-3xl" : "max-w-md"),
    onClick: e => e.stopPropagation()
  }, /*#__PURE__*/React.createElement("div", {
    className: "no-print flex items-center justify-between mb-4"
  }, /*#__PURE__*/React.createElement("h3", {
    id: titleId,
    className: "font-semibold text-lg text-slate-900"
  }, title), /*#__PURE__*/React.createElement("button", {
    onClick: onClose,
    "aria-label": "Close",
    title: "Close",
    className: "text-slate-400 hover:text-slate-600"
  }, /*#__PURE__*/React.createElement(IconX, {
    size: 18
  }))), children));
}

// Field: a label placed above any input. When the field holds ONE input, select or
// textarea, the label is linked to it (htmlFor/id), so clicking the label focuses
// the box and screen readers announce the label.
function Field({
  label,
  children
}) {
  const autoId = React.useId();
  const single = React.isValidElement(children) && ["input", "select", "textarea"].includes(children.type);
  const id = single ? children.props.id || autoId : undefined;
  return /*#__PURE__*/React.createElement("div", {
    className: "mb-3"
  }, /*#__PURE__*/React.createElement("label", {
    htmlFor: id,
    className: "block text-xs font-medium text-slate-500 mb-1"
  }, label), single ? React.cloneElement(children, {
    id
  }) : children);
}
// Shared Tailwind CSS classes so every text box and dropdown looks the same.
const inputCls = "w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400";

// wholeNumberError(text, min, max, what): "" if `text` is a whole number from min to max,
// otherwise a message saying what is wrong. Forms keep number boxes as TEXT while the user
// types (so a box can be cleared and retyped) and check them only when Save is pressed.
function wholeNumberError(text, min, max, what) {
  const s = String(text).trim();
  if (!/^\d+$/.test(s)) return what + " must be a whole number.";
  const n = Number(s);
  if (n < min || n > max) return what + " must be between " + min + " and " + max + ".";
  return "";
}
// FormError: the red message shown above a form's Save button when something is missing
// or wrong (before, the form silently refused to save). role="alert" makes screen readers say it.
function FormError({
  message
}) {
  return message ? /*#__PURE__*/React.createElement("div", {
    role: "alert",
    className: "text-sm text-rose-700 bg-rose-50 rounded-lg px-3 py-2 mt-2"
  }, message) : null;
}
// Same text, ignoring capitals and extra spaces: used to spot duplicate names.
const sameText = (a, b) => String(a || "").trim().replace(/\s+/g, " ").toLowerCase() === String(b || "").trim().replace(/\s+/g, " ").toLowerCase();
// countOf(1, "room") -> "1 room", countOf(3, "room") -> "3 rooms"; countOf(2, "class", "classes") -> "2 classes".
const countOf = (n, word, plural) => n + " " + (n === 1 ? word : plural || word + "s");
// Deans and Program Chairs (SA.isScoped): two kinds of account with the same access. When it is known which, SA.roleCount
// says it ("1 Dean and 2 Program Chairs"); otherwise countOf(n, DEAN, DEANS): "2 Deans or Program Chairs".
const DEAN = "Dean or Program Chair",
  DEANS = "Deans or Program Chairs";
// The position of one in a list of new accounts (the server's newAccounts; a list from before positions: a Program Chair).
const positionOf = a => a.position || SA.ROLE_LABELS.chair;
// dateAndTime("2026-11-30T02:30:00.000Z") -> "Nov 30, 2026, 10:30 AM" (this computer's time)
const dateAndTime = iso => new Date(iso).toLocaleString("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit"
});

// CheckboxGroup: a grid of checkboxes for picking several options
// (used for Specializations and Preferred Days).
function CheckboxGroup({
  options,
  selected,
  onToggle,
  columns = 2
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "grid gap-1.5 " + (columns === 2 ? "grid-cols-2" : "grid-cols-1")
  }, options.map(opt => /*#__PURE__*/React.createElement("label", {
    key: opt,
    className: "flex items-center gap-2 text-sm text-slate-700 border border-slate-200 rounded-lg px-2.5 py-1.5 cursor-pointer hover:bg-slate-50"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: selected.includes(opt),
    onChange: () => onToggle(opt),
    className: "accent-amber-500"
  }), opt)));
}

// CopyButton: copies a text and says so for a moment. It may sit in a row that opens something when clicked.
// className: its own look instead of the small grey one (the next class's codes on a teacher's Overview).
function CopyButton({
  text,
  label,
  className
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  async function copy(e) {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      // a browser that does not allow it: the old way
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (err2) {/* not possible here */}
      area.remove();
      if (!ok) return;
    }
    setDone(true);
  }
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: copy,
    "aria-label": "Copy " + label,
    className: className || "no-print ml-1.5 text-[12px] font-medium px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 hover:border-amber-400 hover:bg-amber-50"
  }, done ? "Copied" : "Copy");
}

// ClassCodes: a class's platform codes (OrangeApps, ClassIn) in one line, each with a Copy button; nothing when it has none.
function ClassCodes({
  section
}) {
  const codes = E.codesOf(section);
  if (!codes.length) return null;
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs text-slate-600"
  }, codes.map(c => /*#__PURE__*/React.createElement("span", {
    key: c.key,
    "data-code": c.label,
    className: "min-w-0"
  }, c.label, " ", /*#__PURE__*/React.createElement("span", {
    "data-value": "",
    className: "font-mono font-medium text-slate-900 break-all"
  }, c.code), /*#__PURE__*/React.createElement(CopyButton, {
    text: c.code,
    label: "the " + c.label + " code of " + nameOfClass(section)
  }))));
}

/* ---------------------------------------------------------------------
   6. FORMS (MODALS)
   Each form keeps its own copy of the fields in local state while the
   user types. Nothing changes in the real data until "Save" is pressed,
   which calls onSave(...) with the finished record. If `initial` is
   given, the form is in "edit" mode and starts pre-filled.
   --------------------------------------------------------------------- */

// The choices a drop-down offers: the built-in values, every value already in the data,
// and the record's own value, so editing never silently changes a value that is not built in.
const choicesOf = (...lists) => Array.from(new Set([].concat(...lists).filter(v => v != null)));

// FacultyModal: add/edit a faculty member (name in parts, subject areas, preferred days,
// maximum hours, employment status). The name is Last name, First name and Middle name (2026-12-12), and is
// written First Middle Last (E.fullName). A teacher named before that keeps the whole name until Last and First are filled in. The subject areas offered are the
// school's own (subjectAreas), and a new one can be added with the box below them.
// canMakeAccount (a new teacher, and a role that manages accounts): a ticked box that also makes their sign-in
// account; onSave's second argument says whether it is ticked.
// otherAreas: subject areas that only a Super Admin can give a teacher (a Dean's or Program Chair's form: other departments'
// classes need them too, so the teacher would be shared).
// The exact times a teacher can't teach (unavailableSlotIds) are marked on the week's grid;
// timeSlots, sections and result show their classes on it.
function FacultyModal({
  initial,
  allFaculty,
  facultyRoster,
  subjectAreas,
  otherAreas,
  canMakeAccount,
  timeSlots,
  sections,
  result,
  onSave,
  onClose
}) {
  const [error, setError] = useState("");
  const [makeAccount, setMakeAccount] = useState(true);
  // The workbook roster (data.facultyRoster): a new teacher can be chosen from the last upload's Faculty sheet, which
  // fills the name, ID number and scheduling details. An edit, or a roster with no teachers, keeps today's typed form.
  const roster = facultyRoster || [];
  const [typing, setTyping] = useState(roster.length === 0);
  const [picked, setPicked] = useState(null); // the roster row chosen in this form
  const [filterText, setFilterText] = useState("");
  const [wholePicked, setWholePicked] = useState(""); // an older workbook row's whole name (no parts)
  const [lastName, setLastName] = useState(initial ? initial.lastName || "" : "");
  const [firstName, setFirstName] = useState(initial ? initial.firstName || "" : "");
  const [middleName, setMiddleName] = useState(initial ? initial.middleName || "" : "");
  const wholeName = initial && !initial.lastName ? initial.name : wholePicked; // named before names had parts
  const inParts = !wholeName || !!(lastName.trim() || firstName.trim() || middleName.trim());
  const name = inParts ? E.fullName({
    lastName,
    firstName,
    middleName
  }) : wholeName;
  const [idNumber, setIdNumber] = useState(initial ? initial.idNumber || "" : "");
  const [specs, setSpecs] = useState(initial ? initial.specializations : []);
  const [addedAreas, setAddedAreas] = useState([]); // areas typed into "Add subject area" in this form
  const [newArea, setNewArea] = useState("");
  const [preferredDays, setPreferredDays] = useState(initial ? initial.preferredDays : ["Mon", "Wed", "Fri"]);
  const [teachingTimes, setTeachingTimes] = useState(initial && initial.teachingTimes ? initial.teachingTimes : []); // none ticked: any time
  // Only Full-time and Part-time (panel revision, 2026-12-13): no status, or an older one, is Full-time here.
  const [employmentStatus, setEmploymentStatus] = useState(initial && E.EMPLOYMENT_STATUSES.includes(initial.employmentStatus) ? initial.employmentStatus : E.EMPLOYMENT_STATUSES[0]);
  const [blocked, setBlocked] = useState(initial ? initial.unavailableSlotIds || [] : []); // times they can't teach
  const [preferredSlots, setPreferredSlots] = useState(initial ? initial.preferredTimeSlotIds || [] : []);
  const slotById = Object.fromEntries(timeSlots.map(s => [s.id, s]));
  const classSlots = {}; // their classes, by time
  const atBlocked = new Set(); // their classes meeting at a time they can't teach
  if (initial && result) result.genes.forEach((g, i) => {
    if (g.facultyId !== initial.id || !sections[i]) return;
    E.meetingsOf(sections[i], g).forEach(m => {
      const last = E.periodOfStart(m.start + Math.min(m.halves, E.HALVES - m.start % E.HALVES) - 1);
      for (let p = E.periodOfStart(m.start); p <= last; p++) {
        if (!(classSlots[p] = classSlots[p] || []).includes(sections[i].subjectCode)) classSlots[p].push(sections[i].subjectCode);
        if (blocked.includes(p)) atBlocked.add(i);
      }
    });
  });
  const hit = atBlocked.size;
  const areaOptions = choicesOf(subjectAreas || [], specs, addedAreas);
  const others = (allFaculty || []).filter(f => !initial || f.id !== initial.id);
  const hours = initial ? assignedUnits(initial, sections, result) : 0,
    over = hours - E.maxHoursOf(employmentStatus); // a new status may leave them over

  function toggleSpec(s) {
    setSpecs(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s]);
  }
  function toggleDay(d) {
    setPreferredDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]);
  }
  function toggleTime(t) {
    setTeachingTimes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  }
  const toggleBlocked = id => setBlocked(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  // A day's name: all of that day, or none when all of it is marked already.
  function toggleBlockedDay(day) {
    const ids = timeSlots.filter(s => s.day === day).map(s => s.id),
      all = ids.every(id => blocked.includes(id));
    setBlocked(prev => all ? prev.filter(id => !ids.includes(id)) : Array.from(new Set(prev.concat(ids))));
  }
  const togglePreferred = id => setPreferredSlots(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  function togglePreferredDay(day) {
    const ids = timeSlots.filter(s => s.day === day).map(s => s.id),
      all = ids.every(id => preferredSlots.includes(id));
    setPreferredSlots(prev => all ? prev.filter(id => !ids.includes(id)) : Array.from(new Set(prev.concat(ids))));
  }
  // "Add subject area": a name that matches an existing one (ignoring capitals) ticks that one instead.
  function addArea() {
    const text = newArea.trim().replace(/\s+/g, " ");
    if (!text) return;
    if (text.length > 120) {
      setError("A subject area can be at most 120 characters.");
      return;
    }
    const existing = areaOptions.find(a => sameText(a, text));
    const area = existing || text;
    if (!existing) setAddedAreas(prev => [...prev, area]);
    setSpecs(prev => prev.includes(area) ? prev : [...prev, area]);
    setNewArea("");
    setError("");
  }

  // The workbook teachers not yet in Faculty: the same person by ID number (when both have one), or by name (capitals
  // and extra spaces ignored). Picking one fills every field; the workbook remains the place to correct a name or ID.
  const inFaculty = r => (allFaculty || []).some(f => E.idNumberKey(r.idNumber) && E.idNumberKey(f.idNumber) === E.idNumberKey(r.idNumber) || sameText(f.name, r.name));
  const freeRoster = roster.map((r, i) => ({
    r,
    i
  })).filter(x => !inFaculty(x.r)).sort((a, b) => listName(a.r).localeCompare(listName(b.r)) || a.i - b.i);
  const filterKey = filterText.trim().toLowerCase();
  const shownRoster = freeRoster.filter(({
    r
  }) => !filterKey || r.name.toLowerCase().includes(filterKey) || (r.idNumber || "").toLowerCase().includes(filterKey));
  const rosterLabel = r => listName(r) + " - " + (r.idNumber ? "ID " + r.idNumber : "no ID number");
  const pickedRow = picked == null ? null : roster[picked];
  const showPicker = !initial && roster.length > 0 && !typing;
  const showFields = !!initial || typing || !!pickedRow;
  function pickRoster(value) {
    const r = roster[Number(value)];
    if (!r) return;
    setPicked(Number(value));
    setError("");
    setWholePicked(r.lastName ? "" : r.name || "");
    setLastName(r.lastName || "");
    setFirstName(r.firstName || "");
    setMiddleName(r.middleName || "");
    setIdNumber(r.idNumber || "");
    setSpecs((r.specializations || []).slice());
    setPreferredDays((r.preferredDays || []).slice());
    setTeachingTimes((r.teachingTimes || []).slice());
    setEmploymentStatus(E.EMPLOYMENT_STATUSES.includes(r.employmentStatus) ? r.employmentStatus : E.EMPLOYMENT_STATUSES[0]);
    setBlocked((r.unavailableSlotIds || []).slice());
    setPreferredSlots((r.preferredTimeSlotIds || []).slice());
  }
  function clearPicked() {
    setPicked(null);
    setWholePicked("");
    setFilterText("");
    setError("");
    setLastName("");
    setFirstName("");
    setMiddleName("");
    setIdNumber("");
    setSpecs([]);
    setPreferredDays(["Mon", "Wed", "Fri"]);
    setTeachingTimes([]);
    setEmploymentStatus(E.EMPLOYMENT_STATUSES[0]);
    setBlocked([]);
    setPreferredSlots([]);
  }
  function typeInstead() {
    clearPicked();
    setTyping(true);
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: initial ? "Edit Faculty" : "Add Faculty",
    onClose: onClose,
    wide: true
  }, showPicker && /*#__PURE__*/React.createElement("div", {
    className: "mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
  }, pickedRow ? /*#__PURE__*/React.createElement("div", {
    className: "flex items-start justify-between gap-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-medium text-slate-500 mb-0.5"
  }, "Teacher from the workbook"), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-900"
  }, rosterLabel(pickedRow)), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, "Name and ID number come from the workbook and cannot be changed here. Fix the workbook and upload it again to correct them.")), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: clearPicked,
    className: "shrink-0 text-xs text-amber-800 hover:underline"
  }, "Choose another")) : /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("label", {
    htmlFor: "rosterFilter",
    className: "block text-xs font-medium text-slate-500 mb-1"
  }, "Teacher from the school's workbook"), /*#__PURE__*/React.createElement("input", {
    id: "rosterFilter",
    className: inputCls + " mb-2 bg-white",
    value: filterText,
    onChange: e => setFilterText(e.target.value),
    placeholder: "Find by name or ID number",
    spellCheck: false,
    autoComplete: "off"
  }), /*#__PURE__*/React.createElement("select", {
    className: inputCls + " bg-white",
    value: "",
    onChange: e => {
      if (e.target.value) pickRoster(e.target.value);
    },
    "aria-label": "Choose a teacher from the workbook"
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Choose a teacher\u2026"), shownRoster.map(({
    r,
    i
  }) => /*#__PURE__*/React.createElement("option", {
    key: i,
    value: i
  }, rosterLabel(r)))), freeRoster.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-2"
  }, "Every teacher in the workbook is already in Faculty.") : shownRoster.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-2"
  }, "No teacher matches that name or ID number.") : null, /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-2"
  }, "The teacher's name, ID number and scheduling details come from the last workbook uploaded.", " ", /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: typeInstead,
    className: "text-amber-800 hover:underline"
  }, "Not in the school's data? Type the details instead.")))), showFields && /*#__PURE__*/React.createElement(React.Fragment, null, !initial && typing && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-3"
  }, roster.length > 0 ? /*#__PURE__*/React.createElement(React.Fragment, null, "Typing the details instead. ", /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      setTyping(false);
      clearPicked();
    },
    className: "text-amber-800 hover:underline"
  }, "Choose from the workbook instead.")) : "Teachers can be chosen from the school's workbook after one is uploaded with the Excel importer (Class Schedules). The ID number is optional."), pickedRow && !pickedRow.lastName ? /*#__PURE__*/React.createElement(Field, {
    label: "Name (from the workbook)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + " bg-slate-50 text-slate-600",
    value: wholePicked,
    readOnly: true
  })) : /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-3 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Last name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + (pickedRow ? " bg-slate-50 text-slate-600" : ""),
    value: lastName,
    onChange: e => setLastName(e.target.value),
    placeholder: "e.g. Dela Cruz",
    readOnly: !!pickedRow
  })), /*#__PURE__*/React.createElement(Field, {
    label: "First name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + (pickedRow ? " bg-slate-50 text-slate-600" : ""),
    value: firstName,
    onChange: e => setFirstName(e.target.value),
    placeholder: "e.g. Juan",
    readOnly: !!pickedRow
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Middle name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + (pickedRow ? " bg-slate-50 text-slate-600" : ""),
    value: middleName,
    onChange: e => setMiddleName(e.target.value),
    placeholder: "optional",
    readOnly: !!pickedRow
  }))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-3"
  }, pickedRow && !pickedRow.lastName ? "Saved as the whole name from the workbook, without separate name parts." : wholeName && !inParts ? /*#__PURE__*/React.createElement(React.Fragment, null, "Now: ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-700"
  }, wholeName), ". Fill in Last name and First name to split it; left empty, the name stays as it is.") : name ? /*#__PURE__*/React.createElement(React.Fragment, null, "Shown as ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-700"
  }, name), ".") : "Shown as First Middle Last, for example Juan Santos Dela Cruz."), /*#__PURE__*/React.createElement(Field, {
    label: pickedRow ? "ID number (from the workbook)" : "ID number (if not in the workbook)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + (pickedRow ? " bg-slate-50 text-slate-600" : ""),
    value: idNumber,
    onChange: e => setIdNumber(e.target.value),
    placeholder: "e.g. 2023-0145",
    spellCheck: false,
    autoComplete: "off",
    readOnly: !!pickedRow
  })), pickedRow && !pickedRow.idNumber && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-2 mb-3"
  }, "The workbook has no ID number for this teacher, so it is left empty. Add it in the workbook and upload it again to fill it automatically."), /*#__PURE__*/React.createElement(Field, {
    label: "Subject areas"
  }, /*#__PURE__*/React.createElement("div", null, areaOptions.length > 0 ? /*#__PURE__*/React.createElement(CheckboxGroup, {
    options: areaOptions,
    selected: specs,
    onToggle: toggleSpec
  }) : /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "No subject areas yet. Add the first one below."), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 mt-2"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: newArea,
    onChange: e => setNewArea(e.target.value),
    "aria-label": "New subject area",
    placeholder: "Add a subject area, e.g. Accounting",
    onKeyDown: e => {
      if (e.key === "Enter") {
        e.preventDefault();
        addArea();
      }
    }
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: addArea,
    className: "shrink-0 border border-slate-200 hover:border-amber-400 hover:bg-amber-50 rounded-lg px-3 text-sm"
  }, "Add")), otherAreas && otherAreas.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1.5"
  }, "Other departments need ", otherAreas.join(", "), " too: only a Super Admin can give ", otherAreas.length === 1 ? "it" : "these", " to a teacher."))), /*#__PURE__*/React.createElement(Field, {
    label: "Preferred Days"
  }, /*#__PURE__*/React.createElement(CheckboxGroup, {
    options: E.DAYS,
    selected: preferredDays,
    onToggle: toggleDay,
    columns: 3
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Teaching time"
  }, /*#__PURE__*/React.createElement(CheckboxGroup, {
    options: E.TEACHING_TIMES.map(t => t.name),
    selected: teachingTimes,
    onToggle: toggleTime,
    columns: 3
  }), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, teachingTimeHint(), " None ticked: any time. Classes are never scheduled outside the ticked times.")), /*#__PURE__*/React.createElement(Field, {
    label: "Times they can't teach (click cells, or a day name for the whole day)"
  }, /*#__PURE__*/React.createElement(SlotPicker, {
    timeSlots: timeSlots,
    selected: blocked,
    onToggle: toggleBlocked,
    onToggleDay: toggleBlockedDay,
    classSlots: classSlots,
    selectedLabel: "Can't teach",
    tone: "rose"
  }), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, "Can't teach: ", blocked.length ? describeSlots(blocked, slotById) : "none, so any time within their teaching time", "."), hit > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-orange-700 mt-1"
  }, countOf(hit, "of their classes is", "of their classes are"), " at these times: ", hit === 1 ? "it shows" : "they show", " on Conflict Detection until moved.")), /*#__PURE__*/React.createElement(Field, {
    label: "Preferred time slots (optional; click cells, or a day name for the whole day)"
  }, /*#__PURE__*/React.createElement(SlotPicker, {
    timeSlots: timeSlots,
    selected: preferredSlots,
    onToggle: togglePreferred,
    onToggleDay: togglePreferredDay,
    selectedLabel: "Preferred",
    tone: "blue"
  }), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, "Preferred times are a soft scheduling preference. Other legal times may be used when needed. Preferred: ", preferredSlots.length ? describeSlots(preferredSlots, slotById) : "none", ".")), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Employment Status"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: employmentStatus,
    onChange: e => setEmploymentStatus(e.target.value)
  }, E.EMPLOYMENT_STATUSES.map(s => /*#__PURE__*/React.createElement("option", {
    key: s,
    value: s
  }, s)))), /*#__PURE__*/React.createElement(Field, {
    label: "Maximum Teaching Hours (a week)"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50"
  }, E.maxHoursOf(employmentStatus), ", set by the employment status"))), over > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-orange-700 -mt-1 mb-3"
  }, "They teach ", hours, " hours a week: ", countOf(over, "hour"), " over the ", employmentStatus, " maximum. Saving opens a schedule-repair preview; the status and assignments save together only when the repair meets every rule."), canMakeAccount && /*#__PURE__*/React.createElement("label", {
    className: "flex items-start gap-2 text-sm text-slate-700 mb-3"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "mt-0.5",
    checked: makeAccount,
    onChange: e => setMakeAccount(e.target.checked)
  }), /*#__PURE__*/React.createElement("span", null, "Make a sign-in account for this teacher", /*#__PURE__*/React.createElement("span", {
    className: "block text-xs text-slate-500"
  }, "You get their username and a temporary password to give them."))), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    className: "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg mt-2",
    onClick: () => {
      // A teacher's sign-in account is linked by name, so two teachers must not share one; nor an ID number.
      const idKey = E.idNumberKey(idNumber),
        sameId = idKey ? others.find(f => E.idNumberKey(f.idNumber) === idKey) : null;
      const problem = inParts && !lastName.trim() ? "Enter the teacher's last name." : inParts && !firstName.trim() ? "Enter the teacher's first name." : (allFaculty || []).some(f => (!initial || f.id !== initial.id) && sameText(f.name, name)) ? "Another teacher is already called \"" + name + "\". Names must be different, because a teacher's sign-in account is linked by name." : E.checkIdNumber(idNumber) ? E.checkIdNumber(idNumber) : sameId ? "The ID number \"" + sameId.idNumber + "\" already belongs to " + sameId.name + "." : specs.length === 0 ? "Tick or add at least one subject area." : otherAreas && specs.some(s => otherAreas.some(a => sameText(a, s))) ? "Only a Super Admin can give a teacher a subject area that other departments need too (" + specs.filter(s => otherAreas.some(a => sameText(a, s))).join(", ") + ")." : "";
      if (problem) {
        setError(problem);
        return;
      }
      // Start from the existing record, so fields this form does not edit are kept. Its name parts are the form's.
      const {
        lastName: _l,
        firstName: _f,
        middleName: _m,
        ...kept
      } = initial || {
        unavailableSlotIds: [],
        preferredSlotIds: []
      };
      const tidy = s => s.trim().replace(/\s+/g, " ");
      onSave({
        ...kept,
        id: initial ? initial.id : Date.now(),
        name,
        ...(inParts ? {
          lastName: tidy(lastName),
          firstName: tidy(firstName),
          ...(tidy(middleName) ? {
            middleName: tidy(middleName)
          } : {})
        } : {}),
        idNumber: E.cleanIdNumber(idNumber),
        specializations: specs,
        maxUnits: E.maxHoursOf(employmentStatus),
        preferredDays,
        teachingTimes: teachingTimesOrAny(teachingTimes),
        employmentStatus,
        unavailableSlotIds: blocked.slice().sort((a, b) => a - b),
        preferredTimeSlotIds: preferredSlots.slice().sort((a, b) => a - b)
      }, !!canMakeAccount && makeAccount);
      onClose();
    }
  }, "Save")));
}

// SectionModal: add/edit a subject section: school year, Major/Minor, academic
// year level, semester, class type (Online or Laboratory), an optional FIXED
// day/period (the AI must schedule it exactly then), and an optional prerequisite.
function SectionModal({
  initial,
  allSections,
  subjectAreas,
  programs,
  onSave,
  onClose
}) {
  const [error, setError] = useState("");
  const [subjectCode, setSubjectCode] = useState(initial ? initial.subjectCode : "");
  const [subjectName, setSubjectName] = useState(initial ? initial.subjectName : "");
  const [sectionName, setSectionName] = useState(initial ? initial.sectionName : "");
  // The subject code and the section: one already in the data, or a new one typed after choosing "New subject…" / "New section…".
  const byName = (a, b) => a.localeCompare(b);
  const codeChoices = choicesOf((allSections || []).map(s => s.subjectCode), initial ? [initial.subjectCode] : []).sort(byName);
  const sectionChoices = choicesOf((allSections || []).map(s => s.sectionName), initial ? [initial.sectionName] : []).sort(byName);
  const [typingCode, setTypingCode] = useState(codeChoices.length === 0);
  const [typingSection, setTypingSection] = useState(sectionChoices.length === 0);
  // Lecture and lab units (2026-12-13): a lab unit is 3 hours a week and a lecture unit 1 (E.hoursOf); lab units make it a
  // laboratory class. A class saved before has no lab units: a laboratory class's units were all lab units (E.labUnitsOf).
  const [lectureUnits, setLectureUnits] = useState(initial ? initial.units - E.labUnitsOf(initial) : 3);
  const [labUnits, setLabUnits] = useState(initial ? E.labUnitsOf(initial) : 0);
  const lecN = Number(lectureUnits),
    labN = Number(labUnits);
  const unitsError = wholeNumberError(lectureUnits, 0, 10, "Lecture units") || wholeNumberError(labUnits, 0, 10, "Lab units") || (lecN + labN < 1 || lecN + labN > 10 ? "Lecture units and Lab units together must be 1 to 10." : "");
  // The subject area: one of the school's areas, or a new one typed after choosing "New subject area…".
  const areaChoices = choicesOf(subjectAreas || [], initial ? [initial.requiredSpecialization] : []);
  const [spec, setSpec] = useState(initial ? initial.requiredSpecialization : areaChoices[0] || "");
  const [typingArea, setTypingArea] = useState(areaChoices.length === 0);
  const [newArea, setNewArea] = useState("");
  const [enrolled, setEnrolled] = useState(initial ? initial.enrolledStudents : 35);
  const [yearLevel, setYearLevel] = useState(initial ? initial.yearLevel : 1);
  const [semester, setSemester] = useState(initial ? initial.semester : "1st Semester");
  const [prerequisiteCode, setPrerequisiteCode] = useState(initial ? initial.prerequisiteCode || "" : "");
  const [schoolYear, setSchoolYear] = useState(initial && initial.schoolYear ? initial.schoolYear : E.currentSchoolYear());
  const [category, setCategory] = useState(initial && initial.category ? initial.category : "Major");
  // Program (curriculum) this section belongs to. The list is the school's programs
  // (passed in as `programs`) plus this subject's own program if it is something else.
  const [program, setProgram] = useState(initial && initial.program ? initial.program : programs && programs[0] || "BSIT");
  const programOptions = choicesOf(programs && programs.length ? programs : ["BSIT", "BSCS", "BSIS"], initial && initial.program ? [initial.program] : []);
  // Fixed day/period is stored as ONE slot id; the form edits it as a day + a period.
  const allSlots = E.buildTimeSlots();
  const initialFixed = initial && initial.fixedSlotId != null ? allSlots.find(t => t.id === initial.fixedSlotId) : null;
  const [fixedDay, setFixedDay] = useState(initialFixed ? initialFixed.day : "");
  const [fixedPeriod, setFixedPeriod] = useState(initialFixed ? initialFixed.period : 1);
  // The class's codes on the school's platforms. Another class with the same code is said, not refused.
  const [codes, setCodes] = useState(Object.fromEntries(E.PLATFORMS.map(p => [p.key, initial && initial[p.key] || ""])));
  const sameCode = p => E.idNumberKey(codes[p.key]) ? (allSections || []).find(s => (!initial || s.id !== initial.id) && E.idNumberKey(s[p.key]) === E.idNumberKey(codes[p.key])) : null;
  // Year options: the standard list, plus this subject's own year if it's older/newer.
  const yearOptions = Array.from(new Set(E.schoolYearOptions().concat(initial && initial.schoolYear ? [initial.schoolYear] : [])));
  const uniqueSubjectCodes = Array.from(new Set((allSections || []).map(s => s.subjectCode).filter(code => !initial || code !== initial.subjectCode)));
  const subjectNames = choicesOf((allSections || []).map(s => s.subjectName).filter(Boolean), initial && initial.subjectName ? [initial.subjectName] : []);
  const nameOfCode = Object.fromEntries((allSections || []).map(s => [s.subjectCode, s.subjectName]));
  // A subject from the data brings its details from one of its classes, so its classes keep the same hours (all stay editable).
  function pickSubject(value) {
    if (value === "__new__") {
      setTypingCode(true);
      setSubjectCode("");
      setSubjectName("");
      return;
    }
    setTypingCode(false);
    setSubjectCode(value);
    const s = (allSections || []).find(x => x.subjectCode === value);
    if (!s) return;
    setSubjectName(s.subjectName);
    setLectureUnits(s.units - E.labUnitsOf(s));
    setLabUnits(E.labUnitsOf(s));
    setSpec(s.requiredSpecialization);
    setTypingArea(false);
    setCategory(s.category || "Major");
    setYearLevel(s.yearLevel);
    setSemester(s.semester);
    setPrerequisiteCode(s.prerequisiteCode || "");
    if (s.program) setProgram(s.program);
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: initial ? "Edit Subject" : "Add Subject",
    onClose: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "School Year"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: schoolYear,
    onChange: e => setSchoolYear(e.target.value)
  }, yearOptions.map(y => /*#__PURE__*/React.createElement("option", {
    key: y,
    value: y
  }, "SY ", y)))), /*#__PURE__*/React.createElement(Field, {
    label: "Category"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: category,
    onChange: e => setCategory(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: "Major"
  }, "Major"), /*#__PURE__*/React.createElement("option", {
    value: "Minor"
  }, "Minor (e.g. GE, PE, NSTP)")))), /*#__PURE__*/React.createElement(Field, {
    label: "Program"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: program,
    onChange: e => setProgram(e.target.value)
  }, programOptions.map(pr => /*#__PURE__*/React.createElement("option", {
    key: pr,
    value: pr
  }, pr)))), /*#__PURE__*/React.createElement(Field, {
    label: "Subject Code"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: typingCode ? "__new__" : subjectCode,
    onChange: e => pickSubject(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: "",
    disabled: true
  }, "Choose a subject\u2026"), codeChoices.map(c => /*#__PURE__*/React.createElement("option", {
    key: c,
    value: c
  }, c, nameOfCode[c] ? " — " + nameOfCode[c] : "")), /*#__PURE__*/React.createElement("option", {
    value: "__new__"
  }, "New subject\u2026"))), typingCode && /*#__PURE__*/React.createElement(Field, {
    label: "New subject code"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: subjectCode,
    onChange: e => setSubjectCode(e.target.value),
    placeholder: "IT101"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Subject Name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    list: "schedwise-subject-names",
    value: subjectName,
    onChange: e => setSubjectName(e.target.value),
    placeholder: "Introduction to Computing"
  }), /*#__PURE__*/React.createElement("datalist", {
    id: "schedwise-subject-names"
  }, subjectNames.map(n => /*#__PURE__*/React.createElement("option", {
    key: n,
    value: n
  })))), /*#__PURE__*/React.createElement(Field, {
    label: "Section Name"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: typingSection ? "__new__" : sectionName,
    onChange: e => {
      const v = e.target.value;
      setTypingSection(v === "__new__");
      setSectionName(v === "__new__" ? "" : v);
    }
  }, /*#__PURE__*/React.createElement("option", {
    value: "",
    disabled: true
  }, "Choose a section\u2026"), sectionChoices.map(n => /*#__PURE__*/React.createElement("option", {
    key: n,
    value: n
  }, n)), /*#__PURE__*/React.createElement("option", {
    value: "__new__"
  }, "New section\u2026"))), typingSection && /*#__PURE__*/React.createElement(Field, {
    label: "New section name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: sectionName,
    onChange: e => setSectionName(e.target.value),
    placeholder: "BSIT-2A"
  })), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Lecture units"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "0",
    max: "10",
    className: inputCls,
    value: lectureUnits,
    onChange: e => setLectureUnits(e.target.value)
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Lab units"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "0",
    max: "10",
    className: inputCls,
    value: labUnits,
    onChange: e => setLabUnits(e.target.value)
  }))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-3",
    "data-units-hint": true
  }, unitsError || countOf(E.hoursOf({
    units: lecN + labN,
    labUnits: labN
  }), "hour") + " a week in the teacher's load · " + (labN > 0 ? "Laboratory: needs a lab room" : "Online: no room needed"), !unitsError && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("br", null), "Meets: " + E.needsOf({
    units: lecN + labN,
    labUnits: labN
  }).map(n => countOf(n.halves / 2, "hour") + (n.kind === "lab" ? " lab" : " online lecture")).join(" + "))), /*#__PURE__*/React.createElement(Field, {
    label: "Subject area"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: typingArea ? "__new__" : spec,
    onChange: e => {
      if (e.target.value === "__new__") setTypingArea(true);else {
        setTypingArea(false);
        setSpec(e.target.value);
      }
    }
  }, areaChoices.map(s => /*#__PURE__*/React.createElement("option", {
    key: s,
    value: s
  }, s)), /*#__PURE__*/React.createElement("option", {
    value: "__new__"
  }, "New subject area\u2026"))), typingArea && /*#__PURE__*/React.createElement(Field, {
    label: "New subject area"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: newArea,
    onChange: e => setNewArea(e.target.value),
    placeholder: "e.g. Midwifery"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Enrolled Students"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    max: "300",
    className: inputCls,
    value: enrolled,
    onChange: e => setEnrolled(e.target.value)
  })), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Academic Year Level"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: yearLevel,
    onChange: e => setYearLevel(Number(e.target.value))
  }, /*#__PURE__*/React.createElement("option", {
    value: 1
  }, "1st Year"), /*#__PURE__*/React.createElement("option", {
    value: 2
  }, "2nd Year"), /*#__PURE__*/React.createElement("option", {
    value: 3
  }, "3rd Year"), /*#__PURE__*/React.createElement("option", {
    value: 4
  }, "4th Year"))), /*#__PURE__*/React.createElement(Field, {
    label: "Semester"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: semester,
    onChange: e => setSemester(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: "1st Semester"
  }, "1st Semester"), /*#__PURE__*/React.createElement("option", {
    value: "2nd Semester"
  }, "2nd Semester")))), /*#__PURE__*/React.createElement(Field, {
    label: "Fixed Day & Period (optional)"
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: fixedDay,
    onChange: e => setFixedDay(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "No fixed time"), E.DAYS.map(d => /*#__PURE__*/React.createElement("option", {
    key: d,
    value: d
  }, d))), /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: fixedPeriod,
    disabled: !fixedDay,
    onChange: e => setFixedPeriod(Number(e.target.value))
  }, allSlots.filter(t => t.day === "Mon").map(t => /*#__PURE__*/React.createElement("option", {
    key: t.period,
    value: t.period
  }, "P", t.period, " (", t.time, ")")))), category === "Minor" && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1.5"
  }, "If another department (e.g. General Education) sets this subject's time, enter it here. The AI will keep it there and schedule the majors around it.")), /*#__PURE__*/React.createElement(Field, {
    label: "Prerequisite Subject (optional)"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: prerequisiteCode,
    onChange: e => setPrerequisiteCode(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "None"), uniqueSubjectCodes.map(code => /*#__PURE__*/React.createElement("option", {
    key: code,
    value: code
  }, code)))), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3"
  }, E.PLATFORMS.map(p => /*#__PURE__*/React.createElement(Field, {
    key: p.key,
    label: p.header + " (optional)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: codes[p.key],
    onChange: e => setCodes({
      ...codes,
      [p.key]: e.target.value
    }),
    spellCheck: false,
    autoComplete: "off"
  })))), E.PLATFORMS.filter(sameCode).map(p => /*#__PURE__*/React.createElement("p", {
    key: p.key,
    className: "text-xs text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mb-2"
  }, nameOfClass(sameCode(p)), " has the same ", p.header, ". Check that this is meant.")), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    className: "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg mt-2",
    onClick: () => {
      const problem = !subjectCode.trim() ? "Choose the subject, or type a new subject code (for example IT101)." : !sectionName.trim() ? "Choose the section, or type a new section name (for example BSIT-2A)." : (allSections || []).some(s => (!initial || s.id !== initial.id) && sameText(s.subjectCode, subjectCode) && sameText(s.sectionName, sectionName)) ? subjectCode.trim() + " is already offered to section " + sectionName.trim() + "." : unitsError || wholeNumberError(enrolled, 1, 300, "Enrolled students") || E.PLATFORMS.map(p => E.checkCode(codes[p.key]) && p.header + ": " + E.checkCode(codes[p.key])).find(Boolean);
      // A typed subject area that matches an existing one (ignoring capitals) uses the existing spelling.
      const typed = newArea.trim().replace(/\s+/g, " ");
      const area = typingArea ? areaChoices.find(a => sameText(a, typed)) || typed : spec;
      const areaProblem = !area ? "Choose a subject area, or type a new one." : area.length > 120 ? "A subject area can be at most 120 characters." : "";
      if (problem || areaProblem) {
        setError(problem || areaProblem);
        return;
      }
      // A meeting must fit a day; a fixed time is the start of the first meeting.
      const meets = E.needsOf({
        units: lecN + labN,
        labUnits: labN
      });
      const fixed = fixedDay ? allSlots.find(t => t.day === fixedDay && t.period === fixedPeriod) : null;
      const long = meets.find(n => n.halves > E.HALVES);
      const lengthProblem = long ? "The " + long.kind + " is " + countOf(long.halves / 2, "hour") + ", longer than a school day (" + E.HALVES / 2 + " hours)." : fixed && !E.fits(E.startOfPeriod(fixed.id), meets[0].halves) ? "The " + meets[0].kind + " is " + countOf(meets[0].halves / 2, "hour") + ", so it cannot start at " + E.clockLabel(fixed.start) + ": it would end after 8:30 PM." : "";
      if (lengthProblem) {
        setError(lengthProblem);
        return;
      }
      // Start from the existing record, so fields this form does not edit are kept.
      onSave(E.withCodes({
        ...(initial || {}),
        id: initial ? initial.id : Date.now(),
        subjectCode: subjectCode.trim(),
        subjectName: subjectName.trim(),
        sectionName: sectionName.trim(),
        units: lecN + labN,
        labUnits: labN,
        requiredSpecialization: area,
        roomTypeRequired: labN > 0 ? "laboratory" : "online",
        enrolledStudents: Number(enrolled),
        yearLevel,
        semester,
        prerequisiteCode: prerequisiteCode || null,
        schoolYear,
        category,
        program,
        fixedSlotId: fixed ? fixed.id : null
      }, codes));
      onClose();
    }
  }, "Save"));
}

// RoomModal: add/edit a room. Since lecture classes are now held online, the
// only physical rooms the scheduler needs are laboratories, so every room
// is saved with type "laboratory".
function RoomModal({
  initial,
  allRooms,
  onSave,
  onClose
}) {
  const [error, setError] = useState("");
  const [name, setName] = useState(initial ? initial.name : "");
  const type = "laboratory";
  const [capacity, setCapacity] = useState(initial ? initial.capacity : 40);
  return /*#__PURE__*/React.createElement(Modal, {
    title: initial ? "Edit Room" : "Add Room",
    onClose: onClose
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Room Name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: name,
    onChange: e => setName(e.target.value),
    placeholder: "Room 305"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Capacity"
  }, /*#__PURE__*/React.createElement("input", {
    type: "number",
    min: "1",
    max: "300",
    className: inputCls,
    value: capacity,
    onChange: e => setCapacity(e.target.value)
  })), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    className: "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg mt-2",
    onClick: () => {
      const problem = !name.trim() ? "Enter the room name." : (allRooms || []).some(r => (!initial || r.id !== initial.id) && sameText(r.name, name)) ? "There is already a room called \"" + name.trim() + "\"." : wholeNumberError(capacity, 1, 300, "Capacity");
      if (problem) {
        setError(problem);
        return;
      }
      onSave({
        id: initial ? initial.id : Date.now(),
        name: name.trim(),
        type,
        capacity: Number(capacity)
      });
      onClose();
    }
  }, "Save"));
}

// AssignmentModal: manual edit of ONE scheduled class after generation.
// The dropdowns only offer qualified faculty and valid rooms for that section,
// so an admin can't accidentally assign an unqualified teacher; one with no room for it (over their maximum hours with
// it) can't be chosen either, except the class's own teacher (a new status may leave them over).
// Each meeting (lecture, lab) has its own time; a fixed time pins the first. "Remove" unschedules the class (-1).
// busy (a Dean's or Program Chair's): other departments' classes, whose teacher and laboratory cannot be taken at their time.
// "AI suggestions": the three best teachers for the times chosen (E.suggestTeachers, the GA's rules); the Faculty list is in
// the same order, with what stops each one. genes: the schedule's classes.
// ClassDetailsModal: what a click on a class (Class Schedules) shows, to everyone: subject, section, teacher, room, when it
// meets and its platform codes. canChange (may edit, not locked): a button that opens AssignmentModal (onChange). A Faculty
// Member is told whom to ask instead.
function ClassDetailsModal({
  section,
  gene,
  faculty,
  roomById,
  canChange,
  onChange,
  isFaculty,
  onClose
}) {
  const meetings = shownMeetings(section, gene).sort((a, b) => a.start - b.start),
    room = roomById[gene.roomId];
  const row = (label, value) => /*#__PURE__*/React.createElement("div", {
    className: "flex gap-4 py-2.5 border-b border-slate-100 last:border-0"
  }, /*#__PURE__*/React.createElement("dt", {
    className: "w-28 shrink-0 text-slate-500"
  }, label), /*#__PURE__*/React.createElement("dd", {
    className: "min-w-0 text-slate-900 font-medium"
  }, value));
  return /*#__PURE__*/React.createElement(Modal, {
    title: nameOfClass(section),
    onClose: onClose
  }, /*#__PURE__*/React.createElement("dl", {
    className: "text-sm"
  }, row("Subject", section.subjectName), row("Section", section.sectionName + (section.program ? " (" + section.program + ", " + yearLabel(section.yearLevel) + ")" : "")), row("Teacher", faculty ? faculty.name : "No teacher yet"), row("Room", roomLabel(gene.roomId, roomById) + (room ? " · " + section.enrolledStudents + "/" + room.capacity + " seats" : "")), row("When", meetings.length ? meetings.map((m, k) => /*#__PURE__*/React.createElement("div", {
    key: k
  }, (m.label ? m.label + ": " : "") + m.at.label)) : "Not scheduled yet"), E.codesOf(section).length > 0 && row("Class codes", /*#__PURE__*/React.createElement(ClassCodes, {
    section: section
  }))), canChange ? /*#__PURE__*/React.createElement("div", {
    className: "mt-5 flex flex-wrap justify-end gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm font-medium px-4 py-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
  }, "Close"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onChange,
    className: "text-sm font-medium px-4 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0b1d4a]"
  }, "Change time, room or teacher\u2026")) : isFaculty && /*#__PURE__*/React.createElement("p", {
    className: "mt-4 text-xs text-slate-500"
  }, "Something wrong with this class? Tell your Dean or Program Chair."));
}
function AssignmentModal({
  assignment,
  faculty,
  rooms,
  sections,
  genes,
  busy,
  onSave,
  onDelete,
  onClose
}) {
  const sec = sections[assignment.index],
    was = assignment.gene;
  const validRoomIds = E.validRooms(rooms, sec);
  const needs = E.needsOf(sec),
    two = needs.length > 1;
  const [facultyId, setFacultyId] = useState(was.facultyId);
  const [roomId, setRoomId] = useState(E.isOnline(sec) ? E.ONLINE_ROOM_ID : was.roomId);
  // The start of each meeting: slotId is the lab's (or the only meeting's), lectureSlotId the lecture's when there are both.
  const [slotId, setSlotId] = useState(was.slotId);
  const [lectureSlotId, setLectureSlotId] = useState(was.lectureSlotId == null ? -1 : was.lectureSlotId);
  const [error, setError] = useState("");
  const times = two ? {
    slotId,
    lectureSlotId
  } : {
    slotId
  };
  const meetings = needs.map((n, k) => {
    const lecture = two && k === 0;
    return {
      kind: n.kind,
      halves: n.halves,
      online: lecture || E.isOnline(sec),
      pinned: k === 0 && sec.fixedSlotId != null,
      start: lecture ? lectureSlotId : slotId,
      set: lecture ? setLectureSlotId : setSlotId,
      label: two ? lecture ? "Lecture time (online)" : "Lab time" : "Time Slot"
    };
  });
  const roomOf = m => m.online ? E.ONLINE_ROOM_ID : roomId;
  // What another department holds at a time: "" (nothing), the teacher, or the laboratory.
  const takenAt = (start, m) => {
    const then = (busy || []).filter(b => E.overlaps(start, m.halves, b.slotId, b.halves));
    return then.some(b => b.facultyId === facultyId) ? "teaches for another department" : roomOf(m) >= 0 && then.some(b => b.roomId === roomOf(m)) ? "laboratory used by another department" : "";
  };
  const sameAsBefore = facultyId === was.facultyId && roomId === was.roomId && slotId === was.slotId && lectureSlotId === (was.lectureSlotId == null ? -1 : was.lectureSlotId);
  const when = E.timeText(sec, {
    facultyId: 0,
    roomId: 0,
    ...times
  });
  const ranked = E.suggestTeachers(faculty, sections, genes || [], assignment.index, times, busy),
    top = ranked.filter(s => s.ok).slice(0, 3);
  const nameOf = id => (faculty.find(f => f.id === id) || {}).name,
    lower = s => s[0].toLowerCase() + s.slice(1);
  const teacher = faculty.find(f => f.id === facultyId);
  const everyStart = Array.from({
    length: E.DAYS.length * E.HALVES
  }, (_, t) => t);
  function save() {
    if (!sameAsBefore) {
      if (meetings.some(m => !m.pinned && !E.fits(m.start, m.halves))) {
        setError("Choose a time for each meeting.");
        return;
      }
      if (two && E.overlaps(meetings[0].start, meetings[0].halves, meetings[1].start, meetings[1].halves)) {
        setError("The lecture and the lab overlap. Choose another time.");
        return;
      }
      const taken = meetings.map(m => takenAt(m.start, m)).find(Boolean);
      if (taken) {
        setError(taken.startsWith("teaches") ? "This teacher teaches for another department at that time. Choose another time or teacher." : "Another department uses this laboratory at that time. Choose another time or laboratory.");
        return;
      }
    }
    onSave(assignment.index, {
      facultyId,
      roomId,
      ...times
    });
    onClose();
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Edit Assignment — " + sec.subjectCode + " " + sec.sectionName,
    onClose: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "mb-3 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2.5"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold text-slate-700 mb-1"
  }, "AI suggestions", when ? " for " + when : ""), top.length ? top.map(s => /*#__PURE__*/React.createElement("button", {
    key: s.id,
    type: "button",
    onClick: () => setFacultyId(s.id),
    "aria-pressed": s.id === facultyId,
    className: "block w-full text-left rounded-md px-2 py-1.5 " + (s.id === facultyId ? "bg-amber-100" : "hover:bg-amber-100/70")
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-sm font-medium text-slate-900"
  }, nameOf(s.id)), /*#__PURE__*/React.createElement("span", {
    className: "block text-xs text-slate-600"
  }, s.reason))) : /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-600"
  }, "No qualified teacher is free at this time within their maximum hours. Try another time.")), /*#__PURE__*/React.createElement(Field, {
    label: "Faculty"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: facultyId,
    onChange: e => setFacultyId(Number(e.target.value))
  }, ranked.length === 0 && /*#__PURE__*/React.createElement("option", {
    value: -1
  }, "No qualified faculty available"), ranked.map(s => /*#__PURE__*/React.createElement("option", {
    key: s.id,
    value: s.id,
    disabled: s.over && s.id !== was.facultyId
  }, nameOf(s.id), s.over ? " — over the maximum" : s.problem ? " — " + lower(s.problem) : "")))), /*#__PURE__*/React.createElement(Field, {
    label: "Room"
  }, E.isOnline(sec) ? /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50"
  }, "Online class \u2014 no room needed") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: roomId,
    onChange: e => setRoomId(Number(e.target.value))
  }, validRoomIds.length === 0 && /*#__PURE__*/React.createElement("option", {
    value: -1
  }, "No valid room available"), rooms.filter(r => validRoomIds.includes(r.id)).map(r => /*#__PURE__*/React.createElement("option", {
    key: r.id,
    value: r.id
  }, r.name, " (", r.capacity, " seats)"))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, "This class has ", countOf(sec.enrolledStudents, "student"), ": only laboratories with at least as many seats are listed.", two && " The lecture is online."))), meetings.map(m => /*#__PURE__*/React.createElement(Field, {
    key: m.kind,
    label: m.label
  }, m.pinned ? /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50"
  }, "\uD83D\uDCCC Fixed: ", E.timeOf(E.startOfPeriod(sec.fixedSlotId), m.halves).label, " \u2014 change it in Subjects") : /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: m.start,
    onChange: e => m.set(Number(e.target.value))
  }, !E.fits(m.start, m.halves) && /*#__PURE__*/React.createElement("option", {
    value: m.start
  }, "Choose a time\u2026"), everyStart.filter(t => E.fits(t, m.halves)).map(t => {
    const blocked = teacher && E.blockedAt({
        unavailableSlotIds: teacher.unavailableSlotIds
      }, t, m.halves),
      taken = takenAt(t, m);
    return /*#__PURE__*/React.createElement("option", {
      key: t,
      value: t,
      disabled: !!taken && t !== m.start
    }, E.timeOf(t, m.halves).label, blocked ? " — teacher unavailable" : taken ? " — " + taken : "");
  })))), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 mt-2"
  }, /*#__PURE__*/React.createElement("button", {
    className: "flex-1 bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg",
    onClick: save
  }, "Save Changes"), /*#__PURE__*/React.createElement("button", {
    className: "px-4 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium text-sm py-2.5 rounded-lg",
    onClick: () => {
      onDelete(assignment.index);
      onClose();
    }
  }, "Remove")));
}

// ChangePreviewModal: what an update would change, before anything is changed (the schedule is locked, or it is a Department
// Chair's update that cannot place every class). `changes` is what Apply makes, exactly; `unplaced` ([{ index, why }]) the
// classes that could not be placed without moving another one. department: a chair's, whose classes these are.
function ChangePreviewModal({
  changes,
  unplaced,
  reasons,
  sections,
  tables,
  locked,
  department,
  statusChange,
  onApply,
  onClose
}) {
  const n = changes.length,
    rest = sections.length - n;
  return /*#__PURE__*/React.createElement(Modal, {
    title: locked ? "Changes to the locked schedule" : "Changes to the schedule",
    onClose: onClose,
    wide: true
  }, statusChange && /*#__PURE__*/React.createElement("div", {
    className: "bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-4 py-3 text-sm mb-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "font-semibold"
  }, "Employment status and schedule will save together"), /*#__PURE__*/React.createElement("p", {
    className: "mt-1"
  }, statusChange.name, ": ", statusChange.from, " to ", statusChange.to, ". Their current assigned load is ", statusChange.currentHours, " hours; the new maximum is ", statusChange.maximum, " hours. The proposed load is ", statusChange.remainingHours, " hours. Review the changes below. If the repair leaves an overload, an unplaced class, or any schedule conflict, the status will stay unchanged.")), reasons.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700 mb-3"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, "Because:"), " ", reasons.length === 1 ? reasons[0] : /*#__PURE__*/React.createElement("ul", {
    className: "list-disc pl-5 mt-1 space-y-0.5"
  }, reasons.map((r, k) => /*#__PURE__*/React.createElement("li", {
    key: k
  }, r)))), n > 0 && /*#__PURE__*/React.createElement("ul", {
    className: "border border-slate-200 rounded-xl divide-y divide-slate-100 mb-3"
  }, changes.map(c => {
    const [from, to] = changeTexts(c, sections[c.index], tables);
    return /*#__PURE__*/React.createElement("li", {
      key: c.index,
      "data-class": sections[c.index].id,
      className: "px-4 py-2.5 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-x-4 gap-y-0.5"
    }, /*#__PURE__*/React.createElement("span", {
      className: "font-medium text-slate-900 whitespace-nowrap"
    }, nameOfClass(sections[c.index])), /*#__PURE__*/React.createElement("span", {
      className: "text-xs text-slate-600 sm:text-right"
    }, from, " ", /*#__PURE__*/React.createElement("span", {
      className: "text-slate-400"
    }, "\u2192"), " ", /*#__PURE__*/React.createElement("span", {
      className: "font-medium text-slate-900"
    }, to)));
  })), unplaced.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "bg-orange-50 border border-orange-200 text-orange-900 rounded-xl px-4 py-3 text-sm mb-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "font-semibold mb-1"
  }, countOf(unplaced.length, "class", "classes") + " cannot be placed without moving another one:"), /*#__PURE__*/React.createElement("ul", {
    className: "space-y-1"
  }, unplaced.map(u => /*#__PURE__*/React.createElement("li", {
    key: u.index
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, nameOfClass(sections[u.index])), ": ", u.why))), department && /*#__PURE__*/React.createElement("p", {
    className: "mt-2"
  }, "Only a Super Admin can move other departments' classes.")), /*#__PURE__*/React.createElement("p", {
    className: "text-sm font-medium text-slate-900 mb-4"
  }, n > 0 ? countOf(n, "class", "classes") + (n === 1 ? " changes. " : " change. ") + rest + (department ? " of " + department : "") + (rest === 1 ? " does" : " do") + " not change." + (department ? " No other department's class changes." : "") : "Nothing is changed."), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 justify-end"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onClose,
    className: "border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-4 py-2 rounded-lg"
  }, n > 0 ? "Cancel" : "Close"), n > 0 && /*#__PURE__*/React.createElement("button", {
    onClick: onApply,
    disabled: !!(statusChange && statusChange.blocked),
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-5 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
  }, statusChange ? "Apply status and schedule changes" : "Apply")));
}

// GiveClassesModal: the classes E.giveClasses would give a teacher, before anything is changed. Each line can be unticked
// (`off` holds the unticked ones); the numbers follow, and no other line is added.
function GiveClassesModal({
  teacher,
  give,
  off,
  onToggle,
  sections,
  result,
  locked,
  held,
  tables,
  onApply,
  onClose
}) {
  const chosen = give.picks.filter(p => !off.includes(p.index)),
    n = chosen.length,
    rest = sections.length - n;
  // A shared teacher (a Dean's or Program Chair's list) has hours in other departments too: they count against the maximum.
  const elsewhere = teacher.unitsElsewhere || 0,
    load = give.load + elsewhere,
    max = teacher.shared ? teacher.maxUnits : give.max;
  const total = load + chosen.reduce((t, p) => t + E.hoursOf(sections[p.index]), 0);
  const left = {}; // what each giving teacher has left, line by line
  const fromText = p => {
    const giver = tables.facultyById[p.from.facultyId];
    if (p.why === "noTeacher") return p.from.isNew ? "was waiting to be placed" : "nobody could teach it until now";
    if (!giver) return "its teacher is no longer in the list";
    const before = giver.id in left ? left[giver.id] : assignedUnits(giver, sections, result);
    if (off.includes(p.index)) return "from " + giver.name + (p.why === "over" ? ", who is over their maximum" : "");
    left[giver.id] = before - E.hoursOf(sections[p.index]);
    return "from " + giver.name + (p.why === "over" ? ", over their maximum of " + giver.maxUnits : "") + " (" + before + " → " + left[giver.id] + ")";
  };
  const areas = teacher.specializations.join(", ");
  const none = {
    area: "No other class needs their subject areas (" + areas + ").",
    full: teacher.name + " teaches " + load + " of at most " + max + " hours, so there is no room for another class.",
    time: teacher.name + " is not free at the time of any class in their subject areas (already teaching, unavailable, or outside their teaching time).",
    even: "The loads are about even already: nobody who teaches these subjects carries enough more than " + teacher.name + " to give a class away.",
    locked: (locked ? "The schedule is approved and locked" : "Some departments have approved their classes") + ", so a class keeps its teacher. Only a class without a teacher, or whose teacher has left the list, can be given, and none of those fits " + teacher.name + " now."
  }[give.none];
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Give classes to " + teacher.name,
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700"
  }, areas, " \xB7 maximum ", max, " hours \xB7 now ", load, elsewhere > 0 ? " (" + elsewhere + " for other departments)" : ""), none ? /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 bg-slate-100 rounded-lg px-4 py-3 my-4"
  }, none) : /*#__PURE__*/React.createElement(React.Fragment, null, !locked && !held && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-3"
  }, "Fair share: about ", countOf(give.target + elsewhere, "hour"), ", like the others who teach these subjects"), /*#__PURE__*/React.createElement("ul", {
    className: "border border-slate-200 rounded-xl divide-y divide-slate-100 mb-2"
  }, give.picks.map(p => /*#__PURE__*/React.createElement("li", {
    key: p.index,
    "data-class": sections[p.index].id
  }, /*#__PURE__*/React.createElement("label", {
    className: "px-4 py-2.5 text-sm grid grid-cols-[auto_1fr] sm:grid-cols-[auto_11rem_11rem_1fr] gap-x-3 gap-y-0.5 items-center cursor-pointer hover:bg-slate-50"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "accent-amber-500",
    checked: !off.includes(p.index),
    onChange: () => onToggle(p.index)
  }), /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, nameOfClass(sections[p.index])), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-600 col-start-2 sm:col-start-auto"
  }, E.timeText(sections[p.index], p.to), " \xB7 ", roomLabel(p.to.roomId, tables.roomById)), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-600 col-start-2 sm:col-start-auto"
  }, fromText(p)))))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-3"
  }, locked || held ? (locked ? "The schedule is approved" : "Some departments have approved") + ", so only classes that nobody teaches, or whose teacher has left the list, can be given: a class keeps a teacher who can keep it." : "First classes that nobody teaches, then those of teachers over their maximum, then those of the busiest, until the loads are about even.", " ", "A class that somebody teaches keeps its day, time and room. Untick a line to leave that class as it is."), /*#__PURE__*/React.createElement("p", {
    className: "text-sm font-medium text-slate-900 mb-1"
  }, teacher.name, ": ", load, " \u2192 ", total, " hours. ", countOf(n, "class", "classes"), " ", n === 1 ? "goes" : "go", " to ", teacher.name, ". ", rest, " ", rest === 1 ? "does" : "do", " not change."), locked && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "The schedule stays approved and locked.")), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 justify-end mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onClose,
    className: "border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-4 py-2 rounded-lg"
  }, none ? "Close" : "Cancel"), !none && /*#__PURE__*/React.createElement("button", {
    onClick: onApply,
    disabled: n === 0,
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-5 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
  }, "Apply")));
}

// ClassCodesModal ("Class codes…", Super Admin and Chair): the platform codes of many classes at once. A list of the
// classes is downloaded, filled in Excel and chosen again. It is checked against the classes as they are now (again when
// somebody else's save changes them while this is open), and nothing changes until Apply, which makes exactly the changes shown.
function ClassCodesModal({
  sections,
  onDownload,
  onApply,
  onClose
}) {
  const both = sections.filter(s => E.codesOf(s).length === E.PLATFORMS.length).length,
    lacking = sections.length - both;
  const [onlyLacking, setOnlyLacking] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null); // { ok, text } after a download
  const [file, setFile] = useState(null); // the chosen file: { name, error }, or { name, book } as readWorkbookFile read it
  const check = useMemo(() => file && file.book ? SchedImport.parseCodes(file.book.sheets, sections, file.book) : null, [file, sections]);
  async function download() {
    setMessage(null);
    setBusy("Preparing the list…");
    try {
      await onDownload(onlyLacking && lacking > 0);
      setMessage({
        ok: true,
        text: "Downloaded the list."
      });
    } catch (e) {
      setMessage({
        ok: false,
        text: e.message
      });
    }
    setBusy("");
  }
  async function onPick(e) {
    const picked = e.target.files && e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again after fixing it
    if (!picked) return;
    setMessage(null);
    setFile(null);
    setBusy("Reading and checking " + picked.name + "…");
    try {
      setFile({
        name: picked.name,
        book: await readWorkbookFile(picked, SchedImport.codesSheet)
      });
    } catch (err) {
      setFile({
        name: picked.name,
        error: err.message
      });
    }
    setBusy("");
  }
  const btn = "border border-slate-200 hover:border-amber-400 hover:bg-amber-50 rounded-lg px-3 py-2 text-sm font-medium text-slate-800";
  const c = check && check.counts,
    n = check ? check.changes.length : 0;
  const listed = items => items.map(it => ({
    sheet: SchedImport.CODES_SHEET,
    ...(typeof it === "string" ? {
      message: it
    } : it)
  }));
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Class codes",
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-1"
  }, "The codes of each class on ", E.PLATFORMS.map(p => p.label).join(" and "), ". A class's teacher reads them on the Overview and in My Schedule."), /*#__PURE__*/React.createElement("p", {
    className: "text-sm font-medium text-slate-900 mb-4"
  }, both, " of ", countOf(sections.length, "class", "classes"), " ", both === 1 ? "has" : "have", " both codes.", lacking > 0 && " " + lacking + (lacking === 1 ? " has" : " have") + " one or none."), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-x-4 gap-y-2 mb-3"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: btn + " disabled:opacity-50",
    disabled: !!busy,
    onClick: download
  }, "Download list (.xlsx)"), lacking > 0 && /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-700"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "accent-amber-500",
    checked: onlyLacking,
    onChange: e => setOnlyLacking(e.target.checked)
  }), "only classes without both codes")), /*#__PURE__*/React.createElement("label", {
    className: btn + " inline-block cursor-pointer focus-within:border-amber-400 focus-within:bg-amber-50" + (busy ? " opacity-50 pointer-events-none" : "")
  }, "Choose filled list (.xlsx)\u2026", /*#__PURE__*/React.createElement("input", {
    type: "file",
    accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    onChange: onPick,
    disabled: !!busy,
    className: "sr-only",
    "aria-label": "Choose a filled list of class codes"
  })), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-2"
  }, "It is checked first; nothing changes until you press Apply. An empty cell leaves that code as it is. To remove a code, edit the subject (Subjects)."), /*#__PURE__*/React.createElement("div", {
    className: "mt-4 space-y-2"
  }, busy && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm text-slate-600"
  }, busy), message && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm rounded-lg px-3 py-2 " + (message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, message.text), file && file.error && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    className: "text-sm rounded-lg px-3 py-2 bg-rose-50 text-rose-800"
  }, file.name, ": ", file.error), check && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm font-medium break-words " + (check.ok ? "text-slate-900" : "text-rose-700")
  }, file.name, ": ", check.ok ? c.added + " new · " + c.changed + " changed · " + c.same + " as they were" : "✗ fix the errors in the file, save it, and choose it again. Nothing was changed."), check.ok && n === 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700"
  }, "There is nothing to change: ", c.same > 0 ? "every code in the list is here already." : "the list has no codes in it."), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Errors",
    items: listed(check.errors),
    tone: "error",
    open: true
  }), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Warnings",
    items: listed(check.warnings),
    tone: "warning",
    open: true
  }), n > 0 && /*#__PURE__*/React.createElement("ul", {
    tabIndex: 0,
    "aria-label": "What changes",
    className: "border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto"
  }, check.changes.map(x => /*#__PURE__*/React.createElement("li", {
    key: x.id + x.key,
    "data-change": x.id,
    className: "px-4 py-2 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-x-4 gap-y-0.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, x.name), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-600 break-all"
  }, x.label, " ", x.from ? /*#__PURE__*/React.createElement("span", {
    className: "font-mono"
  }, x.from) : /*#__PURE__*/React.createElement("span", {
    className: "text-slate-400"
  }, "none"), " ", /*#__PURE__*/React.createElement("span", {
    className: "text-slate-400"
  }, "\u2192"), " ", /*#__PURE__*/React.createElement("span", {
    className: "font-mono font-medium text-slate-900"
  }, x.to))))), check.ok && c.missing > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, countOf(c.missing, "class is", "classes are"), " not in the list and ", c.missing === 1 ? "stays" : "stay", " as ", c.missing === 1 ? "it is" : "they are", "."))), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 justify-end mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-4 py-2 rounded-lg"
  }, check ? "Cancel" : "Close"), check && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onApply(check.changes, file.name),
    disabled: n === 0,
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-5 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
  }, "Apply")));
}

// FacultyProfileModal: read-only profile card (status, specializations,
// preferred days, unavailable times, and current load from the live schedule).
// actions (optional, from the Faculty page and search): { onSchedule, onGive, onEdit, onDelete }; each closes the pop-up first.
// Edit and Delete are not offered for a shared teacher (only the Super Admin changes them).
function FacultyProfileModal({
  faculty,
  sections,
  result,
  slotById,
  actions,
  onClose
}) {
  const units = assignedUnits(faculty, sections, result);
  const loadPct = faculty.maxUnits > 0 ? Math.round(units / faculty.maxUnits * 100) : 0; // guard: a maximum of 0 would show NaN%
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Faculty Profile",
    onClose: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-3 mb-4"
  }, /*#__PURE__*/React.createElement("div", {
    className: "w-12 h-12 rounded-full bg-amber-400 flex items-center justify-center text-[#0b1d4a] font-semibold text-lg shrink-0"
  }, initials(faculty.name)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "font-semibold text-slate-900"
  }, faculty.name), faculty.shared && /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400"
  }, "Also teaches for other departments", actions ? ": you can give them classes, and only a Super Admin changes them" : ""))), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-3 text-sm mb-3"
  }, !faculty.shared && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-0.5"
  }, "ID Number"), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-800"
  }, faculty.idNumber || "—")), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-0.5"
  }, "Employment Status"), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-800"
  }, faculty.employmentStatus || "—"))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-0.5"
  }, "Max Hours"), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-800"
  }, faculty.maxUnits)), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-0.5"
  }, "Current Load"), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-800"
  }, units, " hours (", loadPct, "%)", faculty.unitsElsewhere > 0 && /*#__PURE__*/React.createElement("span", {
    className: "block text-xs font-normal text-slate-500"
  }, faculty.unitsElsewhere, " of them for other departments")))), /*#__PURE__*/React.createElement("div", {
    className: "mb-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-1"
  }, "Specializations"), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-1.5"
  }, faculty.specializations.map(s => /*#__PURE__*/React.createElement("span", {
    key: s,
    className: "text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded-full font-medium"
  }, s)))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-1"
  }, "Preferred Days"), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-1.5"
  }, faculty.preferredDays.map(d => /*#__PURE__*/React.createElement("span", {
    key: d,
    className: "text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-full font-medium"
  }, d)))), /*#__PURE__*/React.createElement("div", {
    className: "mt-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-1"
  }, "Teaching Time"), /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700"
  }, describeTeachingTime(faculty.teachingTimes))), /*#__PURE__*/React.createElement("div", {
    className: "mt-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-1"
  }, "Unavailable Times"), /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700"
  }, (faculty.unavailableSlotIds || []).length ? describeSlots(faculty.unavailableSlotIds, slotById) : "None")), /*#__PURE__*/React.createElement("div", {
    className: "mt-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-1"
  }, "Preferred Time Slots"), /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700"
  }, (faculty.preferredTimeSlotIds || []).length ? describeSlots(faculty.preferredTimeSlotIds, slotById) : "None")), actions && /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-2 mt-5 pt-4 border-t border-slate-100"
  }, [[actions.onSchedule, IconCalendar, "See schedule"], [actions.onGive, IconCalendarPlus, "Give classes"], [!faculty.shared && actions.onEdit, IconEdit, "Edit"], [!faculty.shared && actions.onDelete, IconTrash, "Delete"]].filter(a => a[0]).map(([fn, Ic, label]) => /*#__PURE__*/React.createElement("button", {
    key: label,
    type: "button",
    onClick: () => {
      onClose();
      fn(faculty);
    },
    className: "flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 " + (label === "Delete" ? "text-rose-700" : "text-slate-700")
  }, /*#__PURE__*/React.createElement(Ic, {
    size: 15
  }), " ", label))));
}

// ---------------------------------------------------------------------
// SlotPicker — the Faculty form's weekly day-and-period picker of the times a teacher can't teach.
// Shows Mon–Sat × periods (plus a greyed-out Sunday column, since no
// classes run on Sunday). Each cell can show:
//   • rose  "Can't teach" — selected (click to toggle)
//   • a blue subject code — the teacher currently has a class at that time
// Clicking a day's name selects/clears that whole day.
// ---------------------------------------------------------------------
function SlotPicker({
  timeSlots,
  selected,
  onToggle,
  onToggleDay,
  classSlots,
  selectedLabel = "Can't teach",
  tone = "rose"
}) {
  const selLabel = selectedLabel;
  const classesBySlot = classSlots || {};
  const selectedLook = tone === "blue" ? "bg-blue-700 border-blue-700 text-white cursor-pointer" : "bg-rose-600 border-rose-600 text-white cursor-pointer";
  const selectedLegend = tone === "blue" ? "bg-blue-700" : "bg-rose-600";
  const periods = Array.from({
    length: E.PERIODS
  }, (_, i) => i + 1);
  // slotAt["Fri"][4] -> the slot object for Friday period 4
  const slotAt = {};
  timeSlots.forEach(t => {
    (slotAt[t.day] = slotAt[t.day] || {})[t.period] = t;
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "text-xs border-collapse w-full min-w-[560px]"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    className: "p-1.5 text-slate-400 font-medium text-left w-24"
  }, "Period"), E.CALENDAR_DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d,
    className: "p-1.5 font-medium"
  }, d === "Sun" ? /*#__PURE__*/React.createElement("span", {
    className: "text-slate-400"
  }, "Sun") : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onToggleDay(d),
    title: "Select / clear all of " + d,
    className: "text-slate-600 hover:text-blue-800 underline decoration-dotted"
  }, d))))), /*#__PURE__*/React.createElement("tbody", null, periods.map(p => {
    const anySlot = slotAt["Mon"][p];
    const time = anySlot ? anySlot.time : "";
    return /*#__PURE__*/React.createElement("tr", {
      key: p
    }, /*#__PURE__*/React.createElement("td", {
      className: "p-1.5 text-slate-500 whitespace-nowrap"
    }, /*#__PURE__*/React.createElement("span", {
      className: "font-semibold"
    }, "P", p), " ", /*#__PURE__*/React.createElement("span", {
      className: "text-slate-400"
    }, time)), E.CALENDAR_DAYS.map(d => {
      if (d === "Sun") return /*#__PURE__*/React.createElement("td", {
        key: d,
        className: "p-0.5"
      }, /*#__PURE__*/React.createElement("div", {
        className: "h-10 rounded bg-slate-100",
        title: "No classes on Sunday"
      }));
      const t = slotAt[d][p];
      const isSel = selected.includes(t.id);
      const cls = classesBySlot[t.id];
      const look = isSel ? selectedLook : "bg-white border-slate-200 hover:bg-slate-50 cursor-pointer";
      return /*#__PURE__*/React.createElement("td", {
        key: d,
        className: "p-0.5"
      }, /*#__PURE__*/React.createElement("button", {
        type: "button",
        onClick: () => onToggle(t.id),
        className: "w-full h-10 rounded border text-[11px] leading-tight font-medium " + look,
        "aria-label": t.label + (isSel ? " " + selLabel : "")
      }, isSel ? selLabel : "", cls && /*#__PURE__*/React.createElement("div", {
        className: isSel ? "text-white" : "text-blue-800"
      }, cls.join(", "))));
    }));
  }))), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-3 mt-2 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1"
  }, /*#__PURE__*/React.createElement("span", {
    className: "w-3 h-3 rounded inline-block " + selectedLegend
  }), " ", selLabel), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1"
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-blue-800 font-semibold"
  }, "IT101"), " Current class")));
}

// validateCurriculumSequence(sections)
// Checks prerequisites: a subject's prerequisite must be offered in an
// EARLIER term. Terms are turned into a single number so they can be
// compared: order = yearLevel × 2 + (0 for 1st sem, 1 for 2nd sem).
// e.g. Year 2 1st Sem = 4, Year 2 2nd Sem = 5, Year 3 1st Sem = 6.
function validateCurriculumSequence(sections) {
  // Flags cases where a subject's declared prerequisite is not actually scheduled
  // in an earlier year level + semester than the subject that depends on it.
  const bySubjectCode = {};
  sections.forEach(s => {
    bySubjectCode[s.subjectCode] = s;
  });
  const order = s => s.yearLevel * 2 + (s.semester === "2nd Semester" ? 1 : 0);
  const issues = [];
  sections.forEach(s => {
    if (!s.prerequisiteCode) return;
    const prereq = bySubjectCode[s.prerequisiteCode];
    if (!prereq) {
      issues.push({
        section: s,
        text: s.subjectCode + " (" + s.sectionName + ") requires prerequisite " + s.prerequisiteCode + ", which is not in the curriculum."
      });
    } else if (order(prereq) >= order(s)) {
      issues.push({
        section: s,
        text: s.subjectCode + " (Year " + s.yearLevel + ", " + s.semester + ") lists " + prereq.subjectCode + " as a prerequisite, but it is scheduled in Year " + prereq.yearLevel + ", " + prereq.semester + " — not earlier."
      });
    }
  });
  return issues;
}

// CSVImportModal: bulk-add faculty, subjects, or rooms by pasting CSV text.
// Columns are matched by header NAME (not position), so column order doesn't
// matter. Multi-value fields use semicolons, e.g. "Programming;Databases".
function CSVImportModal({
  kind,
  faculty,
  onImportFaculty,
  onImportSections,
  onImportRooms,
  onClose
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const templates = {
    faculty: "name,idNumber,specializations,preferredDays,employmentStatus\nJuan Dela Cruz,2023-0145,\"Programming;Databases\",\"Mon;Wed;Fri\",Full-time",
    subjects: "program,schoolYear,category,subjectCode,subjectName,sectionName,lectureUnits,labUnits,requiredSpecialization,enrolledStudents,yearLevel,semester,fixedDay,fixedPeriod,orangeAppsCode,classInCode\nBSIT," + E.currentSchoolYear() + ",Major,IT103,Web Systems,BSIT-2A,2,1,Web Development,35,2,1st Semester,,,10000001,200000001\nBSIT," + E.currentSchoolYear() + ",Minor,NSTP1,National Service Training Program 1,BSIT-1A,3,0,General Education,40,1,1st Semester,Sat,1",
    rooms: "name,capacity\nLab 210,40"
  };
  function handleImport() {
    try {
      const {
        headers,
        rows
      } = parseCSV(text);
      if (rows.length === 0) {
        setError("No data rows found.");
        return;
      }
      // Find a column by its header name, so column order in the CSV doesn't matter.
      const idx = name => headers.indexOf(name);
      // Full-time or Part-time, in any capitals (Contractual is Part-time); undefined for anything else. Empty: Full-time.
      const statusOf = v => E.EMPLOYMENT_STATUSES.find(x => x.toLowerCase() === String(SchedData.employmentStatusOf((v || "").trim()) || "").toLowerCase());

      // Reject rows that would silently turn into unschedulable or nameless records.
      const problems = [];
      const ids = new Map((kind === "faculty" ? faculty || [] : []).filter(f => E.idNumberKey(f.idNumber)).map(f => [E.idNumberKey(f.idNumber), f.name])); // whose ID numbers are taken
      rows.forEach((r, i) => {
        const line = "Row " + (i + 1) + ": ";
        if (kind === "faculty") {
          const id = E.cleanIdNumber(r[idx("idNumber")]),
            key = E.idNumberKey(id);
          if (E.checkIdNumber(id)) problems.push(line + E.checkIdNumber(id));else if (key && ids.has(key)) problems.push(line + "the ID number " + id + " already belongs to " + ids.get(key) + ".");else if (key) ids.set(key, (r[idx("name")] || "").trim());
          if (!(r[idx("name")] || "").trim()) problems.push(line + "name is missing.");
          const specs = (r[idx("specializations")] || "").split(";").map(s => s.trim()).filter(Boolean);
          const tooLong = specs.filter(s => s.length > 120); // any subject area is accepted (the school's own names)
          if (specs.length === 0 || tooLong.length) problems.push(line + (tooLong.length ? "a subject area is longer than 120 characters" : "specialization is missing") + ".");
          {
            const v = (r[idx("employmentStatus")] || "").trim();
            if (v && !statusOf(v)) problems.push(line + "employmentStatus must be Full-time or Part-time.");
          }
        } else if (kind === "subjects") {
          if (!(r[idx("subjectCode")] || "").trim()) problems.push(line + "subjectCode is missing.");
          if (!(r[idx("sectionName")] || "").trim()) problems.push(line + "sectionName is missing.");
          const spec = (r[idx("requiredSpecialization")] || "").trim();
          if (!spec) problems.push(line + "requiredSpecialization is missing.");else if (spec.length > 120) problems.push(line + "requiredSpecialization is longer than 120 characters.");
          ["units", "enrolledStudents"].forEach(c => {
            const v = (r[idx(c)] || "").trim();
            if (v && !(Number(v) > 0)) problems.push(line + c + " must be a positive number.");
          });
          {
            const v = ["lectureUnits", "labUnits"].map(c => (r[idx(c)] || "").trim()),
              sum = Number(v[0]) + Number(v[1]);
            if (v.some(x => x && !/^\d+$/.test(x))) problems.push(line + "lectureUnits and labUnits must be whole numbers.");else if (v.some(Boolean) && (sum < 1 || sum > 10)) problems.push(line + "lectureUnits and labUnits together must be 1 to 10.");
          }
          E.PLATFORMS.forEach(p => {
            const problem = E.checkCode(r[idx(p.key)]);
            if (problem) problems.push(line + p.key + ": " + problem);
          });
        } else if (kind === "rooms") {
          if (!(r[idx("name")] || "").trim()) problems.push(line + "name is missing.");
          {
            const v = (r[idx("capacity")] || "").trim();
            if (v && !(Number(v) > 0)) problems.push(line + "capacity must be a positive number.");
          }
        }
      });
      if (problems.length) {
        setError("Nothing was imported. " + problems.slice(0, 5).join(" ") + (problems.length > 5 ? " (+" + (problems.length - 5) + " more)" : ""));
        return;
      }
      if (kind === "faculty") {
        const records = rows.map((r, i) => {
          const employmentStatus = statusOf(r[idx("employmentStatus")]) || E.EMPLOYMENT_STATUSES[0];
          return {
            id: Date.now() + i,
            name: r[idx("name")] || "Unnamed",
            idNumber: E.cleanIdNumber(r[idx("idNumber")]),
            specializations: (r[idx("specializations")] || "").split(";").map(s => s.trim()).filter(Boolean),
            maxUnits: E.maxHoursOf(employmentStatus),
            preferredDays: (r[idx("preferredDays")] || "Mon;Wed;Fri").split(";").map(s => s.trim()).filter(Boolean),
            unavailableSlotIds: [],
            employmentStatus
          };
        });
        onImportFaculty(records);
      } else if (kind === "subjects") {
        // Lecture and lab units (2026-12-13); none given: 3 lecture units. An older paste has units and classType
        // (or roomTypeRequired): a laboratory class's units were all lab units, and anything else (also "lecture") is online.
        const unitsOf = r => {
          const cell = c => (r[idx(c)] || "").trim();
          if (idx("lectureUnits") >= 0 || idx("labUnits") >= 0) {
            const lecture = Number(cell("lectureUnits")),
              lab = Number(cell("labUnits"));
            return lecture + lab ? {
              units: lecture + lab,
              labUnits: lab,
              roomTypeRequired: lab > 0 ? "laboratory" : "online"
            } : {
              units: 3,
              labUnits: 0,
              roomTypeRequired: "online"
            };
          }
          const units = Number(cell("units")) || 3,
            lab = (cell("classType") || cell("roomTypeRequired")).toLowerCase() === "laboratory";
          return {
            units,
            labUnits: lab ? units : 0,
            roomTypeRequired: lab ? "laboratory" : "online"
          };
        };
        const records = rows.map((r, i) => E.withCodes(Object.assign({
          id: Date.now() + i,
          subjectCode: r[idx("subjectCode")] || "NEW" + i,
          subjectName: r[idx("subjectName")] || "",
          sectionName: r[idx("sectionName")] || "",
          requiredSpecialization: (r[idx("requiredSpecialization")] || "").trim(),
          enrolledStudents: Number(r[idx("enrolledStudents")]) || 35,
          yearLevel: Number(r[idx("yearLevel")]) || 1,
          semester: r[idx("semester")] || "1st Semester",
          prerequisiteCode: null,
          schoolYear: r[idx("schoolYear")] || E.currentSchoolYear(),
          program: (r[idx("program")] || "").trim() || (r[idx("sectionName")] || "").split("-")[0] || "BSIT",
          category: (r[idx("category")] || "").trim().toLowerCase() === "minor" ? "Minor" : "Major",
          // fixedDay + fixedPeriod (e.g. "Sat", 1) -> the matching slot id; blank = no fixed time.
          fixedSlotId: (() => {
            const day = (r[idx("fixedDay")] || "").trim(),
              per = Number(r[idx("fixedPeriod")]);
            const hit = day && per ? E.buildTimeSlots().find(t => t.day.toLowerCase() === day.slice(0, 3).toLowerCase() && t.period === per) : null;
            return hit ? hit.id : null;
          })()
        }, unitsOf(r)), Object.fromEntries(E.PLATFORMS.map(p => [p.key, r[idx(p.key)]]))));
        onImportSections(records);
      } else if (kind === "rooms") {
        const records = rows.map((r, i) => ({
          id: Date.now() + i,
          name: r[idx("name")] || "Room " + i,
          type: "laboratory",
          capacity: Number(r[idx("capacity")]) || 40
        }));
        onImportRooms(records);
      }
      onClose();
    } catch (e) {
      setError("Could not parse CSV: " + e.message);
    }
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Bulk Import — " + kind,
    onClose: onClose
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-2"
  }, "Paste CSV data below (comma-separated, first row = headers). Use semicolons to separate multiple values within a single field, e.g. specializations."), /*#__PURE__*/React.createElement(Field, {
    label: "CSV Data"
  }, /*#__PURE__*/React.createElement("textarea", {
    className: inputCls,
    rows: 6,
    value: text,
    onChange: e => setText(e.target.value),
    placeholder: templates[kind]
  })), /*#__PURE__*/React.createElement("button", {
    className: "text-xs text-blue-800 hover:underline mb-3",
    onClick: () => setText(templates[kind])
  }, "Load example template"), error && /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-rose-700 mb-2"
  }, error), /*#__PURE__*/React.createElement("button", {
    className: "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg",
    onClick: handleImport
  }, "Import"));
}

/* ---------------------------------------------------------------------
   7. SIGN-IN, ACCOUNTS & NOTIFICATIONS
   Every person signs in with their own account (accounts.js). The very first
   time, when there are no accounts yet, SetupScreen creates the first
   Super Admin. Someone whose password was set by another person (a new
   account or a reset) must choose their own before going on. Super Admins
   manage everyone's accounts on the Accounts page.
   --------------------------------------------------------------------- */

const roleLabelOf = SA.roleLabel; // names a removed role too: an old account says "IT Professional/Staff (removed)"
const authBtn = "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm py-2.5 rounded-lg mt-2 disabled:opacity-60";

// AuthCard: the centred card the sign-in screens share.
function AuthCard({
  title,
  subtitle,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "min-h-screen flex items-center justify-center bg-[#eef1f8] px-4 py-8"
  }, /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 p-8 w-full max-w-sm"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2.5 mb-6"
  }, /*#__PURE__*/React.createElement("div", {
    className: "w-10 h-10 rounded-xl bg-amber-400 flex items-center justify-center"
  }, /*#__PURE__*/React.createElement(IconCalendar, {
    size: 20,
    className: "text-[#0b1d4a]"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "font-semibold text-slate-900 text-lg leading-tight"
  }, "SchedWiseAI"), /*#__PURE__*/React.createElement("div", {
    className: "text-slate-400 text-xs leading-tight"
  }, "World Citi Colleges"))), /*#__PURE__*/React.createElement("h1", {
    className: "font-semibold text-slate-900 mb-1"
  }, title), subtitle && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-4 leading-relaxed"
  }, subtitle), children));
}

// PrivacyNotice: what SchedWiseAI keeps about people and why, under the Data Privacy Act of 2012
// (Republic Act No. 10173). `privacy` names the school's Data Protection Officer (from the server, section 4d).
// Keep it true: it lists only what the app really stores (see normalizeData and accounts.js).
function PrivacyNotice({
  privacy
}) {
  const h = "font-semibold text-slate-900 text-sm mt-4 mb-1",
    p = "text-sm text-slate-600 leading-relaxed";
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("p", {
    className: p
  }, "SchedWiseAI follows the ", /*#__PURE__*/React.createElement("strong", null, "Data Privacy Act of 2012 (Republic Act No. 10173)"), ". This notice says what personal information it keeps, why, who can see it, and what your rights are."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "Who is responsible"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "World Citi Colleges, which uses SchedWiseAI to make its class schedules, is responsible for this information.", " ", privacy.dpoName ? /*#__PURE__*/React.createElement(React.Fragment, null, "Its Data Protection Officer is ", /*#__PURE__*/React.createElement("strong", null, privacy.dpoName), privacy.dpoContact ? " (" + privacy.dpoContact + ")" : "", ".") : "No Data Protection Officer has been named yet in SchedWiseAI; a Super Admin adds the name and contact in Settings."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "What SchedWiseAI keeps"), /*#__PURE__*/React.createElement("ul", {
    className: p + " list-disc pl-5 space-y-1"
  }, /*#__PURE__*/React.createElement("li", null, /*#__PURE__*/React.createElement("strong", null, "About teachers:"), " name, the school's ID number, subject areas, employment status, maximum hours, preferred days, teaching time and unavailable times; and the classes and rooms they are given."), /*#__PURE__*/React.createElement("li", null, /*#__PURE__*/React.createElement("strong", null, "About people with an account:"), " full name, username (a teacher's is often the ID number, a Dean's or Program Chair's is the employee number), role, and a Dean's or Program Chair's department; a scrambled form of the password (never the password itself); the two-step sign-in key, if they turn it on; and a security log of sign-ins and important actions."), /*#__PURE__*/React.createElement("li", null, "It does not keep contact details or health information.")), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "Why"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "Only to build and manage class schedules and teaching loads, and to keep the system secure. It is not used for anything else, and it is not shared with anyone outside the school."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "Where it is kept"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, HOSTED ? "In SchedWiseAI's database file on its online server, hosted for the school on Railway (a cloud service). The file is locked with a password, and browsers reach the server only over an encrypted connection (https)." : "In SchedWiseAI's database file on this computer, which is locked with a password. The SchedWiseAI server on this computer reads it and answers this computer only; nothing is sent over the internet.", " ", "Backups are files that a Super Admin downloads, and each one is locked with a password."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "Who can see it"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "Each role sees only what its work needs. The Super Admin sees the scheduling information, a Dean or Program Chair that of their own department (and when a teacher they share with another department, or a laboratory, is taken there). A Faculty Member sees their own classes and details."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "How long it is kept"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "Until the school changes or removes it. Loading sample data or uploading the school's data replaces it. The security log keeps only its newest 500 entries. When a teacher leaves, remove them from the Faculty list and delete their account."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "Your rights"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "Under the Data Privacy Act you have the right to be informed, to access your personal information, to object to its processing, to have it corrected, to have it erased or blocked, to data portability, and to be paid for damages caused by its misuse. You may also file a complaint with the National Privacy Commission. To use these rights, contact the Data Protection Officer", privacy.dpoName ? "" : " or a Super Admin", "."), /*#__PURE__*/React.createElement("h4", {
    className: h
  }, "How it is protected"), /*#__PURE__*/React.createElement("p", {
    className: p
  }, "Personal accounts, with passwords stored only as salted PBKDF2-SHA256 hashes; each role limited to what its work needs; a lockout after five wrong attempts; sign-out after 15 minutes without activity; optional two-step sign-in; a security log; the database file locked with a password (AES-256); and backups locked with a password (AES-256)."));
}

// PrivacyNoticeModal: the notice in a pop-up (set-up, sign-in and Settings).
function PrivacyNoticeModal({
  privacy,
  onClose
}) {
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Privacy notice",
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement(PrivacyNotice, {
    privacy: privacy
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end mt-5"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Close")));
}

// SetupScreen: shown only while the server has no accounts at all. Creates the first Super Admin,
// who must first accept the privacy notice (Data Privacy Act); the server records who and when, and
// signs them in. onDone gets the server's new session.
function SetupScreen({
  onDone,
  privacy
}) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    // The server checks the fields first and the privacy notice after, so their mistakes are reported first.
    try {
      onDone(await api.send("POST", "/api/setup", {
        name,
        username,
        password,
        acceptPrivacy: accepted
      }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return /*#__PURE__*/React.createElement(AuthCard, {
    title: "Set up SchedWiseAI",
    subtitle: "Create the first Super Admin account. You will use it to sign in and to make accounts for everyone else."
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Full name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: name,
    onChange: e => setName(e.target.value),
    autoComplete: "name"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Username"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: username,
    onChange: e => setUsername(e.target.value),
    autoComplete: "username",
    autoCapitalize: "none",
    spellCheck: false,
    placeholder: "e.g. msantos"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Password (at least 8 characters)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Type the password again"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: confirm,
    onChange: e => setConfirm(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement("div", {
    className: "mb-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setNoticeOpen(true),
    className: "text-xs font-medium text-blue-800 hover:underline"
  }, "Read the privacy notice (Data Privacy Act)"), /*#__PURE__*/React.createElement("label", {
    className: "flex items-start gap-2 text-xs text-slate-600 mt-2"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: accepted,
    onChange: e => setAccepted(e.target.checked),
    className: "mt-0.5"
  }), /*#__PURE__*/React.createElement("span", null, "I have read the privacy notice and will use SchedWiseAI as it describes."))), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    className: authBtn,
    disabled: busy
  }, busy ? "Creating…" : "Create account and sign in")), noticeOpen && /*#__PURE__*/React.createElement(PrivacyNoticeModal, {
    privacy: privacy || {},
    onClose: () => setNoticeOpen(false)
  }));
}

// SignInScreen: username and password, then, for an account with two-step sign-in, the 6-digit
// code from the person's authenticator app. The server checks both and keeps the lockout and the
// security log, so the messages here are the server's: an unknown username and a wrong password
// get the same one, so the screen does not reveal which usernames exist; five wrong passwords or
// codes in a row lock the username for five minutes, unknown usernames included. `codeFor` is the
// username whose password was right and whose code is awaited (the server remembers it, so a
// reload keeps the code step). `notice` says why the person was signed out. onSession gets the
// server's answer; onCancelCode ends the half-finished sign-in.
function SignInScreen({
  notice,
  privacy,
  codeFor,
  onSession,
  onCancelCode
}) {
  const [noticeOpen, setNoticeOpen] = useState(false); // the privacy notice, readable before signing in
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const name = username.trim();
    if (!name || !password) {
      setError("Enter your username and password.");
      return;
    } // not counted: nothing was tried
    setBusy(true);
    setError("");
    try {
      const s = await api.send("POST", "/api/login", {
        username: name,
        password
      });
      setPassword("");
      setBusy(false);
      setCode("");
      onSession(s);
    } catch (err) {
      setPassword("");
      setBusy(false);
      setError(err.message);
    }
  }
  async function submitCode(e) {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) {
      setError("Type the 6 digits the app shows.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const s = await api.send("POST", "/api/login/code", {
        code
      });
      setBusy(false);
      onSession(s);
    } catch (err) {
      setCode("");
      setBusy(false);
      setError(err.message);
      // Locked (five wrong codes) or the half-finished sign-in has ended: back to the password.
      if (err.body && err.body.signedOut) onSession({
        signedIn: false,
        needsCode: false,
        codeFor: null,
        account: null
      });
    }
  }
  if (codeFor) {
    return /*#__PURE__*/React.createElement(AuthCard, {
      title: "Two-step sign-in",
      subtitle: "Open the authenticator app on your phone and type the 6-digit code it shows for SchedWiseAI (" + codeFor + ")."
    }, /*#__PURE__*/React.createElement("form", {
      onSubmit: submitCode,
      noValidate: true
    }, /*#__PURE__*/React.createElement(Field, {
      label: "6-digit code"
    }, /*#__PURE__*/React.createElement("input", {
      className: inputCls + " font-mono tracking-widest",
      value: code,
      onChange: e => setCode(e.target.value),
      inputMode: "numeric",
      autoComplete: "one-time-code",
      maxLength: 7,
      autoFocus: true
    })), /*#__PURE__*/React.createElement(FormError, {
      message: error
    }), /*#__PURE__*/React.createElement("button", {
      type: "submit",
      className: authBtn,
      disabled: busy
    }, busy ? "Checking…" : "Sign In")), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: () => {
        setCode("");
        setError("");
        onCancelCode();
      },
      className: "w-full text-xs text-slate-500 hover:text-slate-800 mt-3 py-1"
    }, "Use a different account"), /*#__PURE__*/React.createElement("p", {
      className: "text-xs text-slate-400 mt-3 text-center"
    }, "Lost your phone? Ask a Super Admin to turn off two-step sign-in for your account."));
  }
  return /*#__PURE__*/React.createElement(AuthCard, {
    title: "Sign in",
    subtitle: "Use the account your Super Admin made for you."
  }, notice && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3"
  }, notice), /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Username"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: username,
    onChange: e => setUsername(e.target.value),
    autoComplete: "username",
    autoCapitalize: "none",
    spellCheck: false
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Password"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "current-password"
  })), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    className: authBtn,
    disabled: busy
  }, busy ? "Checking…" : "Sign In")), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-400 mt-4 text-center"
  }, "Forgot your password? Ask a Super Admin to reset it."), /*#__PURE__*/React.createElement("div", {
    className: "text-center mt-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setNoticeOpen(true),
    className: "text-xs text-slate-500 hover:text-slate-800 underline"
  }, "Privacy notice")), noticeOpen && /*#__PURE__*/React.createElement(PrivacyNoticeModal, {
    privacy: privacy || {},
    onClose: () => setNoticeOpen(false)
  }));
}

// Idle sign-out (see App): the warning comes after 14 minutes without activity, the sign-out at 15.
const IDLE_WARN_MS = 14 * 60 * 1000,
  IDLE_SIGN_OUT_MS = 15 * 60 * 1000;
const IDLE_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel"];

// IdleWarning: the last minute before the idle sign-out (see App).
function IdleWarning({
  secondsLeft,
  onStay,
  onSignOut
}) {
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Still there?",
    onClose: onStay
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 leading-relaxed"
  }, "For safety, you will be signed out in ", /*#__PURE__*/React.createElement("strong", null, countOf(secondsLeft, "second")), ", because nothing has been pressed or moved for 14 minutes."), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-5"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onSignOut,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Sign out now"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onStay,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800"
  }, "Stay signed in")));
}

// What the sign-in screen says after the app signed someone out.
const IDLE_NOTICE = "You were signed out after 15 minutes without activity. Sign in again to continue.";
const ENDED_NOTICE = "Your session has ended. Sign in again to continue.";

// ServerDownScreen: the SchedWiseAI server is not running (or this page was not opened from it),
// so there is nothing to sign in to. It says how to start it.
function ServerDownScreen({
  onRetry,
  checking
}) {
  if (HOSTED) return /*#__PURE__*/React.createElement(AuthCard, {
    title: "SchedWiseAI is not answering",
    subtitle: "Its online server may be restarting. Wait a minute, then press Try again."
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: authBtn,
    onClick: onRetry,
    disabled: checking
  }, checking ? "Checking…" : "Try again"));
  return /*#__PURE__*/React.createElement(AuthCard, {
    title: "The SchedWiseAI server is not running",
    subtitle: "SchedWiseAI keeps its accounts and data in a small server on this computer. The app opens once the server is running."
  }, /*#__PURE__*/React.createElement("ol", {
    className: "text-sm text-slate-600 leading-relaxed list-decimal pl-5 space-y-1.5 mb-3"
  }, /*#__PURE__*/React.createElement("li", null, "Open the SchedWiseAI folder and double-click ", /*#__PURE__*/React.createElement("strong", null, "start-server.cmd"), "."), /*#__PURE__*/React.createElement("li", null, "Keep the window that opens. It says ", /*#__PURE__*/React.createElement("em", null, "SchedWiseAI is running at http://localhost:8080"), ", and closing it stops SchedWiseAI."), /*#__PURE__*/React.createElement("li", null, "Open that address, or press ", /*#__PURE__*/React.createElement("strong", null, "Try again"), " here.")), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-2"
  }, "If the window says that Node.js is missing, install the LTS version from nodejs.org first."), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: authBtn,
    onClick: onRetry,
    disabled: checking
  }, checking ? "Checking…" : "Try again"));
}

// ChangePasswordScreen: after signing in with a password someone else set, the person
// chooses their own (different from the one they were given) before going on. The server
// checks it again and saves it; onDone gets its answer, onSignedOut the reason if the
// session ended meanwhile.
function ChangePasswordScreen({
  account,
  onDone,
  onSignOut,
  onSignedOut
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const err = SA.checkPassword(password, account.username) || (password !== confirm ? "The two passwords do not match." : "");
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError("");
    try {
      onDone(await api.send("POST", "/api/me/password", {
        next: password
      }));
    } catch (e2) {
      setBusy(false);
      if (e2.body && e2.body.signedOut) onSignedOut(e2.message);else setError(e2.message);
    }
  }
  return /*#__PURE__*/React.createElement(AuthCard, {
    title: "Choose your own password",
    subtitle: "Hello, " + firstName(account.name) + ". Your password was set by someone else. Choose your own to continue."
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true
  }, /*#__PURE__*/React.createElement(Field, {
    label: "New password (at least 8 characters)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Type it again"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: confirm,
    onChange: e => setConfirm(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    className: authBtn,
    disabled: busy
  }, busy ? "Saving…" : "Save and continue")), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onSignOut,
    className: "w-full text-xs text-slate-500 hover:text-slate-800 mt-3 py-1"
  }, "Sign out"));
}

// suggestPassword(): a random temporary password such as "k7mq-2xw9-hdte"
// (no 0/o, 1/l/i, so it is easy to read out to the person).
function suggestPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789",
    b = new Uint8Array(12);
  crypto.getRandomValues(b);
  const s = Array.from(b, x => abc[x % abc.length]).join("");
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
}

// TempPasswordField: the temporary-password box with a "Suggest" button.
function TempPasswordField({
  value,
  onChange
}) {
  return /*#__PURE__*/React.createElement(Field, {
    label: "Temporary password (at least 8 characters)"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: value,
    onChange: e => onChange(e.target.value),
    autoComplete: "off",
    spellCheck: false,
    "aria-label": "Temporary password (at least 8 characters)"
  }), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onChange(suggestPassword()),
    className: "shrink-0 text-xs font-medium border border-slate-200 rounded-lg px-3 hover:bg-slate-50"
  }, "Suggest")));
}

// AccountModal: add an account, or edit one's name, role and teacher. A new account
// gets a temporary password; the person chooses their own at first sign-in. The rules are
// checked here for a quick answer, and again by the server, which saves it:
// onSave(fields) -> null when saved, otherwise the reason.
// A Dean or Program Chair (SA.isScoped) has exactly one department (of `departments`), and their username is the employee number.
function AccountModal({
  initial,
  accounts,
  me,
  faculty,
  departments,
  onSave,
  onClose
}) {
  const editing = !!initial;
  const self = editing && initial.id === me.id;
  const [name, setName] = useState(initial ? initial.name : "");
  const [username, setUsername] = useState(initial ? initial.username : "");
  const [role, setRole] = useState(initial ? initial.role : "faculty");
  const [department, setDepartment] = useState(initial && DEP.findDepartment(departments, initial.department) ? initial.department : "");
  const chair = SA.isScoped(role); // a Dean or Program Chair
  // A Dean's or Program Chair's name in parts (panel item 1); one named before keeps the whole name until parts are typed.
  const [lastName, setLastName] = useState(initial && initial.lastName || "");
  const [firstName, setFirstName] = useState(initial && initial.firstName || "");
  const [middleName, setMiddleName] = useState(initial && initial.middleName || "");
  const wholeName = editing && !initial.lastName ? initial.name : "";
  const inParts = chair && (!wholeName || !!(lastName.trim() || firstName.trim() || middleName.trim()));
  const parts = inParts ? {
    lastName,
    firstName,
    middleName
  } : {};
  const partsShown = inParts ? SA.partsName(SA.nameParts(parts) || {}) : "";
  const nameErr = inParts ? SA.checkNameParts(SA.nameParts(parts) || {}) : SA.checkName(name);
  const [teacher, setTeacher] = useState(() => {
    if (!initial || !initial.facultyName) return "";
    const linked = SA.linkedFaculty(initial, faculty);
    return linked ? linked.name : initial.facultyName;
  });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const teacherNames = faculty.map(f => f.name).sort((a, b) => a.localeCompare(b));
  const idOf = Object.fromEntries(faculty.map(f => [f.name, f.idNumber]));
  // A teacher's new account takes the teacher's name and the username "Make their accounts" gives: the ID number when it can be one.
  const auto = !editing && role === "faculty";
  const chosen = auto && teacher ? faculty.find(f => f.name === teacher) || {
    name: teacher
  } : null;
  const autoUsername = chosen ? SA.teacherUsername(chosen, new Set(accounts.map(a => a.username))) : "";
  // The other account already linked to this teacher, if any.
  const takenBy = n => accounts.find(a => a.role === "faculty" && (!editing || a.id !== initial.id) && SA.canonicalName(a.facultyName) === SA.canonicalName(n));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    if (role === "faculty") {
      if (!teacher) {
        setError("Choose the teacher this account belongs to.");
        return;
      }
      const other = takenBy(teacher);
      if (other) {
        setError(teacher + " already has an account (" + other.username + ").");
        return;
      }
    }
    if (chair) {
      const err = nameErr || SA.checkEmployeeNumber(username, accounts, editing ? initial.id : undefined) || SA.checkDepartment(department, departments);
      if (err) {
        setError(err);
        return;
      }
    }
    if (!editing && !SA.canGiveRole(me.role, role)) {
      setError("Only a Super Admin can make someone a Super Admin.");
      return;
    }
    if (editing) {
      const err = nameErr || SA.checkChange(accounts, me.id, initial.id, {
        kind: "edit"
      }) || (role !== initial.role ? SA.checkChange(accounts, me.id, initial.id, {
        kind: "role",
        role
      }) : null);
      if (err) {
        setError(err);
        return;
      }
    }
    setBusy(true);
    setError("");
    const err = await onSave(editing ? {
      name: name.trim().replace(/\s+/g, " "),
      ...parts,
      role,
      facultyName: role === "faculty" ? teacher : null,
      ...(chair ? {
        department,
        username
      } : {})
    } : {
      name: auto ? teacher.trim().slice(0, 80) : name,
      ...parts,
      username: auto ? autoUsername : username,
      role,
      facultyName: role === "faculty" ? teacher : "",
      ...(chair ? {
        department
      } : {}),
      password
    });
    setBusy(false);
    if (err) setError(err);
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: editing ? "Edit account — " + initial.username : "Add account",
    onClose: onClose
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: save,
    noValidate: true
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Role"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: role,
    onChange: e => setRole(e.target.value),
    disabled: self
  }, ROLES.filter(r => r.key === role || SA.canGiveRole(me.role, r.key)).map(r => /*#__PURE__*/React.createElement("option", {
    key: r.key,
    value: r.key
  }, r.label)), !SA.ROLE_KEYS.includes(role) && /*#__PURE__*/React.createElement("option", {
    value: role
  }, roleLabelOf(role)))), !auto && !chair && /*#__PURE__*/React.createElement(Field, {
    label: "Full name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: name,
    onChange: e => setName(e.target.value)
  })), chair && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-3 gap-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Last name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: lastName,
    onChange: e => setLastName(e.target.value),
    placeholder: "e.g. Dela Cruz"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "First name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: firstName,
    onChange: e => setFirstName(e.target.value),
    placeholder: "e.g. Ana"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Middle name"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: middleName,
    onChange: e => setMiddleName(e.target.value),
    placeholder: "optional"
  }))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-3"
  }, !inParts ? /*#__PURE__*/React.createElement(React.Fragment, null, "Now: ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-700"
  }, wholeName), ". Fill in Last name and First name to split it; left empty, the name stays as it is.") : partsShown ? /*#__PURE__*/React.createElement(React.Fragment, null, "Shown as ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-700"
  }, partsShown), ".") : "Without a title such as Dr. Shown as First Middle Last, for example Ana Lopez Dela Cruz.")), !auto && /*#__PURE__*/React.createElement(Field, {
    label: chair ? "Employee number (it is also the username)" : "Username"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: username,
    onChange: e => setUsername(e.target.value),
    disabled: editing && !chair,
    autoCapitalize: "none",
    spellCheck: false,
    placeholder: chair ? "e.g. 2026-0145" : "e.g. acruz"
  })), role === "faculty" && /*#__PURE__*/React.createElement(Field, {
    label: "Teacher (from the Faculty list)"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: teacher,
    onChange: e => setTeacher(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Choose a teacher\u2026"), teacher && !teacherNames.some(n => SA.canonicalName(n) === SA.canonicalName(teacher)) && /*#__PURE__*/React.createElement("option", {
    value: teacher
  }, teacher, " (not in the Faculty list)"), teacherNames.map(n => /*#__PURE__*/React.createElement("option", {
    key: n,
    value: n
  }, n, idOf[n] ? " (" + idOf[n] + ")" : "", takenBy(n) ? " — has an account" : "")))), chosen && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-3"
  }, "Username: ", /*#__PURE__*/React.createElement("strong", {
    className: "text-slate-700"
  }, autoUsername), autoUsername === SA.usernameFromId(chosen.idNumber) ? " (their ID number)" : " (from their name: their ID number is empty or already used)"), chair && /*#__PURE__*/React.createElement(Field, {
    label: "Department"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: department,
    onChange: e => setDepartment(e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "Choose a department\u2026"), departments.map(d => /*#__PURE__*/React.createElement("option", {
    key: d.id,
    value: d.id
  }, d.name, " (", d.programs.join(", ") || "no program yet", ")")))), chair && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-2"
  }, "A Dean or Program Chair sees and changes only this department.", editing && department !== (initial.department || "") ? " After this change they must sign in again." : ""), !editing && /*#__PURE__*/React.createElement(TempPasswordField, {
    value: password,
    onChange: setPassword
  }), !editing && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 -mt-1 mb-2"
  }, "Give this password to the person. They must choose their own the first time they sign in."), editing && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-2"
  }, chair ? SA.usernameFromId(username) !== initial.username ? "They sign in with the new number from now on; the password stays." : "" : "The username cannot be changed.", self ? " You cannot change your own role." : ""), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
  }, busy ? "Saving…" : editing ? "Save changes" : "Create account"))));
}

// ResetPasswordModal: gives an account a new temporary password (for someone who forgot theirs).
// The server saves it and signs that person out everywhere: onSave(password) -> null, or the reason.
function ResetPasswordModal({
  account,
  accounts,
  me,
  onSave,
  onClose
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const err = SA.checkChange(accounts, me.id, account.id, {
      kind: "password"
    }) || SA.checkPassword(password, account.username);
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError("");
    const failed = await onSave(password);
    setBusy(false);
    if (failed) setError(failed);
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Reset password — " + account.username,
    onClose: onClose
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: save,
    noValidate: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 mb-3"
  }, account.name, " will sign in with this temporary password, then choose their own."), /*#__PURE__*/React.createElement(TempPasswordField, {
    value: password,
    onChange: setPassword
  }), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
  }, busy ? "Saving…" : "Reset password"))));
}

// NewAccountsModal: the new temporary passwords, to hand out (after an upload, Add Faculty, or from the Accounts page).
// It is shown once: the server keeps only scrambled forms, and the browser keeps nothing. So closing it before it was
// saved asks first, and so does leaving the page. The passwords stay hidden on the screen until asked for.
function NewAccountsModal({
  list,
  renewed,
  onClose
}) {
  const [show, setShow] = useState(false);
  const [saved, setSaved] = useState(false); // as an Excel file
  const [printed, setPrinted] = useState(false); // sent to the printer at least once
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (saved) return undefined;
    const ask = e => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [saved]);
  // Printing: the slips are put at the end of the page and everything else is left off the paper (body.printing-slips
  // in styles.css). The browser says when printing is over.
  useEffect(() => {
    if (!printing) return undefined;
    document.body.classList.add("printing-slips");
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => {
      window.print();
      done();
    }, 60);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
      document.body.classList.remove("printing-slips");
    };
  }, [printing]);
  async function saveExcel() {
    setError("");
    try {
      await downloadWorkbook("SchedWiseAI-accounts-" + new Date().toISOString().slice(0, 10) + ".xlsx", {
        Accounts: [["Name", "ID number", "Username", "Temporary password"].concat(withChairs ? ["Position", "Department"] : [])].concat(list.map(a => [a.name, a.idNumber, a.username, a.password].concat(withChairs ? [a.department ? positionOf(a) : "", a.department || ""] : [])))
      });
      setSaved(true);
    } catch (e) {
      setError(e.message);
    }
  }
  function close() {
    if (!saved && !confirm(printed ? "Close the list? Check that the slips printed well: these passwords cannot be shown again." : "Close the list without saving or printing it? These passwords cannot be shown again. (Accounts → Make a new list gives new ones.)")) return;
    onClose();
  }
  const one = list.length === 1 ? list[0] : null;
  const withChairs = list.some(a => a.department); // Deans or Program Chairs among them: their position and department too
  const btn = "flex items-center justify-center gap-1.5 text-sm font-medium px-4 py-2 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50 text-slate-800";
  return /*#__PURE__*/React.createElement(Modal, {
    title: renewed ? "New temporary passwords for " + countOf(list.length, "account") : one ? "An account was made for " + one.name : list.length + " accounts were made",
    onClose: close,
    wide: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-2"
  }, "Give ", one ? "the person" : "each person", " their username and temporary password. They choose their own password the first time they sign in."), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-3"
  }, /*#__PURE__*/React.createElement("strong", null, "This list is shown only now"), ": SchedWiseAI keeps no readable passwords. Keep the file and the slips safe, and destroy them once everyone has theirs."), /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-700 mb-2"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    checked: show,
    onChange: e => setShow(e.target.checked)
  }), " Show passwords"), /*#__PURE__*/React.createElement("div", {
    className: "border border-slate-100 rounded-lg overflow-auto max-h-[45vh] mb-4"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-xs text-slate-500 border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("th", {
    className: "px-4 py-2 font-medium"
  }, "Name"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-2 font-medium whitespace-nowrap"
  }, "ID number"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-2 font-medium"
  }, "Username"), /*#__PURE__*/React.createElement("th", {
    className: "px-4 py-2 font-medium whitespace-nowrap"
  }, "Temporary password"))), /*#__PURE__*/React.createElement("tbody", null, list.map(a => /*#__PURE__*/React.createElement("tr", {
    key: a.username,
    className: "border-b border-slate-50 last:border-0"
  }, /*#__PURE__*/React.createElement("td", {
    className: "px-4 py-2 text-slate-900"
  }, a.name, a.department && /*#__PURE__*/React.createElement("span", {
    className: "block text-[12px] text-slate-500"
  }, positionOf(a), " \xB7 ", a.department)), /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2 text-slate-600 whitespace-nowrap"
  }, a.idNumber), /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2 font-mono text-xs text-slate-700 whitespace-nowrap"
  }, a.username), /*#__PURE__*/React.createElement("td", {
    className: "px-4 py-2 font-mono text-xs text-slate-700 whitespace-nowrap"
  }, show ? a.password : "••••-••••-••••")))))), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col sm:flex-row gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: btn,
    onClick: saveExcel
  }, /*#__PURE__*/React.createElement(IconDownload, {
    size: 15
  }), " Save as Excel"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: btn,
    onClick: () => {
      setPrinted(true);
      setPrinting(true);
    }
  }, /*#__PURE__*/React.createElement(IconPrinter, {
    size: 15
  }), " Print slips"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: "sm:ml-auto text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800",
    onClick: close
  }, "Close")), printing && ReactDOM.createPortal( /*#__PURE__*/React.createElement(AccountSlipsPrint, {
    list: list
  }), document.body));
}

// AccountSlipsPrint: one slip per person, ten on a sheet with cut lines, on paper only (styles.css).
function AccountSlipsPrint({
  list
}) {
  const sheets = [];
  for (let i = 0; i < list.length; i += 10) sheets.push(list.slice(i, i + 10));
  return /*#__PURE__*/React.createElement("div", {
    className: "account-slips"
  }, /*#__PURE__*/React.createElement("style", {
    media: "print"
  }, "@page { size: portrait; margin: 10mm; }"), sheets.map((sheet, k) => /*#__PURE__*/React.createElement("div", {
    key: k,
    className: "account-sheet"
  }, sheet.map(a => /*#__PURE__*/React.createElement("div", {
    key: a.username,
    className: "account-slip"
  }, /*#__PURE__*/React.createElement("div", {
    className: "account-slip-small"
  }, "SchedWiseAI \xB7 World Citi Colleges"), /*#__PURE__*/React.createElement("div", {
    className: "account-slip-name"
  }, a.name), a.idNumber && /*#__PURE__*/React.createElement("div", {
    className: "account-slip-small"
  }, a.department ? "Employee No. " + a.idNumber + " · " + positionOf(a) + ", " + a.department : "ID number " + a.idNumber), /*#__PURE__*/React.createElement("table", null, /*#__PURE__*/React.createElement("tbody", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", null, "Username"), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("b", null, a.username))), /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("td", null, "Temporary password"), /*#__PURE__*/React.createElement("td", null, /*#__PURE__*/React.createElement("b", null, a.password))))), /*#__PURE__*/React.createElement("div", {
    className: "account-slip-small"
  }, "Sign in at ", window.location.origin, ". You choose your own password the first time."))))));
}

// ChairsModal ("Deans and Program Chairs from Excel…", Accounts page): accounts for Deans and Program Chairs, several at a
// time. A template is downloaded, filled in Excel and chosen; it is checked first (SchedImport.parseChairs, and again by the
// server), and one bad row stops all of them. Those who have an account are kept as they are (a department or position
// that differs is pointed out). onMake(rows) -> null when made, otherwise the reason.
function ChairsModal({
  departments,
  accounts,
  teachers,
  onMake,
  onClose
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState(null); // the chosen file: { name, error }, or { name, book } as readWorkbookFile read it
  const check = useMemo(() => file && file.book ? SchedImport.parseChairs(file.book.sheets, {
    ...file.book,
    departments,
    accounts,
    teachers
  }) : null, [file, departments, accounts, teachers]);
  async function download() {
    setError("");
    setBusy("Preparing the template…");
    try {
      await downloadWorkbook("SchedWiseAI-deans-and-program-chairs-template.xlsx", SchedImport.chairsTemplateRows({
        departments
      }));
    } catch (e) {
      setError(e.message);
    }
    setBusy("");
  }
  async function onPick(e) {
    const picked = e.target.files && e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again after fixing it
    if (!picked) return;
    setError("");
    setFile(null);
    setBusy("Reading and checking " + picked.name + "…");
    try {
      setFile({
        name: picked.name,
        book: await readWorkbookFile(picked, SchedImport.chairsSheet)
      });
    } catch (err) {
      setFile({
        name: picked.name,
        error: err.message
      });
    }
    setBusy("");
  }
  async function make() {
    setError("");
    setBusy("Making the accounts…");
    const why = await onMake(check.rows.map(({
      employeeNo,
      name,
      lastName,
      firstName,
      middleName,
      department,
      position
    }) => ({
      employeeNo,
      name,
      lastName,
      firstName,
      middleName,
      department,
      position
    })));
    setBusy("");
    if (why) setError(why);
  }
  const btn = "border border-slate-200 hover:border-amber-400 hover:bg-amber-50 rounded-lg px-3 py-2 text-sm font-medium text-slate-800";
  const n = check ? check.make.length : 0,
    kept = check ? check.kept : [],
    differ = kept.filter(k => k.differs),
    otherPosition = kept.filter(k => k.positionDiffers);
  const roleNow = k => {
    const a = accounts.find(x => x.username === k.username);
    return a ? SA.roleLabel(a.role) : "";
  };
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Deans and Program Chairs from Excel",
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-3"
  }, "One row per Dean or Program Chair: Employee No., Last name, First name, Middle name (no title such as Dr.), Department and Position (Dean or Program Chair; empty means Program Chair). Both have the same access. The employee number is the username, and each gets a temporary password to give them. A workbook of the whole school with a Deans and Program Chairs sheet (or one from before, called Deans and Program Heads or Chairs) works too."), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-3"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    className: btn + " disabled:opacity-50",
    disabled: !!busy,
    onClick: download
  }, "Download template (.xlsx)"), /*#__PURE__*/React.createElement("label", {
    className: btn + " inline-block cursor-pointer focus-within:border-amber-400 focus-within:bg-amber-50" + (busy ? " opacity-50 pointer-events-none" : "")
  }, "Choose filled list (.xlsx)\u2026", /*#__PURE__*/React.createElement("input", {
    type: "file",
    accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    onChange: onPick,
    disabled: !!busy,
    className: "sr-only",
    "aria-label": "Choose a filled list of Deans and Program Chairs"
  }))), /*#__PURE__*/React.createElement("div", {
    className: "mt-4 space-y-2"
  }, busy && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm text-slate-600"
  }, busy), file && file.error && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    className: "text-sm rounded-lg px-3 py-2 bg-rose-50 text-rose-800"
  }, file.name, ": ", file.error), check && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm font-medium break-words " + (check.ok ? "text-slate-900" : "text-rose-700")
  }, file.name, ": ", check.ok ? countOf(n, "new account") + (n ? " (" + SA.roleCount(check.make.map(m => m.role)) + ")" : "") + (kept.length ? " · " + kept.length + " already " + (kept.length === 1 ? "has one" : "have one") : "") : "✗ fix the errors in the file, save it, and choose it again. No account was made."), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Errors",
    items: check.errors,
    tone: "error",
    open: true
  }), check.ok && n === 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700"
  }, "Everyone in the list already has an account."), n > 0 && /*#__PURE__*/React.createElement("ul", {
    tabIndex: 0,
    "aria-label": "New accounts",
    className: "border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-64 overflow-y-auto"
  }, check.make.map(m => /*#__PURE__*/React.createElement("li", {
    key: m.username,
    "data-chair": m.username,
    className: "px-4 py-2 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-x-4 gap-y-0.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, m.name, " ", /*#__PURE__*/React.createElement("span", {
    className: "font-mono text-xs font-normal text-slate-600"
  }, m.username)), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-600"
  }, SA.roleLabel(m.role), " \xB7 ", DEP.findDepartment(departments, m.department).name)))), differ.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2"
  }, "The list names another department than the account of ", differ.slice(0, 6).map(k => k.name + " (" + k.username + ")").join(", "), differ.length > 6 ? " and " + (differ.length - 6) + " more" : "", ". Accounts are kept as they are: change the department with Edit on this page."), otherPosition.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2"
  }, "The list names another position than the account of ", otherPosition.slice(0, 6).map(k => k.name + " (" + k.username + ", now " + roleNow(k) + ")").join(", "), otherPosition.length > 6 ? " and " + (otherPosition.length - 6) + " more" : "", ". Accounts are kept as they are: change the role with Edit on this page.")), /*#__PURE__*/React.createElement(FormError, {
    message: error
  })), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 justify-end mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-4 py-2 rounded-lg"
  }, check && n ? "Cancel" : "Close"), check && n > 0 && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: make,
    disabled: !!busy,
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-5 py-2 rounded-lg disabled:opacity-50"
  }, "Make ", countOf(n, "account"))));
}

// DepartmentsModal ("Departments…", Super Admin): the list of departments and the program codes of each, which decide what
// its Dean and Program Chairs see. A program is in one department only; one with a Dean or Program Chair cannot be removed (the server checks it all
// again). programs: those the classes have, [{ program, classes }], to see which are in no department.
// onSave(list) -> null when saved, otherwise the reason.
function DepartmentsModal({
  departments,
  programs,
  accounts,
  onSave,
  onClose
}) {
  const [rows, setRows] = useState(() => departments.map(d => ({
    key: d.id,
    id: d.id,
    name: d.name,
    programs: d.programs.join(", ")
  })));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chairsOf = id => id ? accounts.filter(a => SA.isScoped(a.role) && a.department === id) : []; // its Deans and Program Chairs
  const change = (key, field, value) => setRows(rows.map(r => r.key === key ? {
    ...r,
    [field]: value
  } : r));
  const list = rows.map(r => ({
    ...(r.id ? {
      id: r.id
    } : {}),
    name: r.name,
    programs: r.programs.split(/[,;]/).map(p => p.trim()).filter(Boolean)
  }));
  const inList = new Set(list.flatMap(d => d.programs.map(SA.canonicalName)));
  const none = programs.filter(p => !inList.has(SA.canonicalName(p.program)));
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const problem = DEP.checkDepartments(list.map((d, k) => ({
      id: "new-" + k,
      ...d
    })));
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    const why = await onSave(list);
    setBusy(false);
    if (why) setError(why);
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Departments",
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: save,
    noValidate: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-3"
  }, "A Dean or Program Chair sees and changes only the classes of their department's programs. Several codes are separated by commas (BSIT, BSCS, BSIS). A program can be in one department only."), /*#__PURE__*/React.createElement("div", {
    className: "border border-slate-200 rounded-xl divide-y divide-slate-100 mb-3"
  }, rows.map((r, k) => /*#__PURE__*/React.createElement("div", {
    key: r.key,
    "data-department": r.id || "new",
    className: "px-3 py-2 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_1fr_auto] gap-2 items-center"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: r.name,
    onChange: e => change(r.key, "name", e.target.value),
    "aria-label": "Name of department " + (k + 1),
    placeholder: "Department"
  }), /*#__PURE__*/React.createElement("input", {
    className: inputCls + " col-start-1 col-span-2 sm:col-start-auto sm:col-span-1",
    value: r.programs,
    onChange: e => change(r.key, "programs", e.target.value),
    "aria-label": "Programs of " + (r.name || "department " + (k + 1)),
    placeholder: "no program yet",
    spellCheck: false,
    autoComplete: "off"
  }), /*#__PURE__*/React.createElement("span", {
    className: (chairsOf(r.id).length ? "col-span-2 text-left" : "row-start-1 col-start-2 text-right" // on a phone the longer label goes on its own line
    ) + " sm:row-start-auto sm:col-start-auto sm:col-span-1 sm:w-40 sm:text-right text-xs"
  }, chairsOf(r.id).length ? /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500",
    title: "Give the account another department first"
  }, SA.roleCount(chairsOf(r.id).map(a => a.role))) : /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRows(rows.filter(x => x.key !== r.key)),
    "aria-label": "Remove " + (r.name || "department " + (k + 1)),
    className: "text-rose-700 hover:underline font-medium"
  }, "Remove"))))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRows(rows.concat({
      key: "new-" + Date.now() + rows.length,
      id: null,
      name: "",
      programs: ""
    })),
    className: "flex items-center gap-1.5 text-sm font-medium text-blue-800 hover:underline mb-3"
  }, /*#__PURE__*/React.createElement(IconPlus, {
    size: 14
  }), " Add department"), none.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mb-2"
  }, "In no department, so only the Super Admin sees their classes: ", none.map(p => (p.program || "classes without a program") + " (" + countOf(p.classes, "class", "classes") + ")").join(", "), "."), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-2"
  }, "Saving is in the security log. Deans and Program Chairs who are signed in get what is theirs now with their next change."), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
  }, busy ? "Saving…" : "Save departments"))));
}

// The Accounts page's cards show this many accounts; "Show all…" opens the rest in a pop-up, page by page.
const ACCOUNT_CARD_ROWS = 3;
// AccountStatus: the account's state as pills (Active / Must choose a password / Turned off, and Two-step).
function AccountStatus({
  a
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "flex flex-wrap justify-end gap-1.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "inline-block whitespace-nowrap text-xs font-medium px-2 py-1 rounded-full " + (a.disabled ? "bg-slate-100 text-slate-500" : a.mustChangePassword ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700")
  }, a.disabled ? "Turned off" : a.mustChangePassword ? "Must choose a password" : "Active"), a.twoStep && /*#__PURE__*/React.createElement("span", {
    title: "Two-step sign-in is on",
    className: "inline-block whitespace-nowrap text-xs font-medium px-2 py-1 rounded-full bg-blue-50 text-blue-800"
  }, "Two-step"));
}
// Where an account belongs: a Dean's or Program Chair's department, a teacher account's teacher, or the whole school.
function AccountWhere({
  a,
  faculty,
  departmentOf,
  label
}) {
  if (SA.isScoped(a.role)) return departmentOf(a) ? /*#__PURE__*/React.createElement(React.Fragment, null, departmentOf(a).name) : /*#__PURE__*/React.createElement("span", {
    className: "text-rose-700"
  }, "No department");
  if (a.role !== "faculty") return /*#__PURE__*/React.createElement(React.Fragment, null, "Whole school");
  const teacher = SA.linkedFaculty(a, faculty);
  return teacher ? /*#__PURE__*/React.createElement(React.Fragment, null, label && "Teacher: ", teacher.name, teacher.idNumber ? " (" + teacher.idNumber + ")" : "") : /*#__PURE__*/React.createElement("span", {
    className: "text-rose-700"
  }, "Not linked", a.facultyName ? " (was " + a.facultyName + ")" : "");
}
// AccountRow: one account on one line; it opens the account's pop-up.
function AccountRow({
  a,
  me,
  faculty,
  departmentOf,
  onOpen
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onOpen,
    "data-account": a.username,
    className: "w-full text-left flex items-center gap-3 px-5 py-3 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
  }, /*#__PURE__*/React.createElement("span", {
    className: "w-9 h-9 rounded-full bg-[#E8EDF8] text-[#0B1D4A] grid place-items-center text-[13px] font-bold shrink-0"
  }, initials(a.name)), /*#__PURE__*/React.createElement("span", {
    className: "flex-1 min-w-0"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block font-semibold text-[#0B1D4A] truncate"
  }, listName(a), a.id === me.id && /*#__PURE__*/React.createElement("span", {
    className: "ml-1.5 text-[12px] font-normal text-slate-400"
  }, "(you)")), /*#__PURE__*/React.createElement("span", {
    className: "block text-[13px] text-slate-500 truncate"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-mono text-xs"
  }, a.username), " \xB7 ", roleLabelOf(a.role), " \xB7 ", /*#__PURE__*/React.createElement(AccountWhere, {
    a: a,
    faculty: faculty,
    departmentOf: departmentOf,
    label: true
  }))), /*#__PURE__*/React.createElement(AccountStatus, {
    a: a
  }));
}
// AccountActionsModal: one account's details and today's buttons, with the same rules as before (only an account this role
// manages; never Reset, Turn off or Delete for yourself; Turn off two-step only when it is on).
function AccountActionsModal({
  a,
  me,
  faculty,
  departmentOf,
  onClose,
  onEdit,
  onReset,
  onTwoStepOff,
  onToggle,
  onDelete
}) {
  const self = a.id === me.id,
    can = SA.canManageAccount(me.role, a.role);
  const btn = "flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700";
  return /*#__PURE__*/React.createElement(Modal, {
    title: listName(a),
    onClose: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center justify-between gap-3 -mt-2 mb-4"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-mono text-xs text-slate-500"
  }, a.username, self && /*#__PURE__*/React.createElement("span", {
    className: "ml-1.5 font-sans text-slate-400"
  }, "(you)")), /*#__PURE__*/React.createElement(AccountStatus, {
    a: a
  })), /*#__PURE__*/React.createElement("dl", {
    className: "grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 text-sm"
  }, /*#__PURE__*/React.createElement("dt", {
    className: "text-slate-400"
  }, "Role"), /*#__PURE__*/React.createElement("dd", {
    className: "text-slate-800"
  }, roleLabelOf(a.role)), /*#__PURE__*/React.createElement("dt", {
    className: "text-slate-400"
  }, a.role === "faculty" ? "Teacher" : "Department"), /*#__PURE__*/React.createElement("dd", {
    className: "text-slate-800"
  }, /*#__PURE__*/React.createElement(AccountWhere, {
    a: a,
    faculty: faculty,
    departmentOf: departmentOf
  })), /*#__PURE__*/React.createElement("dt", {
    className: "text-slate-400"
  }, "Two-step sign-in"), /*#__PURE__*/React.createElement("dd", {
    className: "text-slate-800"
  }, a.twoStep ? "On" : "Off")), !can ? /*#__PURE__*/React.createElement("p", {
    className: "mt-5 text-sm text-slate-500"
  }, "Super Admin only.") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-2 mt-5 pt-4 border-t border-slate-100"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onEdit,
    className: btn
  }, /*#__PURE__*/React.createElement(IconEdit, {
    size: 15
  }), " Edit"), !self && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onReset,
    className: btn
  }, /*#__PURE__*/React.createElement(IconKey, {
    size: 15
  }), " Reset password"), !self && a.twoStep && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onTwoStepOff,
    className: btn
  }, "Turn off two-step"), !self && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onToggle,
    className: btn
  }, a.disabled ? "Turn on" : "Turn off"), !self && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onDelete,
    className: btn + " text-rose-700"
  }, /*#__PURE__*/React.createElement(IconTrash, {
    size: 15
  }), " Delete")), /*#__PURE__*/React.createElement("p", {
    className: "mt-3 text-xs text-slate-500"
  }, self ? "To change your own password or two-step sign-in, open Settings." : "Reset password, Turn off and Delete sign this person out at once.")));
}
// AccountListModal: every account of one card, with a search box and pages of 8.
function AccountListModal({
  title,
  accounts,
  row,
  onClose
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = accounts.filter(a => words.every(w => (a.name + " " + a.username).toLowerCase().includes(w)));
  return /*#__PURE__*/React.createElement(Modal, {
    title: title + " (" + accounts.length + ")",
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("input", {
    type: "search",
    className: inputCls + " mb-3",
    placeholder: "Search in this list",
    "aria-label": "Search " + title,
    value: q,
    onChange: e => setQ(e.target.value)
  }), list.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 py-4 text-center"
  }, "Nothing matches.") : /*#__PURE__*/React.createElement(Paged, {
    key: q,
    items: list,
    per: 8,
    label: title + " pages"
  }, items => /*#__PURE__*/React.createElement("div", {
    className: "border border-slate-100 rounded-xl divide-y divide-[#EEF1F6] overflow-hidden"
  }, items.map(row))));
}
// AccountsPage (Super Admin): everyone who can sign in. Add, edit, reset a
// password, turn an account off or on, or delete it. The accounts are the server's (GET
// /api/accounts), and every change is made there, which checks the rules again and logs it.
// The rules that keep the school from being locked out (always one active Super Admin;
// nobody removes, turns off or changes the role of their own account) are in accounts.js
// (checkChange), used by the server and, for a quick answer, here.
// Accounts for several teachers at once (those without one, a new list for those who have not chosen a password, and
// turning off the ones that belong to nobody) are made by the server too (server/teacher-accounts.js); onNewAccounts
// gets the list to hand out. dataReady: the Faculty list is the school's, or a sample chosen on purpose.
// onDataVersion(from, to): saving the departments has put the version of the (same) data up, so that Deans' and Program Chairs' copies are out of date.
// The Accounts page's filters (SA.filterAccounts): "" is any. The Status choices, as the Status column says them.
const NO_ACCOUNT_FILTER = {
  text: "",
  role: "",
  department: "",
  status: ""
};
const ACCOUNT_STATUS_FILTERS = [["active", "Active"], ["password", "Must choose a password"], ["off", "Turned off"], ["twoStep", "Two-step on"], ["notLinked", "Not linked to a teacher"]];
function AccountsPage({
  me,
  faculty,
  dataReady,
  onNewAccounts,
  onDataVersion,
  onSession,
  onSignedOut,
  openAccountId,
  openRequest
}) {
  const [filter, setFilter] = useState(NO_ACCOUNT_FILTER);
  const [busy, setBusy] = useState(false); // a step for several accounts is running
  const [accounts, setAccounts] = useState(null); // the server's list (never a password hash or two-step key); null while loading
  const [departments, setDepartments] = useState(null); // { departments, programs }: the list, and the programs the classes have
  const [securityLog, setSecurityLog] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [modal, setModal] = useState(null); // { kind: "add" | "chairs" | "departments" } | { kind: "edit" | "reset", account }
  const [msg, setMsg] = useState(null); // { ok, text } about the last action
  const [openId, setOpenId] = useState(null); // the account whose pop-up is open
  const [listKey, setListKey] = useState(null); // the card whose "Show all…" pop-up is open
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  useEffect(() => {
    if (openAccountId) {
      setListKey(null);
      setOpenId(openAccountId);
    }
  }, [openRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const canLog = SA.can(me.role, "viewSecurityLog");
  // A refused call: a session that has ended signs out; otherwise the server's reason.
  function reasonOf(e) {
    if (e.body && e.body.signedOut) {
      onSignedOut(e.message);
      return null;
    }
    return e.message;
  }
  function loadLog() {
    if (canLog) api.get("/api/security-log").then(r => setSecurityLog(r.log), e => reasonOf(e));
  }
  useEffect(() => {
    api.get("/api/accounts").then(r => setAccounts(r.accounts), e => setLoadError(reasonOf(e) || ""));
    api.get("/api/departments").then(setDepartments, e => setLoadError(reasonOf(e) || ""));
    loadLog();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // call(method, path, body, text): one change on the server -> null when done, otherwise the reason.
  async function call(method, path, body, text) {
    try {
      const r = await api.send(method, path, body);
      setAccounts(r.accounts);
      if (r.account && r.account.id === me.id) onSession({
        account: r.account
      }); // your own name was changed
      setMsg({
        ok: true,
        text: text + "."
      });
      setModal(null);
      loadLog();
      return null;
    } catch (e) {
      return reasonOf(e);
    }
  }
  async function act(method, path, body, text) {
    const err = await call(method, path, body, text);
    if (err) setMsg({
      ok: false,
      text: err
    });
  }
  if (!accounts || !departments) return /*#__PURE__*/React.createElement(EmptyNote, null, loadError || "Loading the accounts…");
  const departmentOf = a => DEP.findDepartment(departments.departments, a.department);
  const usernameOf = f => SA.isScoped(f.role) ? SA.usernameFromId(f.username) : SA.normalizeUsername(f.username);
  // The Deans and Program Chairs of a checked list, and a changed list of departments: null when done, otherwise the reason.
  async function makeChairs(rows) {
    try {
      const r = await api.send("POST", "/api/chair-accounts", {
        rows
      });
      setAccounts(r.accounts);
      setModal(null);
      loadLog();
      if (r.newAccounts.length) onNewAccounts(r.newAccounts, false);
      return null;
    } catch (e) {
      const why = reasonOf(e);
      return why && e.body && e.body.errors ? why + " " + e.body.errors.slice(0, 3).map(x => rows[x.row - 1].name + ": " + x.message).join(" ") : why;
    }
  }
  async function saveDepartments(list) {
    try {
      const r = await api.send("PUT", "/api/departments", {
        departments: list,
        was: departments.departments
      });
      setDepartments(r);
      onDataVersion(r.baseVersion, r.version);
      setModal(null);
      setMsg({
        ok: true,
        text: "Saved the departments."
      });
      loadLog();
      return null;
    } catch (e) {
      if (e.body && e.body.departments) {
        setDepartments({
          ...departments,
          departments: e.body.departments
        });
        setModal(null);
        setMsg({
          ok: false,
          text: e.message
        });
        return null;
      }
      return reasonOf(e);
    }
  }
  // One step for several accounts: post(path) -> the server's answer, or null after showing the reason.
  async function several(path) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.send("POST", path);
      setAccounts(r.accounts);
      loadLog();
      return r;
    } catch (e) {
      const why = reasonOf(e);
      if (why) setMsg({
        ok: false,
        text: why
      });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const people = n => countOf(n, "teacher");
  async function makeForAll() {
    const r = await several("/api/teacher-accounts");
    if (r && r.newAccounts.length) onNewAccounts(r.newAccounts, false);else if (r) setMsg({
      ok: true,
      text: "Everyone in the Faculty list already has an account."
    });
  }
  async function newListFor(n) {
    if (!confirm("Make new temporary passwords for " + people(n) + "?\n\nThe ones they were given stop working, and anyone who is choosing a password right now is signed out. You get the new list to hand out.")) return;
    const r = await several("/api/teacher-accounts/passwords");
    if (r && r.newAccounts.length) onNewAccounts(r.newAccounts, true);else if (r) setMsg({
      ok: true,
      text: "Everyone has chosen their own password by now."
    });
  }
  async function deleteUnlinked(list) {
    if (!confirm("Delete " + countOf(list.length, "account") + " that " + (list.length === 1 ? "belongs" : "belong") + " to nobody in the Faculty list?\n\n" + list.slice(0, 15).map(a => a.name + " (" + a.username + ")").join("\n") + (list.length > 15 ? "\nand " + (list.length - 15) + " more" : "") + "\n\nThis cannot be undone: they can no longer sign in. A teacher who comes back gets a new account.")) return;
    const r = await several("/api/teacher-accounts/delete-unlinked");
    if (r) setMsg({
      ok: true,
      text: "Deleted " + countOf(r.deleted, "account") + "."
    });
  }
  const shown = SA.filterAccounts(accounts, filter, {
    faculty,
    departments: departments.departments
  });
  const filtered = Object.keys(NO_ACCOUNT_FILTER).some(k => filter[k]);
  const setOne = (key, value) => setFilter(f => ({
    ...f,
    [key]: value
  }));
  const clearFilters = () => setFilter(NO_ACCOUNT_FILTER);
  const without = dataReady ? SA.teacherAccountPlan(faculty, accounts).need : [];
  const waiting = accounts.filter(a => a.role === "faculty" && a.mustChangePassword && !a.disabled && SA.linkedFaculty(a, faculty));
  const unlinked = accounts.filter(a => a.role === "faculty" && !SA.linkedFaculty(a, faculty)); // turned off or not
  const noDepartment = accounts.filter(a => SA.isScoped(a.role) && !a.disabled && !departmentOf(a)); // Deans and Program Chairs without a department
  // For someone who lost their phone: they sign in with only their password until they turn it on again.
  function turnOffTwoStep(a) {
    const err = SA.checkChange(accounts, me.id, a.id, {
      kind: "twoStep"
    });
    if (err) {
      setMsg({
        ok: false,
        text: err
      });
      return;
    }
    if (!confirm("Turn off two-step sign-in for “" + a.username + "” (" + a.name + ")?\n\nDo this when they have lost their phone. They will sign in with only their password until they turn it on again in Settings.")) return;
    act("POST", "/api/accounts/" + a.id + "/two-step-off", {}, "Turned off two-step sign-in for “" + a.username + "”");
  }
  function toggle(a) {
    const err = a.disabled ? null : SA.checkChange(accounts, me.id, a.id, {
      kind: "disable"
    });
    if (err) {
      setMsg({
        ok: false,
        text: err
      });
      return;
    }
    act("POST", "/api/accounts/" + a.id + "/disabled", {
      disabled: !a.disabled
    }, (a.disabled ? "Turned on" : "Turned off") + " the account “" + a.username + "”");
  }
  function remove(a) {
    const err = SA.checkChange(accounts, me.id, a.id, {
      kind: "delete"
    });
    if (err) {
      setMsg({
        ok: false,
        text: err
      });
      return;
    }
    if (!confirm("Delete the account “" + a.username + "” (" + a.name + ")? They will no longer be able to sign in. This cannot be undone.")) return;
    act("DELETE", "/api/accounts/" + a.id, {}, "Deleted the account “" + a.username + "”");
  }
  const noteBtn = "shrink-0 text-sm font-medium px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:border-amber-400 hover:bg-amber-50 text-slate-800 disabled:opacity-60";
  // The To do fold: today's notes, one row each, with the same words and buttons. tone: the icon's colour.
  const todos = [SA.managerCount(accounts) <= 1 && {
    key: "one",
    tone: "warn",
    text: "Only one account can manage accounts. If its password is forgotten, nobody can reset it. Add a second Super Admin account."
  }, unlinked.length > 0 && {
    key: "unlinked",
    tone: "bad",
    text: /*#__PURE__*/React.createElement(React.Fragment, null, countOf(unlinked.length, "teacher account"), " ", unlinked.length === 1 ? "is" : "are", " not linked to anyone in the Faculty list (", unlinked.slice(0, 12).map(a => a.username).join(", "), unlinked.length > 12 ? ", and " + (unlinked.length - 12) + " more" : "", ").", " ", unlinked.length === 1 ? "That person sees" : "They see", " no schedule until you edit the account and choose the teacher. If ", unlinked.length === 1 ? "that person has" : "they have", " left, delete ", unlinked.length === 1 ? "it" : "them", "."),
    button: /*#__PURE__*/React.createElement("button", {
      disabled: busy,
      onClick: () => deleteUnlinked(unlinked),
      className: noteBtn
    }, "Delete ", countOf(unlinked.length, "account"), " that ", unlinked.length === 1 ? "belongs" : "belong", " to nobody")
  }, noDepartment.length > 0 && {
    key: "nodept",
    tone: "warn",
    text: /*#__PURE__*/React.createElement(React.Fragment, null, SA.roleCount(noDepartment.map(a => a.role)), " ", noDepartment.length === 1 ? "has" : "have", " no department yet (", noDepartment.slice(0, 12).map(a => a.username).join(", "), noDepartment.length > 12 ? ", and " + (noDepartment.length - 12) + " more" : "", "), so there is nothing for ", noDepartment.length === 1 ? "that person" : "them", " to see. Open the account and press Edit to choose one.")
  }, without.length > 0 && {
    key: "without",
    tone: "info",
    text: people(without.length) + " in the Faculty list " + (without.length === 1 ? "has" : "have") + " no account yet.",
    button: /*#__PURE__*/React.createElement("button", {
      disabled: busy,
      onClick: makeForAll,
      className: noteBtn
    }, busy ? "Working…" : without.length === 1 ? "Make the account" : "Make their accounts")
  }, waiting.length > 0 && {
    key: "waiting",
    tone: "info",
    text: people(waiting.length) + " " + (waiting.length === 1 ? "has" : "have") + " not chosen their own password yet. If the list or a slip was lost, make a new one.",
    button: /*#__PURE__*/React.createElement("button", {
      disabled: busy,
      onClick: () => newListFor(waiting.length),
      className: noteBtn
    }, busy ? "Working…" : "Make a new list for them")
  }, !SA.can(me.role, "manageAdmins") && {
    key: "admins",
    tone: "info",
    text: "Only a Super Admin can add a Super Admin or change a Super Admin's account (including resetting its password)."
  }].filter(Boolean);
  const groups = [{
    key: "admin",
    title: "Super Admins",
    sub: "They manage everything, including accounts.",
    icon: IconKey,
    tone: "amber",
    list: shown.filter(a => a.role === "admin")
  }, {
    key: "scoped",
    title: "Deans and Program Chairs",
    sub: "Each sees only their department.",
    icon: IconBuilding,
    tone: "info",
    list: shown.filter(a => SA.isScoped(a.role))
  }, {
    key: "faculty",
    title: "Teachers",
    sub: "Each sees only their own classes.",
    icon: IconUsers,
    tone: "ok",
    list: shown.filter(a => a.role === "faculty")
  }, {
    key: "other",
    title: "Role removed",
    sub: "Open the account to choose a new role for it, or delete it.",
    icon: IconAlert,
    tone: "warn",
    list: shown.filter(a => a.role !== "admin" && a.role !== "faculty" && !SA.isScoped(a.role))
  }].filter(g => g.list.length);
  const opened = openId && accounts.find(a => a.id === openId);
  const listed = listKey && groups.find(g => g.key === listKey);
  const row = a => /*#__PURE__*/React.createElement(AccountRow, {
    key: a.id,
    a: a,
    me: me,
    faculty: faculty,
    departmentOf: departmentOf,
    onOpen: () => setOpenId(a.id)
  });
  const more = [SA.can(me.role, "editDepartments") && {
    label: "Departments…",
    icon: IconBuilding,
    onClick: () => {
      setMsg(null);
      setModal({
        kind: "departments"
      });
    }
  }, {
    label: "Deans and Program Chairs from Excel…",
    icon: IconUpload,
    onClick: () => {
      setMsg(null);
      setModal({
        kind: "chairs"
      });
    }
  }, canLog && {
    label: "Download the security log (CSV)",
    icon: IconDownload,
    onClick: () => exportSecurityLog(securityLog || [])
  }].filter(Boolean);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-4"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Accounts",
    sub: countOf(accounts.length, "person", "people") + " can sign in. The role decides which pages they see; a Dean or Program Chair sees only their department."
  }, /*#__PURE__*/React.createElement(MenuButton, {
    label: "More",
    items: more
  }), /*#__PURE__*/React.createElement(AddButton, {
    onClick: () => {
      setMsg(null);
      setModal({
        kind: "add"
      });
    },
    label: "Add account"
  })), msg && /*#__PURE__*/React.createElement("div", {
    role: msg.ok ? "status" : "alert",
    className: "rounded-xl px-4 py-3 text-sm border" + (msg.ok ? " bg-emerald-50 border-emerald-100 text-emerald-800" : " bg-rose-50 border-rose-100 text-rose-800")
  }, msg.text), todos.length > 0 && /*#__PURE__*/React.createElement(Accordion, {
    title: "To do",
    icon: IconAlert,
    defaultOpen: true,
    summary: /*#__PURE__*/React.createElement("span", {
      className: "text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700"
    }, todos.length)
  }, /*#__PURE__*/React.createElement("ul", {
    className: "divide-y divide-slate-100 -mx-4 -mb-4"
  }, todos.map(t => /*#__PURE__*/React.createElement("li", {
    key: t.key,
    role: "note",
    className: "flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3"
  }, /*#__PURE__*/React.createElement(IconChip, {
    icon: IconAlert,
    tone: t.tone
  }), /*#__PURE__*/React.createElement("span", {
    className: "flex-1 text-sm text-slate-700"
  }, t.text), t.button)))), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2"
  }, /*#__PURE__*/React.createElement(FiltersButton, {
    onClick: () => setFiltersOpen(true),
    count: ["role", "department", "status"].filter(k => filter[k]).length
  }), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500",
    "aria-live": "polite"
  }, "Showing ", shown.length, " of ", accounts.length), filtered && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: clearFilters,
    className: "text-xs font-medium text-blue-800 hover:underline"
  }, "Clear filters")), groups.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl border border-slate-100 px-6 py-8 text-center text-sm text-slate-500"
  }, "No account matches these filters. ", /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: clearFilters,
    className: "font-medium text-blue-800 hover:underline"
  }, "Clear filters")), groups.map(g => /*#__PURE__*/React.createElement(DetailCard, {
    key: g.key,
    icon: g.icon,
    tone: g.tone,
    title: g.title,
    summary: g.sub,
    headerExtra: /*#__PURE__*/React.createElement("span", {
      className: "text-sm text-slate-500 tabular-nums"
    }, g.list.length)
  }, /*#__PURE__*/React.createElement("div", {
    className: "-mx-5 -mt-4 -mb-[18px] divide-y divide-[#EEF1F6]"
  }, g.list.slice(0, ACCOUNT_CARD_ROWS).map(row), g.list.length > ACCOUNT_CARD_ROWS && /*#__PURE__*/React.createElement("div", {
    className: "px-5 py-3"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setListKey(g.key),
    className: OV_LINK
  }, "Show all ", g.list.length, "\u2026"))))), canLog && /*#__PURE__*/React.createElement(SecurityLogCard, {
    log: securityLog || []
  }), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Passwords are never stored, only a scrambled form of them. ", /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setAboutOpen(true),
    className: OV_LINK + " text-xs"
  }, "How accounts are kept")), filtersOpen && /*#__PURE__*/React.createElement(FiltersModal, {
    onClose: () => setFiltersOpen(false),
    onClear: () => setFilter({
      ...NO_ACCOUNT_FILTER,
      text: filter.text
    })
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Role"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.role,
    onChange: e => setOne("role", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All roles"), ROLES.map(r => /*#__PURE__*/React.createElement("option", {
    key: r.key,
    value: r.key
  }, r.label)))), /*#__PURE__*/React.createElement(Field, {
    label: "Department (of a Dean or Program Chair)"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.department,
    onChange: e => setOne("department", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All departments"), departments.departments.map(d => /*#__PURE__*/React.createElement("option", {
    key: d.id,
    value: d.id
  }, d.name)), /*#__PURE__*/React.createElement("option", {
    value: "none"
  }, "No department"))), /*#__PURE__*/React.createElement(Field, {
    label: "Status"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.status,
    onChange: e => setOne("status", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All statuses"), ACCOUNT_STATUS_FILTERS.map(([v, label]) => /*#__PURE__*/React.createElement("option", {
    key: v,
    value: v
  }, label))))), listed && !opened && /*#__PURE__*/React.createElement(AccountListModal, {
    title: listed.title,
    accounts: listed.list,
    row: row,
    onClose: () => setListKey(null)
  }), opened && !modal && /*#__PURE__*/React.createElement(AccountActionsModal, {
    a: opened,
    me: me,
    faculty: faculty,
    departmentOf: departmentOf,
    onClose: () => setOpenId(null),
    onEdit: () => {
      setOpenId(null);
      setListKey(null);
      setMsg(null);
      setModal({
        kind: "edit",
        account: opened
      });
    },
    onReset: () => {
      setOpenId(null);
      setListKey(null);
      setMsg(null);
      setModal({
        kind: "reset",
        account: opened
      });
    },
    onTwoStepOff: () => {
      setOpenId(null);
      setListKey(null);
      turnOffTwoStep(opened);
    },
    onToggle: () => {
      setOpenId(null);
      setListKey(null);
      toggle(opened);
    },
    onDelete: () => {
      setOpenId(null);
      setListKey(null);
      remove(opened);
    }
  }), aboutOpen && /*#__PURE__*/React.createElement(Modal, {
    title: "How accounts are kept",
    onClose: () => setAboutOpen(false)
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 leading-relaxed"
  }, "Passwords are never stored, only a scrambled form of them (PBKDF2). Accounts are kept by the SchedWiseAI server, apart from the school's data: Reset Data and restoring a backup do not change them, and uploading a school's workbook only adds accounts for teachers, Deans and Program Chairs who have none (and lets one follow a changed name). A password reset, turning an account off, deleting it and another department sign that person out at once. To change your own password or turn on two-step sign-in, open Settings.")), modal && modal.kind === "add" && /*#__PURE__*/React.createElement(AccountModal, {
    accounts: accounts,
    me: me,
    faculty: faculty,
    departments: departments.departments,
    onClose: () => setModal(null),
    onSave: f => call("POST", "/api/accounts", f, "Created the account “" + usernameOf(f) + "” (" + roleLabelOf(f.role) + ")")
  }), modal && modal.kind === "chairs" && /*#__PURE__*/React.createElement(ChairsModal, {
    departments: departments.departments,
    accounts: accounts,
    teachers: dataReady ? faculty : NO_TEACHERS,
    onMake: makeChairs,
    onClose: () => setModal(null)
  }), modal && modal.kind === "departments" && /*#__PURE__*/React.createElement(DepartmentsModal, {
    departments: departments.departments,
    programs: departments.programs,
    accounts: accounts,
    onSave: saveDepartments,
    onClose: () => setModal(null)
  }), modal && modal.kind === "edit" && /*#__PURE__*/React.createElement(AccountModal, {
    initial: modal.account,
    accounts: accounts,
    me: me,
    faculty: faculty,
    departments: departments.departments,
    onClose: () => setModal(null),
    onSave: f => call("PUT", "/api/accounts/" + modal.account.id, f, "Updated the account “" + modal.account.username + "”")
  }), modal && modal.kind === "reset" && /*#__PURE__*/React.createElement(ResetPasswordModal, {
    account: modal.account,
    accounts: accounts,
    me: me,
    onClose: () => setModal(null),
    onSave: password => call("POST", "/api/accounts/" + modal.account.id + "/password", {
      password
    }, "Reset the password of “" + modal.account.username + "”")
  }));
}
const NO_TEACHERS = []; // the Faculty list is only the first visit's sample

// The kinds of entries in the security log (its "What" column and filter). Refused: a Dean or Program Chair reached outside their
// department.
const SECURITY_KINDS = ["Sign-in", "Failed sign-in", "Locked out", "Refused", "Sign-out", "Password", "Two-step", "Account", "Schedule", "Data", "Backup", "Privacy"];
const securityKindCls = k => k === "Failed sign-in" || k === "Locked out" || k === "Refused" ? "bg-rose-50 text-rose-700" : k === "Sign-in" ? "bg-emerald-50 text-emerald-700" : k === "Sign-out" ? "bg-slate-100 text-slate-600" : "bg-blue-50 text-blue-800";

// SecurityLogCard (Accounts page, Super Admin): who signed in, who failed and why, who was
// locked out, and who changed accounts, approved things or replaced the data. Kept by the server
// apart from the school's data, newest first, the newest 500. The card shows the 3 newest;
// "Show all…" opens SecurityLogModal (kind, search, pages). The CSV is under the page's More.
const logWhen = iso => new Date(iso).toLocaleString();
function exportSecurityLog(rows) {
  downloadCSV("SchedWiseAI-security-log-" + new Date().toISOString().slice(0, 10) + ".csv", ["When", "Who", "What", "Details"], rows.map(e => [logWhen(e.at), e.who || "—", e.kind, e.detail]));
}
function SecurityLogTable({
  rows
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-xs text-slate-500 border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("th", {
    className: "px-5 py-3 font-medium"
  }, "When"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Who"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "What"), /*#__PURE__*/React.createElement("th", {
    className: "px-5 py-3 font-medium min-w-[16rem]"
  }, "Details"))), /*#__PURE__*/React.createElement("tbody", null, rows.map(e => /*#__PURE__*/React.createElement("tr", {
    key: e.id,
    className: "border-b border-slate-50 last:border-0 align-top"
  }, /*#__PURE__*/React.createElement("td", {
    className: "px-5 py-2.5 text-xs text-slate-500 whitespace-nowrap"
  }, logWhen(e.at)), /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2.5 font-mono text-xs text-slate-700 whitespace-nowrap"
  }, e.who || "—"), /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "inline-block text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap " + securityKindCls(e.kind)
  }, e.kind)), /*#__PURE__*/React.createElement("td", {
    className: "px-5 py-2.5 text-slate-600"
  }, e.detail))))));
}
function SecurityLogModal({
  log,
  onClose
}) {
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = log.filter(e => (!kind || e.kind === kind) && words.every(w => (e.who + " " + e.kind + " " + e.detail).toLowerCase().includes(w)));
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Security log (" + log.length + ")",
    onClose: onClose,
    wide: "table"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col sm:flex-row gap-2 mb-3"
  }, /*#__PURE__*/React.createElement("select", {
    "aria-label": "Kind",
    value: kind,
    onChange: e => setKind(e.target.value),
    className: inputCls + " sm:w-48"
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All kinds"), SECURITY_KINDS.map(k => /*#__PURE__*/React.createElement("option", {
    key: k,
    value: k
  }, k))), /*#__PURE__*/React.createElement("input", {
    "aria-label": "Search the security log",
    placeholder: "Search who or what\u2026",
    value: q,
    onChange: e => setQ(e.target.value),
    className: inputCls
  })), rows.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-400 py-6 text-center"
  }, log.length ? "Nothing matches." : "Nothing recorded yet.") : /*#__PURE__*/React.createElement(Paged, {
    key: kind + "|" + q,
    items: rows,
    per: 25,
    label: "Security log pages"
  }, items => /*#__PURE__*/React.createElement("div", {
    className: "border border-slate-100 rounded-xl overflow-hidden"
  }, /*#__PURE__*/React.createElement(SecurityLogTable, {
    rows: items
  }))));
}
function SecurityLogCard({
  log
}) {
  const [open, setOpen] = useState(false);
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(DetailCard, {
    icon: IconLock,
    title: "Security log",
    summary: "Sign-ins, failed sign-ins, lockouts, refusals and important changes, recorded by the server, newest first. The newest 500 are kept.",
    headerExtra: /*#__PURE__*/React.createElement("span", {
      className: "text-sm text-slate-500 tabular-nums"
    }, log.length)
  }, /*#__PURE__*/React.createElement("div", {
    className: "-mx-5 -mt-4 -mb-[18px]"
  }, log.length ? /*#__PURE__*/React.createElement(SecurityLogTable, {
    rows: log.slice(0, ACCOUNT_CARD_ROWS)
  }) : /*#__PURE__*/React.createElement("p", {
    className: "px-5 py-6 text-center text-sm text-slate-400"
  }, "Nothing recorded yet."), log.length > ACCOUNT_CARD_ROWS && /*#__PURE__*/React.createElement("div", {
    className: "px-5 py-3 border-t border-[#EEF1F6]"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setOpen(true),
    className: OV_LINK
  }, "Show all ", log.length, "\u2026")))), open && /*#__PURE__*/React.createElement(SecurityLogModal, {
    log: log,
    onClose: () => setOpen(false)
  }));
}

// YourAccountCard (Settings, every role): who is signed in, changing one's own password, and
// two-step sign-in. The server checks the current password: a wrong one counts toward the
// lockout like one at the sign-in screen, and the fifth in a row signs the person out
// (onSignedOut), so a computer left signed in cannot be used to guess it. onSession gets the
// server's answer after a change.
function YourAccountCard({
  bare,
  me,
  onSession,
  onSignedOut
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const err = (!current ? "Enter your current password." : "") || SA.checkPassword(next, me.username) || (next !== confirm ? "The two new passwords do not match." : "") || (next === current ? "The new password must be different from the current one." : "");
    if (err) {
      setMsg({
        ok: false,
        text: err
      });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const s = await api.send("POST", "/api/me/password", {
        current,
        next
      });
      setBusy(false);
      setCurrent("");
      setNext("");
      setConfirm("");
      onSession(s);
      setMsg({
        ok: true,
        text: "Your password has been changed."
      });
    } catch (e2) {
      setBusy(false);
      setCurrent("");
      if (e2.body && e2.body.signedOut) onSignedOut(e2.message);else setMsg({
        ok: false,
        text: e2.message
      });
    }
  }
  return /*#__PURE__*/React.createElement("div", {
    className: bare ? "" : "bg-white rounded-2xl p-5 sm:p-8 shadow-sm border border-slate-100"
  }, !bare && /*#__PURE__*/React.createElement("h2", {
    className: "font-semibold text-slate-900"
  }, "Your account"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mt-1"
  }, me.name, " \xB7 ", /*#__PURE__*/React.createElement("span", {
    className: "font-mono text-xs"
  }, me.username), " \xB7 ", roleLabelOf(me.role)), /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true,
    className: "mt-4 grid grid-cols-1 sm:grid-cols-3 gap-x-3"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Current password"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: current,
    onChange: e => setCurrent(e.target.value),
    autoComplete: "current-password"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "New password"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: next,
    onChange: e => setNext(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "New password again"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: confirm,
    onChange: e => setConfirm(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement("div", {
    className: "sm:col-span-3"
  }, msg && /*#__PURE__*/React.createElement("div", {
    role: msg.ok ? "status" : "alert",
    className: "text-sm rounded-lg px-3 py-2 mb-2 " + (msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, msg.text), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60"
  }, busy ? "Saving…" : "Change password"))), /*#__PURE__*/React.createElement(TwoStepSection, {
    me: me,
    onSession: onSession,
    onSignedOut: onSignedOut
  }));
}

// The QR code library (vendor/qrcode.min.js, qrcode-generator, about 20 KB) is loaded the first
// time someone turns on two-step sign-in, like the spreadsheet library, so normal page loads
// stay fast. If it cannot be loaded, the setup key alone is shown, which works just as well.
let qrLibraryPromise = null;
function loadQrLibrary() {
  if (typeof window.qrcode === "function") return Promise.resolve(window.qrcode);
  if (!qrLibraryPromise) {
    qrLibraryPromise = new Promise((resolve, reject) => {
      const failed = () => {
        qrLibraryPromise = null;
        reject(new Error("The QR code library could not be loaded."));
      };
      const s = document.createElement("script");
      s.src = "vendor/qrcode.min.js";
      s.onload = () => typeof window.qrcode === "function" ? resolve(window.qrcode) : failed();
      s.onerror = failed;
      document.head.appendChild(s);
    });
  }
  return qrLibraryPromise;
}

// QrCode: `text` as a QR code (the library must be loaded), drawn as one SVG path: black squares
// on white, with the four-square quiet zone around it that the QR standard asks for.
function QrCode({
  text,
  label
}) {
  const drawing = useMemo(() => {
    try {
      const qr = window.qrcode(0, "M"); // 0: the smallest size that fits; "M": still readable with about 15% damaged
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount(),
        quiet = 4;
      let d = "";
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + quiet) + " " + (r + quiet) + "h1v1h-1z";
      return {
        size: n + 2 * quiet,
        d
      };
    } catch (e) {
      return null;
    } // nothing is drawn; the setup key is still there
  }, [text]);
  if (!drawing) return null;
  return /*#__PURE__*/React.createElement("svg", {
    role: "img",
    "aria-label": label,
    viewBox: "0 0 " + drawing.size + " " + drawing.size,
    shapeRendering: "crispEdges",
    className: "w-48 h-48 shrink-0 bg-white rounded-lg border border-slate-200"
  }, /*#__PURE__*/React.createElement("path", {
    d: drawing.d,
    fill: "#000"
  }));
}

// SetupKeyStep (turning on two-step sign-in, step 1): a QR code to scan and the 32-letter key to
// type instead. The QR code holds the same key as an otpauth:// link (SA.otpauthUri), which the
// apps read to add "SchedWiseAI (username)". Until the QR library is loaded, or if it cannot be,
// only the key is shown, and the words say so.
function SetupKeyStep({
  setupKey,
  username
}) {
  const [qr, setQr] = useState(typeof window.qrcode === "function" ? "ready" : "loading");
  useEffect(() => {
    if (qr === "ready") return undefined;
    let live = true;
    loadQrLibrary().then(() => {
      if (live) setQr("ready");
    }, () => {
      if (live) setQr("failed");
    });
    return () => {
      live = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return /*#__PURE__*/React.createElement("li", null, "On your phone, open the authenticator app and add an account.", " ", qr === "ready" ? /*#__PURE__*/React.createElement(React.Fragment, null, "Scan this QR code, or choose ", /*#__PURE__*/React.createElement("strong", null, "Enter a setup key"), ", name it SchedWiseAI and type the key (choose ", /*#__PURE__*/React.createElement("strong", null, "Time based"), " if asked):") : /*#__PURE__*/React.createElement(React.Fragment, null, "Choose ", /*#__PURE__*/React.createElement("strong", null, "Enter a setup key"), ", name it SchedWiseAI, and type this key (choose ", /*#__PURE__*/React.createElement("strong", null, "Time based"), " if asked):"), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col sm:flex-row sm:items-center gap-3 mt-2"
  }, qr === "ready" && /*#__PURE__*/React.createElement(QrCode, {
    text: SA.otpauthUri(setupKey, username),
    label: "QR code for two-step sign-in"
  }), /*#__PURE__*/React.createElement("code", {
    "aria-label": "Setup key",
    className: "block select-all font-mono text-base tracking-wider text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2"
  }, setupKey.match(/.{1,4}/g).join(" "))));
}

// TwoStepSection (Settings → Your account): turns two-step sign-in on or off for oneself.
// Both start by asking for the current password, so someone at a computer left signed in can
// neither turn it off nor tie the account to their own phone. The server checks it: a wrong
// password counts toward the lockout, like one at the sign-in screen.
// On: only after the password does the server make a new random key, shown here as a QR code
// and as 32 letters (see SetupKeyStep), and a code from the app must prove it was added
// correctly before the server saves anything.
function TwoStepSection({
  me,
  onSession,
  onSignedOut
}) {
  // mode: null (nothing open), "confirm-on" (password, before turning on), "setup" (the key is
  // shown, waiting for a code) or "confirm-off" (password, before turning off).
  const [mode, setMode] = useState(null);
  const [setupKey, setSetupKey] = useState(null); // the new key during "setup", or null
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const on = !!me.twoStep;
  function close() {
    setMode(null);
    setSetupKey(null);
    setCode("");
    setPassword("");
  }
  function failed(e) {
    if (e.body && e.body.signedOut) onSignedOut(e.message);else setMsg({
      ok: false,
      text: e.message
    });
  }
  // One step on the server; `done(answer)` runs when it worked.
  async function step(path, body, done) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.send("POST", path, body);
      setBusy(false);
      done(r);
    } catch (e) {
      setBusy(false);
      failed(e);
    }
  }
  function confirmPasswordForOn(e) {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setMsg({
        ok: false,
        text: "Enter your password."
      });
      return;
    }
    const typed = password;
    setPassword("");
    step("/api/me/two-step/start", {
      password: typed
    }, r => {
      setSetupKey(r.secret);
      setCode("");
      setMode("setup");
    }); // the key is made only now
  }
  function confirmOn(e) {
    e.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) {
      setMsg({
        ok: false,
        text: "Type the 6 digits the app shows."
      });
      return;
    }
    step("/api/me/two-step/confirm", {
      code
    }, s => {
      onSession(s);
      close();
      setMsg({
        ok: true,
        text: "Two-step sign-in is on. From now on, signing in also asks for the code from your app."
      });
    });
  }
  function confirmOff(e) {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setMsg({
        ok: false,
        text: "Enter your password."
      });
      return;
    }
    const typed = password;
    setPassword("");
    step("/api/me/two-step/off", {
      password: typed
    }, s => {
      onSession(s);
      close();
      setMsg({
        ok: true,
        text: "Two-step sign-in is off. Signing in now asks only for your password."
      });
    });
  }
  const smallBtn = "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50";
  const darkBtn = "bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60";
  const open = next => {
    setMode(next);
    setPassword("");
    setMsg(null);
  };
  // The password form both modes share (a plain function, not a component, so the box keeps focus while typing).
  const passwordForm = (onSubmit, submitLabel, note) => /*#__PURE__*/React.createElement("form", {
    onSubmit: onSubmit,
    noValidate: true,
    className: "mt-3"
  }, note && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 mb-2"
  }, note), /*#__PURE__*/React.createElement("div", {
    className: "max-w-xs"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Your password"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "current-password"
  }))), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: darkBtn
  }, busy ? "Checking…" : submitLabel), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      close();
      setMsg(null);
    },
    className: smallBtn
  }, "Cancel")));
  return /*#__PURE__*/React.createElement("div", {
    className: "mt-6 pt-5 border-t border-slate-100"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2 flex-wrap"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 text-sm"
  }, "Two-step sign-in"), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-medium px-2 py-0.5 rounded-full " + (on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")
  }, on ? "On" + (me.twoStepSince ? " since " + new Date(me.twoStepSince).toLocaleDateString() : "") : "Off")), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mt-1 leading-relaxed"
  }, on ? "Signing in asks for your password and the 6-digit code from the authenticator app on your phone. If you lose your phone, a Super Admin can turn it off for you." : "Add a second step after your password: a 6-digit code from an authenticator app on your phone (Google Authenticator, Microsoft Authenticator or similar), which changes every 30 seconds. Someone who learns your password still cannot sign in without your phone."), msg && /*#__PURE__*/React.createElement("div", {
    role: msg.ok ? "status" : "alert",
    className: "text-sm rounded-lg px-3 py-2 mt-3 " + (msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, msg.text), !on && !mode && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => open("confirm-on"),
    className: darkBtn + " mt-3"
  }, "Turn on two-step sign-in"), !on && mode === "confirm-on" && passwordForm(confirmPasswordForOn, "Continue", "First, enter your password to confirm it is you."), !on && mode === "setup" && setupKey && /*#__PURE__*/React.createElement("form", {
    onSubmit: confirmOn,
    noValidate: true,
    className: "mt-3 space-y-3"
  }, /*#__PURE__*/React.createElement("ol", {
    className: "list-decimal pl-5 text-sm text-slate-600 space-y-2"
  }, /*#__PURE__*/React.createElement(SetupKeyStep, {
    setupKey: setupKey,
    username: me.username
  }), /*#__PURE__*/React.createElement("li", null, "Type the 6-digit code the app now shows.")), /*#__PURE__*/React.createElement("div", {
    className: "max-w-xs"
  }, /*#__PURE__*/React.createElement(Field, {
    label: "6-digit code from the app"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls + " font-mono tracking-widest",
    value: code,
    onChange: e => setCode(e.target.value),
    inputMode: "numeric",
    autoComplete: "one-time-code",
    maxLength: 7
  }))), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "submit",
    className: darkBtn
  }, "Confirm and turn on"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => {
      close();
      setMsg(null);
    },
    className: smallBtn
  }, "Cancel"))), on && !mode && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => open("confirm-off"),
    className: smallBtn + " mt-3"
  }, "Turn off two-step sign-in"), on && mode === "confirm-off" && passwordForm(confirmOff, "Turn off"));
}

// GlobalSearch: the search box in the top bar. As the user types it lists matching
// faculty (open their profile), subjects (open the subject), rooms (open the room's week) and, for a Super Admin,
// accounts (open the account on Accounts), up to 5 of each. The list pages have no search box of their own. Arrow keys move through the results, Enter opens one, Esc clears.
// A Faculty Member only searches their OWN classes, and a result opens their schedule.
function GlobalSearch({
  role,
  faculty,
  sections,
  rooms,
  result,
  myFacultyId,
  onOpenFaculty,
  onOpenSection,
  onOpenRoom,
  onOpenMySchedule,
  onOpenAccount
}) {
  const [q, setQ] = useState("");
  const [accounts, setAccounts] = useState(null); // a Super Admin's accounts, loaded fresh when a search starts (the Accounts page has no search box)
  const canAccounts = SA.canSeePage(role, "accounts");
  useEffect(() => {
    if (!q.trim()) setAccounts(null);else if (canAccounts && !accounts) api.get("/api/accounts").then(r => setAccounts(r.accounts), () => setAccounts([]));
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = React.useId();
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...texts) => {
    const t = texts.join(" ").toLowerCase();
    return words.every(w => t.includes(w));
  };
  let groups = [];
  if (words.length) {
    if (role === "faculty") {
      const mine = result ? sections.filter((s, i) => result.genes[i] && result.genes[i].facultyId === myFacultyId) : [];
      groups = [{
        title: "My classes",
        items: mine.filter(s => hit(s.subjectCode, s.subjectName, s.sectionName)).slice(0, 8).map(s => ({
          key: "s" + s.id,
          label: s.subjectCode + " · " + (s.subjectName || ""),
          sub: s.sectionName,
          go: () => onOpenMySchedule()
        }))
      }];
    } else {
      groups = [{
        title: "Faculty",
        items: faculty.filter(f => hit(f.name, f.idNumber || "", f.specializations.join(" "))).slice(0, 5).map(f => ({
          key: "f" + f.id,
          label: f.name,
          sub: (f.idNumber ? f.idNumber + " · " : "") + f.specializations.join(", "),
          go: () => onOpenFaculty(f)
        }))
      }, {
        title: "Subjects",
        items: sections.filter(s => hit(s.subjectCode, s.subjectName, s.sectionName, s.program)).slice(0, 5).map(s => ({
          key: "s" + s.id,
          label: s.subjectCode + " · " + (s.subjectName || ""),
          sub: s.sectionName,
          go: () => onOpenSection(s)
        }))
      }, {
        title: "Rooms",
        items: rooms.filter(r => hit(r.name)).slice(0, 5).map(r => ({
          key: "r" + r.id,
          label: r.name,
          sub: r.capacity + " seats",
          go: () => onOpenRoom(r)
        }))
      }, {
        title: "Accounts",
        items: (canAccounts && accounts ? accounts : []).filter(a => hit(a.name, a.username, roleLabelOf(a.role))).slice(0, 5).map(a => ({
          key: "a" + a.id,
          label: listName(a),
          sub: a.username + " · " + roleLabelOf(a.role),
          go: () => onOpenAccount(a.id)
        }))
      }];
    }
    groups = groups.filter(g => g.items.length);
  }
  const flat = groups.flatMap(g => g.items);
  const choose = item => {
    item.go();
    setQ("");
    setOpen(false);
  };
  function onKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && flat[active]) {
      e.preventDefault();
      choose(flat[active]);
    } else if (e.key === "Escape") {
      setQ("");
      setOpen(false);
    }
  }
  const showList = open && words.length > 0;
  let n = -1;
  return /*#__PURE__*/React.createElement("div", {
    className: "flex-1 relative max-w-xl min-w-0"
  }, /*#__PURE__*/React.createElement(IconSearch, {
    size: 16,
    className: "absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
  }), /*#__PURE__*/React.createElement("input", {
    value: q,
    placeholder: role === "faculty" ? "Search my classes..." : canAccounts ? "Search faculty, subjects, rooms, accounts..." : "Search faculty, subjects, rooms...",
    role: "combobox",
    "aria-expanded": showList,
    "aria-controls": listId,
    "aria-autocomplete": "list",
    "aria-label": "Search",
    "aria-activedescendant": showList && flat[active] ? listId + "-" + active : undefined,
    onChange: e => {
      setQ(e.target.value);
      setOpen(true);
      setActive(0);
    },
    onFocus: () => setOpen(true),
    onBlur: () => setTimeout(() => setOpen(false), 150),
    onKeyDown: onKeyDown,
    className: "w-full pl-10 pr-4 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
  }), showList && /*#__PURE__*/React.createElement("div", {
    id: listId,
    role: "listbox",
    className: "absolute left-0 right-0 mt-2 bg-white rounded-xl shadow-lg border border-slate-100 z-50 max-h-96 overflow-y-auto py-1"
  }, flat.length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "px-4 py-3 text-sm text-slate-500"
  }, "No matches for \"", q.trim(), "\"."), groups.map(g => /*#__PURE__*/React.createElement("div", {
    key: g.title,
    role: "group",
    "aria-label": g.title
  }, /*#__PURE__*/React.createElement("div", {
    className: "px-4 pt-2 pb-1 text-[12px] font-semibold uppercase tracking-wide text-slate-400"
  }, g.title), g.items.map(item => {
    n++;
    const i = n;
    return /*#__PURE__*/React.createElement("div", {
      key: item.key,
      id: listId + "-" + i,
      role: "option",
      "aria-selected": i === active,
      onMouseDown: e => {
        e.preventDefault();
        choose(item);
      },
      onMouseEnter: () => setActive(i),
      className: "px-4 py-2 cursor-pointer " + (i === active ? "bg-amber-50" : "")
    }, /*#__PURE__*/React.createElement("div", {
      className: "text-sm text-slate-900 truncate"
    }, item.label), item.sub && /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-500 truncate"
    }, item.sub));
  })))));
}

// Toast: a short message at the bottom of the screen that tells the user what just
// happened and what comes next (for example after a save). It closes by
// itself after 8 seconds or with its close button; screen readers announce it.
function Toast({
  message,
  onClose
}) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 8000);
    return () => clearTimeout(t);
  }, [message]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!message) return null;
  return /*#__PURE__*/React.createElement("div", {
    role: "status",
    "aria-live": "polite",
    className: "no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md bg-[#0b1d4a] text-white text-sm rounded-xl shadow-lg px-4 py-3 flex items-start gap-3"
  }, /*#__PURE__*/React.createElement(IconCheckCircle, {
    size: 18,
    className: "text-amber-400 shrink-0 mt-0.5"
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex-1"
  }, message), /*#__PURE__*/React.createElement("button", {
    onClick: onClose,
    "aria-label": "Close message",
    className: "text-slate-300 hover:text-white shrink-0"
  }, /*#__PURE__*/React.createElement(IconX, {
    size: 16
  })));
}

// Who a notification is for (see SA.canSeeNotification in accounts.js). Schedule news
// (generated, updated, checked, approved or rejected, restored) is for everyone; a notice
// about one teacher's classes or codes carries the teacher's id; anything else is for the staff only.
const SCHEDULE_NEWS = {
  audience: "all"
};

// NotificationPanel: the drop-down list under the bell icon. It gets only the
// notifications this person may see, each with `unread` worked out for this person
// (every account has its own read marks), and shows the 3 newest; "See more…" opens all of them (AllNotificationsModal).
// Clicking one marks it read; "Mark all read" clears the badge; "Clear" empties the list for this person.
const NOTICES_SHOWN = 3;
function NotificationPanel({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClear,
  onSeeAll
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "absolute right-0 top-11 w-80 bg-white rounded-xl shadow-xl border border-slate-100 z-50"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center justify-between px-4 py-3 border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold text-sm text-slate-900"
  }, "Notifications"), notifications.length > 0 && /*#__PURE__*/React.createElement("span", {
    className: "flex gap-3"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onMarkAllRead,
    className: "text-xs text-blue-800 hover:underline"
  }, "Mark all read"), /*#__PURE__*/React.createElement("button", {
    onClick: onClear,
    className: "text-xs text-blue-800 hover:underline"
  }, "Clear"))), notifications.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "px-4 py-8 text-center text-sm text-slate-400"
  }, "No notifications.") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(NoticeList, {
    notifications: notifications.slice(0, NOTICES_SHOWN),
    onMarkRead: onMarkRead
  }), notifications.length > NOTICES_SHOWN && /*#__PURE__*/React.createElement("button", {
    onClick: onSeeAll,
    className: "w-full px-4 py-2.5 border-t border-slate-100 text-sm font-medium text-blue-800 hover:bg-slate-50"
  }, "See more\u2026")));
}
// NoticeList: notifications, each with when it came (the bell, the See more… window). Clicking one marks it read.
function NoticeList({
  notifications,
  onMarkRead
}) {
  const now = new Date();
  return /*#__PURE__*/React.createElement("div", {
    className: "divide-y divide-slate-50"
  }, notifications.map(n => /*#__PURE__*/React.createElement("div", {
    key: n.id,
    onClick: () => onMarkRead(n.id),
    className: "px-4 py-3 text-sm cursor-pointer hover:bg-slate-50 " + (n.unread ? "" : "opacity-60")
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-start gap-2"
  }, n.unread && /*#__PURE__*/React.createElement("span", {
    className: "mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-slate-800"
  }, n.message), /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mt-0.5"
  }, E.shortWhen(n.timestamp, now)))))));
}
// AllNotificationsModal: "See more…": every notification this person may see, 10 a page.
function AllNotificationsModal({
  notifications,
  onMarkRead,
  onClose
}) {
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Notifications",
    onClose: onClose,
    wide: true
  }, notifications.length === 0 ? /*#__PURE__*/React.createElement(EmptyNote, null, "No notifications.") : /*#__PURE__*/React.createElement(Paged, {
    items: notifications,
    per: 10,
    label: "Pages of notifications"
  }, shown => /*#__PURE__*/React.createElement(NoticeList, {
    notifications: shown,
    onMarkRead: onMarkRead
  })));
}
// The notifications a person cleared from their bell, remembered for each account in this browser (like the course
// choice): the notifications themselves are shared, so they stay for everybody else and in the saved data.
const CLEARED_NOTICES_KEY = "schedwiseai_cleared_notices_v1";
function loadClearedNotices(accountId) {
  try {
    const ids = (JSON.parse(localStorage.getItem(CLEARED_NOTICES_KEY) || "{}") || {})[accountId];
    return new Set(Array.isArray(ids) ? ids : []);
  } catch (e) {
    return new Set();
  }
}
function saveClearedNotices(accountId, ids) {
  try {
    const all = JSON.parse(localStorage.getItem(CLEARED_NOTICES_KEY) || "{}") || {};
    all[accountId] = Array.from(ids);
    localStorage.setItem(CLEARED_NOTICES_KEY, JSON.stringify(all));
  } catch (e) {/* storage blocked: they stay cleared until the page is closed */}
}

/* ---------------------------------------------------------------------
   8. CHARTS & CARDS
   Charts are drawn by hand as SVG (no chart library needed).
   --------------------------------------------------------------------- */

// StatCard: a small box with a label and a big number.
function StatCard({
  label,
  value,
  sub,
  color
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl p-5 shadow-sm border border-slate-100"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-slate-400 text-xs font-medium mb-1"
  }, label), /*#__PURE__*/React.createElement("div", {
    className: "text-2xl font-bold",
    style: {
      color: color || "#0f172a"
    }
  }, value), sub && /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mt-1"
  }, sub));
}

// ---------------------------------------------------------------------
// ConvergenceChart — the AI's learning curve for one run.
//   Gold line  (LEFT scale):  score of the BEST schedule in each generation.
//   Blue line  (RIGHT scale): AVERAGE score of all candidate schedules.
// Each line has its OWN vertical scale. The average starts far below zero
// (random candidates full of conflicts), which would otherwise flatten the
// best line so its improvement couldn't be seen.
// Axis numbers come from niceTicks(), which picks round values (0, 10, 20...).
// ---------------------------------------------------------------------

// niceTicks(min, max, count): about `count` evenly spaced round numbers that
// cover min..max, e.g. niceTicks(24.8, 44.1, 4) -> [20, 25, 30, 35, 40, 45].
function niceTicks(min, max, count) {
  if (!isFinite(min) || !isFinite(max)) return [0, 1];
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const rough = (max - min) / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(st => st >= rough);
  const start = Math.floor(min / step) * step,
    end = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step * 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

// Score as text: typographic minus, thousands separators, "k" for big numbers
// on the axes (e.g. −1,269.7 in text, −1.2k on an axis).
function fmtScore(v, compact) {
  const sign = v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (compact && a >= 1000) return sign + (a / 1000).toFixed(a >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k";
  if (compact) return sign + a.toLocaleString("en-US", {
    maximumFractionDigits: 2
  }); // axis ticks such as 4.75
  const r = Math.round(a * 10) / 10;
  return sign + (Number.isInteger(r) ? r.toLocaleString("en-US") : r.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }));
}

// useElementWidth(fallback): returns [ref, width] — the live pixel width of the
// element `ref` is attached to (it updates when the window is resized). Used so
// the chart is drawn at its real size: a fixed, compact height, with text that
// stays the same readable size on any screen.
function useElementWidth(fallback) {
  const ref = useRef(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || fallback);
    update();
    if (typeof ResizeObserver === "undefined") {
      // (fallback is a constant, so it is safe in the deps below)      // very old browsers: fall back to window resize
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, width];
}
function ConvergenceChart({
  convergence,
  height
}) {
  const [boxRef, boxWidth] = useElementWidth(640);
  if (!convergence || convergence.length === 0) return null;
  const W = Math.max(280, boxWidth),
    H = height || 150; // compact: 150 px tall by default
  const L = 44,
    R = 46,
    T = 8,
    B = 22; // margins for the axis numbers
  const n = convergence.length;
  const best = convergence.map(c => c.best),
    avg = convergence.map(c => c.avg);
  const bT = niceTicks(Math.min(...best), Math.max(...best), 3);
  const aT = niceTicks(Math.min(...avg), Math.max(...avg), 3);
  const bMin = bT[0],
    bMax = bT[bT.length - 1],
    aMin = aT[0],
    aMax = aT[aT.length - 1];
  const plotW = W - L - R,
    plotH = H - T - B;
  // generation index -> x pixel; score -> y pixel on its own scale (SVG y grows downward).
  const x = i => L + (n === 1 ? plotW / 2 : i / (n - 1) * plotW);
  const yB = v => T + (1 - (v - bMin) / (bMax - bMin)) * plotH;
  const yA = v => T + (1 - (v - aMin) / (aMax - aMin)) * plotH;
  const path = (vals, y) => vals.map((v, i) => (i === 0 ? "M" : "L") + x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ");
  // Generation ticks: whole numbers only, never past the last generation (fewer on narrow screens).
  const gT = niceTicks(0, Math.max(1, n - 1), W < 420 ? 3 : 5).filter(g => Number.isInteger(g) && g <= n - 1);
  // Colours: gold line (3.6:1 on white; lines need 3:1), deeper gold for gold TEXT (4.9:1; text needs 4.5:1).
  const GOLD = "#b7791f",
    GOLD_TEXT = "#a16207",
    BLUE = "#2563eb",
    INK = "#475569";
  return /*#__PURE__*/React.createElement("div", {
    ref: boxRef,
    className: "w-full"
  }, /*#__PURE__*/React.createElement("svg", {
    width: W,
    height: H,
    viewBox: "0 0 " + W + " " + H,
    role: "img",
    className: "block",
    "aria-label": "Line chart of best and average fitness over " + n + " generations"
  }, bT.map(t => /*#__PURE__*/React.createElement("line", {
    key: "g" + t,
    x1: L,
    x2: W - R,
    y1: yB(t),
    y2: yB(t),
    stroke: "#eef2f7",
    strokeWidth: "1"
  })), bT.map(t => /*#__PURE__*/React.createElement("text", {
    key: "b" + t,
    x: L - 6,
    y: yB(t) + 4,
    textAnchor: "end",
    fontSize: "11",
    fill: GOLD_TEXT
  }, fmtScore(t, true))), aT.map(t => /*#__PURE__*/React.createElement("text", {
    key: "a" + t,
    x: W - R + 6,
    y: yA(t) + 4,
    textAnchor: "start",
    fontSize: "11",
    fill: BLUE
  }, fmtScore(t, true))), /*#__PURE__*/React.createElement("line", {
    x1: L,
    x2: W - R,
    y1: T + plotH,
    y2: T + plotH,
    stroke: "#cbd5e1"
  }), gT.map(g => /*#__PURE__*/React.createElement("g", {
    key: "x" + g
  }, /*#__PURE__*/React.createElement("line", {
    x1: x(g),
    x2: x(g),
    y1: T + plotH,
    y2: T + plotH + 4,
    stroke: "#cbd5e1"
  }), /*#__PURE__*/React.createElement("text", {
    x: x(g),
    y: T + plotH + 16,
    textAnchor: "middle",
    fontSize: "11",
    fill: INK
  }, g))), /*#__PURE__*/React.createElement("path", {
    d: path(avg, yA),
    fill: "none",
    stroke: BLUE,
    strokeWidth: "1.75",
    opacity: "0.85"
  }), /*#__PURE__*/React.createElement("path", {
    d: path(best, yB),
    fill: "none",
    stroke: GOLD,
    strokeWidth: "2.5"
  }), /*#__PURE__*/React.createElement("circle", {
    cx: x(0),
    cy: yB(best[0]),
    r: "3",
    fill: GOLD
  }), /*#__PURE__*/React.createElement("circle", {
    cx: x(n - 1),
    cy: yB(best[n - 1]),
    r: "3",
    fill: GOLD
  })));
}

// ChartLegend: the small key shown in the chart card's header.
function ChartLegend() {
  return /*#__PURE__*/React.createElement("span", {
    className: "flex flex-wrap items-center gap-3 text-xs text-slate-600"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "inline-block w-5 h-[3px] rounded",
    style: {
      background: "#b7791f"
    }
  }), "Best schedule (left scale)"), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "inline-block w-5 h-[2px] rounded",
    style: {
      background: "#2563eb"
    }
  }), "Average of all candidates (right scale)"), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500"
  }, "Bottom: generation"));
}

// ConvergenceCard: "How the AI improved this schedule", the AI's run, in the pop-up of How the AI did (AiResultCard):
// the best schedule's score and the average candidate's, first → last generation; how many generations ran; the line
// chart (ConvergenceChart) with its key; and "How to read this chart", kept closed to save space.
// gaveClasses(result): the version was made by Give classes (a Faculty Member is not told to whom).
const gaveClasses = result => result.kind === "update" && !!result.updateSummary && !!(result.updateSummary.gaveTo || result.updateSummary.given);
function ConvergenceCard({
  result
}) {
  const [open, setOpen] = useState(false);
  const c = result.convergence || [];
  if (c.length === 0) return null;
  const maxGen = result.settings && result.settings.generations;
  const f = c[0],
    l = c[c.length - 1];
  // A score's first → last value, in its line's colour (the chart's gold and blue text colours).
  const score = (label, from, to, cls) => /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-slate-500"
  }, label), /*#__PURE__*/React.createElement("div", {
    className: "tabular-nums " + cls
  }, fmtScore(from), " ", /*#__PURE__*/React.createElement("span", {
    className: "font-normal text-slate-400"
  }, "\u2192"), " ", fmtScore(to)));
  return /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-600"
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 md:grid-cols-[15rem_minmax(0,1fr)] gap-x-6 gap-y-3 items-start"
  }, /*#__PURE__*/React.createElement("div", {
    className: "space-y-2.5"
  }, score("Best schedule", f.best, l.best, "text-lg font-semibold text-[#a16207]"), score("Average of all candidates", f.avg, l.avg, "text-sm font-semibold text-[#2563eb]"), /*#__PURE__*/React.createElement("p", null, maxGen && c.length < maxGen ? "Stopped early at generation " + l.generation + " of " + maxGen + ", because the best score had stopped improving." : "Ran " + c.length + " generation" + (c.length === 1 ? "" : "s") + (maxGen ? " (the maximum)" : "") + "."), /*#__PURE__*/React.createElement("button", {
    onClick: () => setOpen(v => !v),
    "aria-expanded": open,
    className: "text-blue-800 hover:underline font-medium"
  }, open ? "Hide explanation" : "How to read this chart")), /*#__PURE__*/React.createElement("div", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "mb-1.5"
  }, /*#__PURE__*/React.createElement(ChartLegend, null)), /*#__PURE__*/React.createElement(ConvergenceChart, {
    convergence: c,
    height: 120
  }))), open && /*#__PURE__*/React.createElement("p", {
    className: "mt-3"
  }, "The AI scores every candidate schedule; ", /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, "higher is better"), ". Each broken rule (for example a double-booked teacher) costs 1,000 points, so scores far below 0 mean conflicts. The gold line is the best schedule in each generation. The blue line is the average of all candidates, which starts low and rises as the AI learns. The two lines use ", /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, "different scales"), " (left and right)."), result.kind === "update" && gaveClasses(result) ? /*#__PURE__*/React.createElement("p", {
    className: "mt-2 text-slate-500"
  }, "This version only gave ", countOf(result.updateSummary.moved, "class", "classes"), " another teacher. The AI did not run again: the chart is the run before.") : result.kind === "update" && /*#__PURE__*/React.createElement("p", {
    className: "mt-2 text-slate-500"
  }, "This was an update: only the ", result.updateSummary ? result.updateSummary.moved : "", " moved class(es) were re-optimized; every other class was locked."));
}

// BarChart: horizontal bars, one row each: the name on the left (cut with "…" only when very long; the whole name on
// hover), the bar, and the value. Names never run into each other, however many rows there are. `data` is
// [{ label, value }]; the largest value fills the bar's track. A long list scrolls inside its box; on paper it prints whole.
function BarChart({
  data,
  colorFn,
  maxOverride
}) {
  const maxV = maxOverride || Math.max(...data.map(d => d.value), 1);
  return /*#__PURE__*/React.createElement("div", {
    className: "max-h-[26rem] overflow-y-auto pr-1 space-y-1.5 print:max-h-none print:overflow-visible"
  }, data.map((d, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "flex items-center gap-3 text-xs"
  }, /*#__PURE__*/React.createElement("span", {
    className: "w-44 shrink-0 truncate text-right text-slate-600",
    title: d.label
  }, d.label), /*#__PURE__*/React.createElement("span", {
    className: "flex-1 h-3.5 rounded bg-slate-100"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block h-full rounded",
    style: {
      width: Math.min(100, d.value / maxV * 100) + "%",
      background: colorFn ? colorFn(d) : "#1e3a8a",
      WebkitPrintColorAdjust: "exact",
      printColorAdjust: "exact"
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "w-8 shrink-0 font-semibold text-slate-900 tabular-nums"
  }, d.value))));
}

/* =====================================================================
   9. App() — WHO IS SIGNED IN, and SchoolApp() — THE MAIN COMPONENT
   ---------------------------------------------------------------------
   App asks the server who is signed in on this browser (GET /api/session)
   and shows the set-up screen, the sign-in screen (with the code step),
   "choose your own password", or, once signed in, SchoolApp. The idle
   sign-out and the "still active" messages to the server are here, so
   they cover every signed-in screen. If the server cannot be reached,
   ServerDownScreen says how to start it.

   SchoolApp holds ALL of the app's data (faculty, rooms, sections, the
   current schedule, notifications, history...) and all the
   actions that change it. Every page component receives just the pieces
   it needs as props. The page shown is chosen by the `page` state value.
   It starts afresh for each sign-in.
   ===================================================================== */
function App() {
  const [session, setSession] = useState(null); // the server's answer about this browser; null while asking
  const [down, setDown] = useState(false); // the server could not be reached
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState(""); // why the person was signed out, shown on the sign-in screen
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(null); // the idle warning's countdown; null = no warning

  async function ask() {
    setChecking(true);
    try {
      const s = await api.get("/api/session");
      setSession(s);
      setDown(false);
      if (s.notice) setNotice(s.notice); // e.g. the session ended after 15 idle minutes
    } catch (e) {
      setDown(true);
    }
    setChecking(false);
  }
  useEffect(() => {
    ask();
  }, []);

  // The server's newest answer: after set-up, a sign-in, the code, a new password, two-step on or off.
  function onSession(s) {
    setSession(prev => ({
      ...prev,
      ...s
    }));
    if (s.signedIn) setNotice("");
  }
  // Signed out here: by the person, after 15 idle minutes, or because the session ended on the server
  // (`message` is then the server's reason).
  function signedOut(message) {
    setSession(prev => ({
      ...prev,
      signedIn: false,
      needsCode: false,
      codeFor: null,
      account: null
    }));
    setNotice(message === "Sign in first." ? ENDED_NOTICE : message || "");
    setIdleSecondsLeft(null);
  }
  // `why` is "idle" (no activity for 15 minutes); otherwise the person signed out themselves
  // (or left the code step). The server ends the session and logs it.
  async function signOut(why) {
    const idle = why === "idle";
    try {
      await api.send("POST", "/api/logout", {
        idle
      });
    } catch (e) {/* the server ends it after 15 minutes anyway */}
    signedOut(idle ? IDLE_NOTICE : "");
  }

  // ---- Idle sign-out ----
  // After 14 minutes with no mouse, keyboard, touch or scrolling, a warning counts down the last
  // minute (IdleWarning); at 15 minutes the app signs out. Idle time is measured by the clock, so
  // a hidden tab whose timers are slowed down still signs out on time: at the latest when the
  // person comes back, whose first movement then signs out instead of counting as activity.
  // While the warning shows, only "Stay signed in" (or closing the warning) continues.
  const idleRef = useRef({
    last: Date.now(),
    warned: false,
    done: false
  });
  const signOutRef = useRef(signOut);
  signOutRef.current = signOut;
  const signedInId = session && session.signedIn && session.account ? session.account.id : null;
  useEffect(() => {
    if (!signedInId) return undefined;
    idleRef.current = {
      last: Date.now(),
      warned: false,
      done: false
    };
    function check(active) {
      const s = idleRef.current,
        idle = Date.now() - s.last;
      if (s.done) return;
      if (idle >= IDLE_SIGN_OUT_MS) {
        s.done = true;
        signOutRef.current("idle");
        return;
      }
      if (active && !s.warned) {
        s.last = Date.now();
        return;
      }
      if (idle >= IDLE_WARN_MS) {
        s.warned = true;
        setIdleSecondsLeft(Math.ceil((IDLE_SIGN_OUT_MS - idle) / 1000));
      }
    }
    const onActive = () => check(true),
      onTick = () => check(false);
    IDLE_EVENTS.forEach(ev => window.addEventListener(ev, onActive, {
      capture: true,
      passive: true
    }));
    document.addEventListener("visibilitychange", onTick);
    const timer = setInterval(onTick, 1000);
    return () => {
      IDLE_EVENTS.forEach(ev => window.removeEventListener(ev, onActive, {
        capture: true
      }));
      document.removeEventListener("visibilitychange", onTick);
      clearInterval(timer);
    };
  }, [signedInId]);
  // The server has its own 15-minute limit, counted from the last request, and reading a page sends
  // none. So while the person is active, the server hears it once a minute (POST /api/session/touch).
  const touchedRef = useRef(0);
  function touch() {
    touchedRef.current = Date.now();
    api.send("POST", "/api/session/touch").catch(e => {
      if (e.body && e.body.signedOut) signedOut(e.message);
    });
  }
  useEffect(() => {
    if (!signedInId) return undefined;
    touchedRef.current = Date.now();
    const timer = setInterval(() => {
      const s = idleRef.current;
      if (s.last > touchedRef.current && !s.warned && !s.done) touch();
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [signedInId]);
  function stayActive() {
    idleRef.current = {
      last: Date.now(),
      warned: false,
      done: false
    };
    setIdleSecondsLeft(null);
    touch();
  }
  if (down) return /*#__PURE__*/React.createElement(ServerDownScreen, {
    onRetry: ask,
    checking: checking
  });
  if (!session) return null; // asking the server: a moment
  const privacy = session.privacy || {};
  if (session.setupNeeded) return /*#__PURE__*/React.createElement(SetupScreen, {
    privacy: privacy,
    onDone: onSession
  });
  if (!session.signedIn) {
    return /*#__PURE__*/React.createElement(SignInScreen, {
      notice: notice,
      privacy: privacy,
      codeFor: session.needsCode ? session.codeFor : null,
      onSession: onSession,
      onCancelCode: () => signOut()
    });
  }
  const me = session.account;
  const idleWarning = idleSecondsLeft != null && /*#__PURE__*/React.createElement(IdleWarning, {
    secondsLeft: idleSecondsLeft,
    onStay: stayActive,
    onSignOut: () => signOut()
  });
  // A password someone else set (a new account or a reset) must be replaced before going on.
  if (me.mustChangePassword) {
    return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(ChangePasswordScreen, {
      account: me,
      onDone: onSession,
      onSignOut: () => signOut(),
      onSignedOut: signedOut
    }), idleWarning);
  }
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(SchoolLoader, {
    me: me,
    privacy: privacy,
    onSession: onSession,
    onSignOut: () => signOut(),
    onSignedOut: signedOut
  }), idleWarning);
}

// SchoolLoader: loads the school's data from the server (GET /api/data), then shows SchoolApp
// with it (dataFromServer). While loading, a short message; if it fails, why, and Try again.
function SchoolLoader(props) {
  const [loaded, setLoaded] = useState(null); // dataFromServer's answer
  const [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      setLoaded(dataFromServer(await api.get("/api/data"), props.me.role));
    } catch (e) {
      if (e.body && e.body.signedOut) props.onSignedOut(e.message);else setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) {
    return /*#__PURE__*/React.createElement(AuthCard, {
      title: "The school's data could not be loaded",
      subtitle: error
    }, /*#__PURE__*/React.createElement("button", {
      type: "button",
      className: authBtn,
      onClick: load
    }, "Try again"), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: props.onSignOut,
      className: "w-full text-xs text-slate-500 hover:text-slate-800 mt-3 py-1"
    }, "Sign out"));
  }
  if (!loaded) return /*#__PURE__*/React.createElement(AuthCard, {
    title: "Loading\u2026",
    subtitle: "Getting the school's data from the SchedWiseAI server."
  });
  // A Dean or Program Chair sees their department's data: there must be a department, and data.
  if (SA.isScoped(props.me.role) && (!loaded.initial.department || !loaded.version)) {
    return /*#__PURE__*/React.createElement(AuthCard, {
      title: loaded.initial.department ? "There is no school data yet" : "Your account has no department yet",
      subtitle: loaded.initial.department ? "A Super Admin uploads the school's workbook first." : "Ask a Super Admin to choose it on the Accounts page. Until then there is nothing to show."
    }, /*#__PURE__*/React.createElement("button", {
      type: "button",
      className: authBtn,
      onClick: load
    }, "Try again"), /*#__PURE__*/React.createElement("button", {
      type: "button",
      onClick: props.onSignOut,
      className: "w-full text-xs text-slate-500 hover:text-slate-800 mt-3 py-1"
    }, "Sign out"));
  }
  return /*#__PURE__*/React.createElement(SchoolApp, _extends({}, props, {
    initial: loaded.initial,
    initialVersion: loaded.version,
    initialApprovals: loaded.approvals,
    averageUnits: loaded.averageUnits
  }));
}

// The part of a Dean's or Program Chair's copy that is only read (departments.js, DEP.forChair): other departments' classes as busy
// times, their department, the subject areas others need too, and the school's average load. null for everyone else.
const chairPart = d => d.department ? {
  busy: d.busy || [],
  department: d.department,
  sharedAreas: d.sharedAreas || [],
  averageUnits: d.averageUnits
} : null;
const LIVE_CHECK_MS = 5000; // how often an open page asks the server whether the data changed (live notifications)

// SchoolApp: the app itself, for the signed-in account `me` (the server's public account details),
// starting from `initial` (the data as loaded, at `initialVersion`). onSession passes on the server's
// answer after a change to your own account; onSignOut signs out; onSignedOut(message) is for a call
// the server refused because the session has ended. averageUnits: the school's average load, sent to
// a Faculty Member (who does not receive the other teachers' records) for their load status.
function SchoolApp({
  me,
  privacy: serverPrivacy,
  onSession,
  onSignOut,
  onSignedOut,
  initial,
  initialVersion,
  initialApprovals,
  averageUnits
}) {
  // The data as loaded from the server (SchoolLoader; normalizeData upgraded anything older).
  const init = initial;
  const role = me.role; // the account decides the role
  // Whether this account saves the data it has: the whole of it (Super Admin), or their department's copy, which the
  // server merges (a Dean or Program Chair). A Faculty Member's copy holds only their own teacher record and notices.
  const canSave = canSaveData(role);

  // ---- Core data ----
  const [faculty, setFaculty] = useState(init.faculty);
  const [facultyRoster, setFacultyRoster] = useState(init.facultyRoster || []); // the last upload's Faculty sheet
  const [rooms, setRooms] = useState(init.rooms);
  const [sections, setSections] = useState(init.sections);
  const [timeSlots] = useState(init.timeSlots); // Mon–Sat × 9 periods (from normalizeData)
  // A Dean's or Program Chair's: see chairPart; null for the others. Every call of the engine goes through it (DEP.engineView, or
  // DEP.conflicts, DEP.affected and DEP.repair): the other departments' classes hold their teachers and laboratories, and are
  // never moved, counted or saved.
  const [chair, setChair] = useState(() => chairPart(init));
  // Who answers for the current schedule and what each has answered (departments.js approvals, from the server).
  const [approvals, setApprovals] = useState(initialApprovals || []);
  const dataNow = {
    faculty,
    rooms,
    sections,
    busy: chair ? chair.busy : undefined
  };
  const [storedResult, setResult] = useState(init.result); // the CURRENT schedule (output of the GA), or null
  // `result` is what every page reads. Its conflict counts are recalculated from the
  // CURRENT teachers, rooms and subjects, so editing any of them (a maximum, a
  // specialization, a room's type or size...) updates the "Conflict-free" label and
  // the Conflicts page straight away instead of only after the next generate/edit.
  // Also while new subjects wait to be placed (fewer classes than subjects: DEP.conflicts checks the classes there are).
  // The check is skipped if the schedule has more classes than there are subjects (the saved counts are kept), because
  // the rule checker reads sections[i] for every gene, and for a Faculty Member, whose copy of the data has no other
  // teachers to check against.
  const result = useMemo(() => {
    const withAverage = r => chair && r ? {
      ...r,
      averageUnits: chair.averageUnits
    } : r; // the school's, for the load statuses
    if (!canSave || !storedResult || !storedResult.genes || storedResult.genes.length > sections.length) return withAverage(storedResult);
    const violations = DEP.conflicts(dataNow, storedResult.genes);
    return withAverage({
      ...storedResult,
      violations,
      feasible: violations.total === 0
    });
  }, [storedResult, faculty, rooms, sections, timeSlots, chair]); // eslint-disable-line react-hooks/exhaustive-deps
  const [page, setPage] = useState("dashboard"); // which page is on screen
  // The privacy notice's Data Protection Officer, and who accepted the notice at set-up (from the server).
  const [privacy, setPrivacy] = useState(serverPrivacy);

  // ---- UI state (which pop-up is open, which tab is selected, etc.) ----
  const [generating, setGenerating] = useState(false);
  const [facultyModal, setFacultyModal] = useState(null);
  const [sectionModal, setSectionModal] = useState(null);
  const [roomModal, setRoomModal] = useState(null);
  const [roomPopup, setRoomPopup] = useState(null); // the room whose week pop-up is open on Rooms
  const [accountPopup, setAccountPopup] = useState(null); // an account chosen in the top bar's search: Accounts opens its pop-up
  const [scheduleTab, setScheduleTab] = useState("grid");
  // The conflict picked on Conflict Detection ({ text, ids: its classes' subject ids }), outlined on the Weekly Timetable
  // until another page is opened.
  const [conflictFocus, setConflictFocus] = useState(null);
  useEffect(() => {
    if (page !== "schedules") setConflictFocus(null);
  }, [page]);
  const [importerWanted, setImporterWanted] = useState(false); // "Upload school data" was pressed: the Excel importer takes the focus
  const [myScheduleOpen, setMyScheduleOpen] = useState(false); // a teacher's My Full Schedule window is open
  const [selectedFacultyId, setSelectedFacultyId] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // ---- Feature data (the `|| []` fallbacks keep older saved data working) ----
  const [facultyProfileModal, setFacultyProfileModal] = useState(null);
  const [assignmentModal, setAssignmentModal] = useState(null);
  const [notifications, setNotifications] = useState(init.notifications || []);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [scheduleHistory, setScheduleHistory] = useState(init.scheduleHistory || []);
  const [csvImportKind, setCsvImportKind] = useState(null);
  const [datasetKind, setDatasetKind] = useState(init.datasetKind || "standard"); // "standard" / "expanded" sample, or "school" (uploaded)
  // A sample loaded on purpose (Testing tools or Reset Data) may be scheduled; the sample a
  // first visit starts with may not (see canGenerateFrom): Generate waits for the school's workbook.
  const [sampleChosen, setSampleChosen] = useState(init.sampleChosen === true);
  const canGenerate = canGenerateFrom(datasetKind, sampleChosen);
  const mayGenerate = canGenerate && SA.can(role, "generateSchedule"); // the timetable is everybody's: only the Super Admin builds it
  const [datasetInfo, setDatasetInfo] = useState(init.datasetInfo || null); // { fileName, uploadedAt } of the uploaded school data
  const [testLog, setTestLog] = useState([]); // results of test-conflict buttons
  const [toast, setToast] = useState(null); // short "what happens next" message (see Toast)
  // A change that is being shown before it is made: { kind: "update", version, changes, unplaced, reasons } or
  // { kind: "give", teacherId, give, off }, each with the `inputs` it was worked out from.
  const [change, setChange] = useState(null);
  const [givePrompt, setGivePrompt] = useState(null); // the teacher just added: "Give them classes now?"
  const [codesOpen, setCodesOpen] = useState(false); // the Class codes window (ClassCodesModal)
  const [activityLog, setActivityLog] = useState(init.activityLog || []); // imports, exports, uploads and backups, kept with the data (only the removed IT overview showed them); account changes are in the security log
  const [chairDept, setChairDept] = useState(init.chairDept || "All"); // department filter (Chair overview)

  // ---- Saving to the server ----
  // Every change is sent to the server (PUT /api/data) half a second after the last one, with the
  // version of the data this browser loaded or last saved. If someone else saved in between, the
  // server refuses (409): the newest data is loaded and a message says the last change was not
  // saved, so nobody's work is overwritten without a word. A security-log line (audit) and a
  // renamed teacher (whose account must follow) travel with the save they belong to, so the log
  // records only what was really saved. A Faculty Member's browser never saves the whole data:
  // their read marks have their own call.
  const [saveTick, setSaveTick] = useState(0); // asks for a save without a change in the data (a log line, a retry)
  const versionRef = useRef(initialVersion);
  const savedJsonRef = useRef(null); // the data as the server has it (JSON), to tell a real change
  const adoptRef = useRef(initialVersion > 0); // the next data seen is the server's own: nothing to save
  const pendingAuditRef = useRef([]); // { kind, detail } lines for the next save
  const pendingRenamesRef = useRef([]); // { from, to } teachers renamed since the last save
  const pendingRemovedRef = useRef({
    sections: [],
    faculty: []
  }); // what a Dean or Program Chair deleted since the last save (a partial copy is never a deletion)
  const editsRef = useRef(0); // counts the changes seen, to know whether one came while saving
  const pendingAccountsRef = useRef(null); // accounts the next save asks for: { make: "all" | [names] | null, follow: [{ from, to }], chairs: [rows] | null }
  const [newAccounts, setNewAccounts] = useState(null); // { list, renewed }: the new temporary passwords to hand out (NewAccountsModal); kept nowhere else
  function wantAccounts(more) {
    const now = pendingAccountsRef.current || {
      make: null,
      follow: [],
      chairs: null
    };
    pendingAccountsRef.current = {
      follow: now.follow.concat(more.follow || []),
      chairs: more.chairs || now.chairs,
      deleteAccounts: more.deleteAccounts || now.deleteAccounts || null,
      make: now.make === "all" || more.make === "all" ? "all" : now.make || more.make ? (now.make || []).concat(more.make || []) : null
    };
  }
  const pendingLockRef = useRef(null); // what the next save does to a locked schedule (server/lock.js)
  function wantLock(more) {
    const all = [pendingLockRef.current, more].filter(Boolean);
    const kind = ["restore", "unlock", "change"].find(k => all.some(x => x.kind === k)); // the one that covers the most
    pendingLockRef.current = kind === "change" ? {
      kind,
      subjects: Array.from(new Set(all.flatMap(x => x.subjects)))
    } : {
      kind
    };
  }
  const savingRef = useRef(false),
    againRef = useRef(false),
    offlineRef = useRef(false),
    retryRef = useRef(null),
    dirtyRef = useRef(false);
  function dataSnapshot() {
    return {
      faculty,
      rooms,
      sections,
      result,
      notifications,
      scheduleHistory,
      activityLog,
      chairDept,
      datasetKind,
      datasetInfo,
      sampleChosen,
      periodsPerDay: E.PERIODS,
      timeGrid: 30,
      ...(facultyRoster.length ? {
        facultyRoster
      } : {})
    };
  }
  // Records a sensitive action in the security log (the server adds who did it), with the save it belongs to.
  function audit(kind, detail) {
    pendingAuditRef.current.push({
      kind,
      detail
    });
    setSaveTick(t => t + 1);
  }
  // The newest data from the server replaces what is on screen (after a refused save).
  function applyData(answer) {
    const {
      initial: d,
      version,
      approvals: answered
    } = dataFromServer(answer, role);
    adoptRef.current = true;
    versionRef.current = version;
    setApprovals(answered);
    setFaculty(d.faculty);
    setFacultyRoster(d.facultyRoster || []);
    setRooms(d.rooms);
    setSections(d.sections);
    setResult(d.result || null);
    setNotifications(d.notifications || []);
    setScheduleHistory(d.scheduleHistory || []);
    setActivityLog(d.activityLog || []);
    setChairDept(d.chairDept || "All");
    setChair(chairPart(d));
    setDatasetKind(d.datasetKind === "expanded" || d.datasetKind === "school" ? d.datasetKind : "standard");
    setDatasetInfo(d.datasetInfo || null);
    setSampleChosen(d.sampleChosen === true);
    setSaveTick(t => t + 1);
  }
  async function save(snapshot, json) {
    if (savingRef.current) {
      againRef.current = true;
      return;
    } // one save at a time; the newest data goes next
    savingRef.current = true;
    const lines = pendingAuditRef.current,
      renamed = pendingRenamesRef.current,
      wanted = pendingAccountsRef.current,
      lock = pendingLockRef.current,
      removed = pendingRemovedRef.current;
    pendingAuditRef.current = [];
    pendingRenamesRef.current = [];
    pendingAccountsRef.current = null;
    pendingLockRef.current = null;
    pendingRemovedRef.current = {
      sections: [],
      faculty: []
    };
    const edits = editsRef.current;
    try {
      if (json === savedJsonRef.current && !wanted) {
        for (const line of lines) await api.send("POST", "/api/audit", line); // an action to log, with no change to save
      } else {
        const r = await api.send("PUT", "/api/data", {
          data: snapshot,
          baseVersion: versionRef.current,
          audit: lines,
          renamed: renamed.length ? renamed : undefined,
          makeAccounts: wanted && wanted.make ? wanted.make : undefined,
          followNames: wanted && wanted.follow.length ? wanted.follow : undefined,
          makeChairs: wanted && wanted.chairs || undefined,
          deleteAccounts: wanted && wanted.deleteAccounts || undefined,
          lock: lock || undefined,
          removed: chair ? removed : undefined
        });
        versionRef.current = r.version;
        savedJsonRef.current = json;
        if (r.newAccounts && r.newAccounts.length) setNewAccounts({
          list: r.newAccounts,
          renewed: false
        });else if (wanted && (wanted.make || wanted.chairs)) setToast("Saved. No account was made: " + (wanted.make === "all" || wanted.chairs ? "everyone already has one." : "that name already signs in with an account."));
        if (r.deletedAccounts && r.deletedAccounts.length) setToast("Deleted the " + (r.deletedAccounts.length === 1 ? "account" : countOf(r.deletedAccounts.length, "account")) + " of the people not in the new file (" + r.deletedAccounts.slice(0, 6).join(", ") + (r.deletedAccounts.length > 6 ? ", and " + (r.deletedAccounts.length - 6) + " more" : "") + ").");
        // A Dean's or Program Chair's own change can change which teachers they see: then their copy is loaded again, unless they
        // have changed something else meanwhile (that is saved first, and the server says so again).
        if (r.refresh && editsRef.current === edits) {
          const fresh = await api.get("/api/data").catch(() => null);
          if (fresh && editsRef.current === edits) applyData(fresh);
        }
      }
      dirtyRef.current = false;
      if (offlineRef.current) {
        offlineRef.current = false;
        setToast("Saved. The SchedWiseAI server is answering again.");
      }
    } catch (e) {
      if (e.body && e.body.signedOut) {
        onSignedOut(e.message);
        return;
      }
      const refused = !!(e.body && (e.body.scheduleLocked || e.body.outsideDepartment || e.body.overMaximum || e.body.statusRepairInvalid)); // the lock, department scope, workload cap, or an invalid status repair
      if (e.status === 409 || refused) {
        // The log lines, renames and accounts belonged to the change that was refused: they are dropped with it.
        try {
          applyData(await api.get("/api/data"));
        } catch (e2) {/* the next change tries again */}
        setToast(refused ? e.message + " Your last change was not saved; the saved data is shown." : "Someone else saved changes first, so your last change was not saved. The newest data is shown now: make the change again if it is still needed.");
      } else if (e.status === 0) {
        pendingAuditRef.current = lines.concat(pendingAuditRef.current);
        pendingRenamesRef.current = renamed.concat(pendingRenamesRef.current);
        if (wanted) wantAccounts(wanted);
        if (lock) wantLock(lock);
        pendingRemovedRef.current = {
          sections: removed.sections.concat(pendingRemovedRef.current.sections),
          faculty: removed.faculty.concat(pendingRemovedRef.current.faculty)
        };
        if (!offlineRef.current) setToast("The SchedWiseAI server is not answering, so your latest changes are not saved yet. " + (HOSTED ? "Saving" : "Check that its window (start-server.cmd) is open: saving") + " is tried again every few seconds.");
        offlineRef.current = true;
        clearTimeout(retryRef.current);
        retryRef.current = setTimeout(() => setSaveTick(t => t + 1), 5000);
      } else {
        setToast("Your last change could not be saved: " + e.message);
      }
    } finally {
      savingRef.current = false;
      if (againRef.current) {
        againRef.current = false;
        setSaveTick(t => t + 1);
      }
    }
  }
  useEffect(() => {
    if (!canSave) return undefined;
    const snapshot = dataSnapshot(),
      json = JSON.stringify(snapshot);
    if (adoptRef.current) {
      adoptRef.current = false;
      savedJsonRef.current = json;
      if (!pendingAuditRef.current.length) return undefined;
    }
    if (json === savedJsonRef.current && !pendingAuditRef.current.length && !pendingAccountsRef.current) return undefined;
    dirtyRef.current = true;
    editsRef.current += 1;
    const timer = setTimeout(() => save(snapshot, json), 500);
    return () => clearTimeout(timer);
  }, [faculty, facultyRoster, rooms, sections, result, notifications, scheduleHistory, activityLog, chairDept, datasetKind, datasetInfo, sampleChosen, saveTick]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the page (closing it, reloading) while a change is not saved yet: the browser asks first.
  useEffect(() => {
    function onLeave(e) {
      if (dirtyRef.current || savingRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      clearTimeout(retryRef.current);
    };
  }, []);
  // Signing out waits for a change still being saved (at most a few seconds).
  async function signOutAfterSaving() {
    for (let i = 0; i < 40 && (dirtyRef.current || savingRef.current) && !offlineRef.current; i++) await new Promise(r => setTimeout(r, 100));
    onSignOut();
  }

  // ---- Read marks: each person's own, kept by the server ----
  // Marking a notification read is not a change to the school's data (nobody else's count changes),
  // so it is sent on its own (POST /api/notifications/read) and remembered here for the screen.
  const [readIds, setReadIds] = useState(() => new Set());
  function markRead(ids) {
    if (!ids.length) return;
    setReadIds(prev => new Set([...prev, ...ids]));
    api.send("POST", "/api/notifications/read", {
      ids
    }).catch(e => {
      if (e.body && e.body.signedOut) onSignedOut(e.message);
    });
  }
  // "Clear" in the bell: the notifications shown are marked read and hidden for this person (in this browser). Ids of
  // notifications the server no longer keeps are dropped, so the list stays short.
  const [clearedIds, setClearedIds] = useState(() => loadClearedNotices(me.id));
  const [allNoticesOpen, setAllNoticesOpen] = useState(false); // See more…: the window with all of them
  function clearNotices(list) {
    markRead(list.filter(n => n.unread).map(n => n.id));
    const kept = new Set(notifications.map(n => n.id));
    const next = new Set(Array.from(clearedIds).filter(id => kept.has(id)).concat(list.map(n => n.id)));
    setClearedIds(next);
    saveClearedNotices(me.id, next);
  }

  // Adds an entry to the activity log: imports, exports, uploads and backups (newest first, max 30 kept).
  function logActivity(kind, detail) {
    setActivityLog(prev => [{
      id: Date.now() + Math.random(),
      kind,
      detail,
      timestamp: new Date().toISOString()
    }, ...prev].slice(0, 30));
  }

  // Listen for the "schedwise:export" event fired by downloadCSV(), so every
  // CSV export from any page is recorded — without each page needing extra code.
  // The returned function removes the listener if App is ever unmounted.
  useEffect(() => {
    function onExport(e) {
      logActivity("Export", e.detail.filename + " (" + e.detail.rows + " rows)");
    }
    window.addEventListener("schedwise:export", onExport);
    return () => window.removeEventListener("schedwise:export", onExport);
  }, []);

  // Sidebar items this role may see: the permission table in accounts.js decides (SA.canSeePage).
  // If the role changes and the current page isn't allowed anymore, jump to the first allowed
  // page. Runs ONLY when the role changes (on purpose), so it can't fight normal navigation.
  // Settings lives in the Account menu, not NAV_ITEMS; the table gives it to every role.
  const visibleNav = NAV_ITEMS.filter(n => SA.canSeePage(role, n.key));
  useEffect(() => {
    if (!role) return; // nobody signed in: the sign-in screen is showing
    if (!SA.canSeePage(role, page)) setPage(visibleNav[0].key);
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the matching history entry in sync with the live schedule, so approvals and
  // manual edits are preserved when a version is restored later.
  useEffect(() => {
    if (storedResult && storedResult.id) {
      setScheduleHistory(prev => prev.map(h => h.id === storedResult.id ? storedResult : h));
    }
  }, [storedResult]);

  // Adds a new notification to the top of the bell list, unread for everyone.
  // `about` says who it is for (see SA.canSeeNotification): SCHEDULE_NEWS for everyone,
  // { facultyId } for one teacher (news about their classes); left out, only the staff see it.
  // Math.random() is added to the id so two notifications in the same
  // millisecond still get unique ids.
  function pushNotification(message, about) {
    // Newest first; the oldest are dropped after 100, so the list cannot grow without end.
    setNotifications(prev => [{
      id: Date.now() + Math.random(),
      message,
      timestamp: new Date().toISOString(),
      readBy: [],
      ...about
    }, ...prev].slice(0, 100));
  }

  // An approved schedule is locked. refuseLocked(): says why on screen, and returns true, when something must not
  // change it now (the buttons for it are off too, and the server refuses it).
  const locked = E.isLocked(result);
  const lockedWhy = locked ? lockedText(role) : "";
  function refuseLocked() {
    if (locked) setToast(lockedWhy);
    return locked;
  }
  // Before the whole schedule is approved, the classes of the departments that have approved are locked (departments.js),
  // and anything that replaces the data waits.
  const lockedIds = locked ? new Set() : DEP.lockedSubjects(approvals, sections);
  const anyApproved = lockedIds.size > 0;
  const dataLockedWhy = lockedWhy || (anyApproved ? "Some departments have approved their classes. Reopen or unlock first (Class Schedules)." : "");
  function refuseDataChange() {
    if (dataLockedWhy) setToast(dataLockedWhy);
    return !!dataLockedWhy;
  }
  // Says why, and returns true, when class `index` is one an approved department holds.
  function refuseHeld(index) {
    const part = sections[index] && lockedIds.has(sections[index].id) && approvals.find(a => a.status === "approved" && DEP.lockedSubjects([a], [sections[index]]).size);
    if (part) setToast(part.name + " approved this class. " + (SA.can(role, "approveSchedule") ? "Reopen it first" : "Choose Not yet first") + " (Class Schedules).");
    return !!part;
  }

  // ------------------------------------------------------------------
  // handleGenerate: runs the AI Optimization Engine.
  //  1. Shows "Generating..." (the short setTimeout lets the screen redraw
  //     before the heavy calculation blocks the browser).
  //  2. Runs E.runGA and times it with performance.now().
  //  3. Stamps the result with an id, timestamp, "Pending Review" status,
  //     run time, and settings — these feed Approval and History.
  //  4. Saves it as the current schedule AND at the top of history (max 20).
  // ------------------------------------------------------------------
  function handleGenerate() {
    if (!mayGenerate || refuseLocked()) return; // the right data, and the role that builds the timetable (the buttons say so)
    if (anyApproved && !confirm("Departments that approved keep their classes. The others are built again. Continue?")) return;
    setGenerating(true);
    setTimeout(() => {
      const settings = {
        generations: 140,
        popSize: 50
      };
      // Departments that approved keep their classes: the others are built again around them (E.runGA keepGenes).
      const keep = anyApproved && {
        keepGenes: sections.map((s, i) => lockedIds.has(s.id) ? result.genes[i] || {
          facultyId: -1,
          roomId: -1,
          slotId: -1,
          isNew: true
        } : null)
      };
      const t0 = performance.now();
      const r = E.runGA(faculty, rooms, sections, timeSlots, {
        ...settings,
        ...keep
      });
      const elapsedMs = Math.round(performance.now() - t0);
      const stamped = {
        ...r,
        id: Date.now(),
        generatedAt: new Date().toISOString(),
        approvalStatus: "Pending Review",
        approvalComment: "",
        elapsedMs,
        settings: {
          generations: settings.generations,
          popSize: settings.popSize
        },
        kind: "full"
      };
      setResult(stamped);
      setScheduleHistory(prev => [stamped, ...prev].slice(0, 20));
      setGenerating(false);
      if (page !== "conflicts") setPage("schedules"); // a full regenerate started on Conflict Detection stays there
      const waiting = stamped.violations.waiting || 0; // no teacher had room for them (E.runGA keeps everyone within their maximum)
      pushNotification((stamped.feasible ? "New schedule generated — no rule conflicts, awaiting approval." : "New schedule generated with " + stamped.violations.total + " unresolved conflict(s).") + (waiting ? " " + countOf(waiting, "class waits", "classes wait") + " for a teacher with room." : ""), SCHEDULE_NEWS);
    }, 60);
  }

  // ------------------------------------------------------------------
  // handleUpdateSchedule: UPDATE only the classes that now break a rule
  // (after a teacher's times change, a new subject, or a fixed time).
  // Uses E.repairSchedule, so every class that is still valid stays exactly
  // where it is, and records exactly what moved.
  // On a locked schedule no other class moves to make room (keepOthers), and the
  // changes are shown first (ChangePreviewModal): applyUpdate makes exactly those.
  // A Dean's or Program Chair's update moves only their own classes that need it, never another one; what it
  // cannot place without moving others is shown first as well, for the Super Admin.
  // ------------------------------------------------------------------
  function handleUpdateSchedule() {
    if (!result || !SA.can(role, "editSchedule")) return;
    setGenerating(true);
    setTimeout(() => {
      const t0 = performance.now();
      const {
        unplaced,
        ...r
      } = DEP.repair(dataNow, result.genes, {
        generations: 100,
        popSize: 40,
        keepOthers: locked || anyApproved
      });
      const elapsedMs = Math.round(performance.now() - t0);
      const triggers = result.needsRegeneration && result.needsRegeneration.triggers || [];
      setGenerating(false);
      const why = locked || anyApproved || chair ? unplaced.map(index => ({
        index,
        why: whyUnplaced(index, {
          ...dataNow,
          timeSlots,
          genes: r.genes
        })
      })) : [];
      if (r.changes.length === 0 && why.length === 0) {
        // Nothing had to move: keep this version, just clear the flag.
        // Keep r.genes: it has one entry per subject, including a new subject that could not be
        // placed. (With the old genes, shorter than the subject list, it would not be counted as one that cannot be scheduled.)
        setResult({
          ...result,
          genes: r.genes,
          violations: r.violations,
          feasible: r.feasible,
          needsRegeneration: null
        });
        pushNotification("Schedule checked" + ofChair + " — no classes needed to move.", SCHEDULE_NEWS);
        return;
      }
      const stamped = {
        ...r,
        id: Date.now(),
        generatedAt: new Date().toISOString(),
        approvalStatus: "Pending Review",
        approvalComment: "",
        elapsedMs,
        settings: {
          generations: 100,
          popSize: 40
        },
        kind: "update",
        updateSummary: {
          changes: r.changes,
          moved: r.changes.length,
          unchanged: r.genes.length - r.changes.length,
          shifted: r.shiftedToMakeRoom || 0,
          reasons: triggers.map(t => t.reason)
        }
      };
      if (locked || why.length || r.changes.some(c => lockedIds.has(sections[c.index].id))) {
        const {
          approvalStatus,
          approvalComment,
          approvedAt,
          approvedBy
        } = result;
        setChange({
          kind: "update",
          version: locked ? {
            ...stamped,
            approvalStatus,
            approvalComment,
            approvedAt,
            approvedBy
          } : stamped,
          changes: r.changes,
          unplaced: why,
          reasons: triggers.map(t => t.reason),
          inputs: changeInputs
        });
        return;
      }
      setResult(stamped);
      setScheduleHistory(prev => [stamped, ...prev].slice(0, 20));
      setPage("schedules");
      pushNotification(scheduleUpdated + r.changes.length + " class(es) moved, " + (r.genes.length - r.changes.length) + " unchanged.", SCHEDULE_NEWS);
      if (chair) audit("Schedule", "Updated the schedule: " + countOf(r.changes.length, "class", "classes") + " (" + namesText(r.changes.map(c => nameOfClass(sections[c.index]))) + ")");
    }, 60);
  }
  // The news about a Dean's or Program Chair's update says whose classes it is about.
  const ofChair = chair ? " (" + chair.department.name + ")" : "",
    scheduleUpdated = "Schedule updated" + ofChair + ": ";

  // ------------------------------------------------------------------
  // CHANGES THAT ARE SHOWN BEFORE THEY ARE MADE (an update of a locked schedule; Give classes)
  // ------------------------------------------------------------------
  // What a list of changes is worked out from. When any of it changes while the list is open (somebody
  // else's save was loaded), the list is closed: what is applied is only ever what is true now.
  const changeInputs = [faculty, rooms, sections, storedResult, chair];
  useEffect(() => {
    if (change && change.inputs.some((x, k) => x !== changeInputs[k])) {
      setChange(null);
      setToast("The school's data changed while the list was open, so nothing was applied. Open it again to see the new list.");
    }
  }, [...changeInputs, change]); // eslint-disable-line react-hooks/exhaustive-deps

  // commitChange(version, changes, news, line): the shown change becomes the current version. A locked schedule stays
  // approved: the save declares exactly these classes (server/lock.js). Everyone is told that the schedule was updated
  // (news), each teacher concerned what changed for them, and the security log gets the line.
  function commitChange(version, changes, news, line) {
    const stamped = {
      ...version,
      id: Date.now(),
      generatedAt: new Date().toISOString()
    };
    setResult(stamped);
    setScheduleHistory(prev => [stamped, ...prev].slice(0, 20));
    if (locked || anyApproved) wantLock({
      kind: "change",
      subjects: changes.map(c => sections[c.index].id)
    });
    changeNotes(changes).forEach(n => pushNotification(n.message, {
      facultyId: n.facultyId
    }));
    pushNotification(news, SCHEDULE_NEWS);
    audit("Schedule", line + " (" + namesText(changes.map(c => nameOfClass(sections[c.index]))) + ")");
    setChange(null);
    setPage("schedules");
  }
  // changeNotes(changes) -> [{ facultyId, message }]: what each teacher is told about their own classes. Nobody else's
  // name is in it.
  function changeNotes(changes) {
    const room = g => roomLabel(g.roomId, roomById);
    return faculty.map(f => {
      const parts = changes.map(c => {
        const sec = sections[c.index],
          time = g => E.timeText(sec, g);
        const name = nameOfClass(sec),
          was = !!time(c.from) && c.from.facultyId === f.id,
          now = c.to.facultyId === f.id;
        return was && now ? time(c.from) === time(c.to) ? name + " is now in " + room(c.to) + " (" + time(c.to) + ")" : name + " moves from " + time(c.from) + " to " + time(c.to) + " (" + room(c.to) + ")" : now ? "now teaches " + name + " (" + time(c.to) + ", " + room(c.to) + ")" : was ? "no longer teaches " + name + " (" + time(c.from) + ")" : null;
      }).filter(Boolean);
      return parts.length ? {
        facultyId: f.id,
        message: "Schedule change for " + f.name + ": " + parts.join("; ") + "."
      } : null;
    }).filter(Boolean);
  }
  function applyUpdate() {
    const n = change.changes.length,
      rest = change.version.genes.length - n;
    if (change.facultyUpdate) {
      setFaculty(change.facultyUpdate);
    }
    commitChange(change.version, change.changes, scheduleUpdated + n + " class(es) moved, " + rest + " unchanged.", (locked ? "Changed the locked schedule: " : "Updated the schedule: ") + countOf(n, "class", "classes"));
  }

  // A lower employment maximum and the classes needed to meet it are reviewed and saved together.
  function handleSaveFaculty(f, makeAccount) {
    if (makeAccount) wantAccounts({
      make: [f.name]
    });
    const old = facultyModal !== "new" && faculty.find(x => x.id === f.id);
    const nextFaculty = facultyModal === "new" ? [...faculty, f] : faculty.map(x => x.id === f.id ? f : x);
    const oldMaximum = old ? E.maxHoursOf(old.employmentStatus) : f.maxUnits;
    const newMaximum = E.maxHoursOf(f.employmentStatus);
    const assigned = old && result ? (E.hoursByTeacher(faculty, sections, result.genes)[f.id] || 0) + (old.unitsElsewhere || 0) : 0;
    if (old && result && oldMaximum !== newMaximum && assigned > newMaximum) {
      setGenerating(true);
      setTimeout(() => {
        const proposed = {
          ...dataNow,
          faculty: nextFaculty
        };
        const {
          unplaced: cannot,
          ...r
        } = DEP.repair(proposed, result.genes, {
          generations: 100,
          popSize: 40,
          keepOthers: locked || anyApproved
        });
        const remainingHours = (E.hoursByTeacher(nextFaculty, sections, r.genes)[f.id] || 0) + (f.unitsElsewhere || 0);
        const statusChange = {
          name: f.name,
          from: old.employmentStatus || "Full-time",
          to: f.employmentStatus,
          currentHours: assigned,
          maximum: newMaximum,
          remainingHours,
          overLimit: remainingHours > newMaximum
        };
        const failures = (cannot || []).map(index => ({
          index,
          why: whyUnplaced(index, {
            ...proposed,
            timeSlots,
            genes: r.genes
          })
        }));
        if (statusChange.overLimit && failures.length === 0) {
          const index = r.genes.findIndex(g => g.facultyId === f.id);
          if (index >= 0) failures.push({
            index,
            why: f.name + " would still teach " + remainingHours + " hours, above the new " + newMaximum + "-hour maximum."
          });
        }
        E.findConflictingIndices(proposed.faculty, proposed.rooms, proposed.sections, timeSlots, r.genes).forEach(index => {
          if (!failures.some(x => x.index === index)) failures.push({
            index,
            why: "This class still breaks a schedule rule after the proposed repair. Resolve the conflict before changing the employment status."
          });
        });
        if (r.violations.total > 0 && failures.length === 0) {
          const index = r.genes.findIndex(g => g.facultyId === f.id);
          if (index >= 0) failures.push({
            index,
            why: "The schedule still has unresolved conflicts after the proposed repair. Resolve them before changing the employment status."
          });
        }
        statusChange.blocked = statusChange.overLimit || failures.length > 0 || r.violations.total > 0;
        const stamped = {
          ...r,
          id: Date.now(),
          generatedAt: new Date().toISOString(),
          approvalStatus: "Pending Review",
          approvalComment: "",
          settings: {
            generations: 100,
            popSize: 40
          },
          kind: "update",
          updateSummary: {
            changes: r.changes,
            moved: r.changes.length,
            unchanged: r.genes.length - r.changes.length,
            shifted: r.shiftedToMakeRoom || 0,
            reasons: []
          }
        };
        const version = locked ? {
          ...stamped,
          approvalStatus: result.approvalStatus,
          approvalComment: result.approvalComment,
          approvedAt: result.approvedAt,
          approvedBy: result.approvedBy
        } : stamped;
        const reason = f.name + "'s new maximum is lower than the current assigned load; review the proposed class changes before saving the status.";
        setGenerating(false);
        if (old && !sameText(old.name, f.name)) pendingRenamesRef.current.push({
          from: old.name,
          to: f.name
        });
        setChange({
          kind: "update",
          version,
          changes: r.changes,
          unplaced: failures,
          reasons: [reason],
          inputs: changeInputs,
          facultyUpdate: nextFaculty,
          statusChange
        });
      }, 60);
      return;
    }
    if (old && !sameText(old.name, f.name)) pendingRenamesRef.current.push({
      from: old.name,
      to: f.name
    });
    setFaculty(nextFaculty);
    if (facultyModal === "new" && result && SA.can(role, "editSchedule")) setGivePrompt(f.id);
  }

  // Give classes: which classes a teacher (a new one, usually) should take over, by E.giveClasses' fixed rule. The list
  // is shown first (GiveClassesModal), any line can be unticked, and only the ticked classes change.
  function openGive(teacherId) {
    if (!result || !SA.can(role, "editSchedule")) return;
    setGivePrompt(null);
    const v = DEP.engineView(dataNow);
    setChange({
      kind: "give",
      teacherId,
      off: [],
      give: E.giveClasses(v.faculty, v.rooms, v.sections, timeSlots, result.genes, teacherId, {
        locked: locked || anyApproved
      }),
      inputs: changeInputs
    });
  }
  function toggleGive(index) {
    setChange(c => ({
      ...c,
      off: c.off.includes(index) ? c.off.filter(i => i !== index) : c.off.concat(index)
    }));
  }
  function applyGive() {
    const teacher = facultyById[change.teacherId],
      picks = change.give.picks.filter(p => !change.off.includes(p.index));
    if (!teacher || !picks.length) return;
    const genes = E.withPicks(result.genes, sections, picks),
      n = picks.length;
    const violations = DEP.conflicts(dataNow, genes);
    const {
      changes: _changes,
      affectedCount: _affected,
      shiftedToMakeRoom: _shifted,
      ...base
    } = result; // an earlier update's figures
    // The flag that an update is needed stays only while something still is (another teacher's times, another new subject).
    const open = DEP.affected(dataNow, genes).length > 0;
    const changes = picks.map(({
      index,
      from,
      to
    }) => ({
      index,
      from,
      to
    }));
    commitChange({
      ...base,
      kind: "update",
      genes,
      violations,
      feasible: violations.total === 0,
      fitness: E.fitness(faculty, rooms, sections, timeSlots, genes),
      needsRegeneration: open ? result.needsRegeneration : null,
      updateSummary: {
        changes,
        moved: n,
        unchanged: genes.length - n,
        shifted: 0,
        reasons: [],
        gaveTo: teacher.name
      }
    }, changes, scheduleUpdated + countOf(n, "class", "classes") + (n === 1 ? " has" : " have") + " a new teacher, " + (genes.length - n) + " unchanged.", (locked ? "Changed the locked schedule: gave " : "Gave ") + countOf(n, "class", "classes") + " to " + teacher.name);
  }

  // Save a subject (add or edit). If a schedule exists and this change means
  // some class must be (re)placed — a new subject, a new fixed time, a new
  // requirement — the schedule is flagged so it can be updated. A change of only
  // the platform codes never is: they are part of the class, not of the timetable.
  // After a change to teachers, rooms or subjects, re-counts the current schedule's conflicts and marks it as waiting
  // for an update (Update affected classes). trigger = { kind, reason }; triggers pile up until the next update.
  // A locked schedule keeps its approval: the update that follows changes only the classes concerned.
  function flagForUpdate(nextFaculty, nextSections, trigger, nextRooms) {
    if (!result) return;
    const violations = DEP.conflicts({
      ...dataNow,
      faculty: nextFaculty,
      rooms: nextRooms || rooms,
      sections: nextSections
    }, result.genes);
    const prev = result.needsRegeneration;
    const triggers = (prev && prev.triggers || []).concat([trigger]);
    setResult({
      ...result,
      violations,
      feasible: violations.total === 0,
      approvalStatus: locked ? result.approvalStatus : "Pending Review",
      needsRegeneration: {
        reason: trigger.reason,
        triggers,
        at: new Date().toISOString()
      }
    });
  }
  function handleSaveSection(sec, isNew) {
    const next = isNew ? [...sections, sec] : sections.map(x => x.id === sec.id ? sec : x);
    const old = isNew ? null : sections.find(x => x.id === sec.id);
    setSections(next);
    if (E.PLATFORMS.some(p => (sec[p.key] || "") !== (old && old[p.key] || ""))) {
      audit("Schedule", (isNew ? "Added" : "Changed") + " the codes of " + nameOfClass(sec));
      tellCodes(next, new Set([sec.id]));
    }
    if (!result || old && E.sameButCodes(old, sec)) return;
    const padded = result.genes.concat(next.slice(result.genes.length).map(() => ({
      facultyId: -1,
      roomId: -1,
      slotId: -1,
      isNew: true
    })));
    const affected = DEP.affected({
      ...dataNow,
      sections: next
    }, padded).length;
    if (affected > 0) {
      flagForUpdate(faculty, next, {
        kind: "subject",
        reason: isNew ? "New subject " + sec.subjectCode + " (" + sec.sectionName + ") needs to be placed." : sec.subjectCode + " (" + sec.sectionName + ") changed — " + affected + " class(es) need re-placing."
      });
    }
  }

  // ---- Platform codes of the classes (OrangeApps, ClassIn) ----
  // tellCodes(next, ids): tells the teachers of these classes (by id, in the current schedule) that their codes changed:
  // each of them the names of their own classes, or one notice for everybody when that would be more than ten people.
  // Never a code.
  function tellCodes(next, ids) {
    if (!result) return;
    const told = faculty.map(f => ({
      f,
      names: next.filter((s, i) => ids.has(s.id) && result.genes[i] && result.genes[i].facultyId === f.id).map(nameOfClass)
    })).filter(x => x.names.length);
    if (told.length > 10) pushNotification("Platform codes were added or changed for " + countOf(ids.size, "class", "classes") + ". Teachers see theirs on the Overview and in My Schedule.", SCHEDULE_NEWS);else told.forEach(x => pushNotification("Platform codes changed for " + x.f.name + ": " + namesText(x.names) + ".", {
      facultyId: x.f.id
    }));
  }
  // The list for the Class codes window: every class, or only those without both codes, with its teacher and time.
  function handleDownloadCodes(onlyLacking) {
    const list = sections.map((s, i) => ({
      s,
      g: result && result.genes[i]
    })).filter(x => !onlyLacking || E.codesOf(x.s).length < E.PLATFORMS.length);
    const infoOf = (s, k) => {
      const g = list[k].g,
        meetings = g ? shownMeetings(s, g) : [],
        f = g && facultyById[g.facultyId];
      return {
        teacher: f ? f.name : "",
        day: meetings.map(m => m.at.day).join(" / "),
        time: meetings.map(m => m.at.time).join(" / ")
      };
    };
    const name = "SchedWiseAI-class-codes-" + new Date().toISOString().slice(0, 10) + ".xlsx";
    return downloadWorkbook(name, SchedImport.codesRows(list.map(x => x.s), infoOf)).then(() => logActivity("Export", name + " (" + countOf(list.length, "class", "classes") + ")"));
  }
  // Apply in the Class codes window: exactly the changes it shows (SchedImport.parseCodes). Not a change of the schedule, so
  // it is made while the schedule is locked too.
  function handleApplyCodes(changes, fileName) {
    if (!SA.can(role, "editSchedule") || !changes.length) return;
    const codes = new Map();
    changes.forEach(c => codes.set(c.id, {
      ...codes.get(c.id),
      [c.key]: c.to
    }));
    const next = sections.map(s => codes.has(s.id) ? E.withCodes(s, codes.get(s.id)) : s),
      what = countOf(codes.size, "class", "classes");
    setSections(next);
    audit("Schedule", "Added or changed the codes of " + what + " (list " + fileName + ")");
    tellCodes(next, new Set(codes.keys()));
    setCodesOpen(false);
    setToast("The codes of " + what + " were added or changed.");
  }

  // Delete a subject. A schedule stores classes BY POSITION (genes[i] belongs to
  // sections[i]), so the matching gene must be removed too — otherwise every
  // class after it would shift onto the wrong subject.
  function handleDeleteSection(id) {
    const k = sections.findIndex(x => x.id === id);
    if (k < 0) return;
    const s = sections[k];
    if (!confirm("Delete " + s.subjectCode + " (" + s.sectionName + ")?\n\nIts class is also removed from the current schedule and from saved versions. This cannot be undone.")) return;
    const next = sections.filter(x => x.id !== id);
    setSections(next);
    pendingRemovedRef.current.sections.push(id);
    const dropK = res => res && res.genes && res.genes.length > k ? {
      ...res,
      genes: res.genes.filter((_, i) => i !== k),
      updateSummary: null
    } : res;
    if (result) {
      const r2 = dropK(result);
      const violations = DEP.conflicts({
        ...dataNow,
        sections: next
      }, r2.genes);
      setResult({
        ...r2,
        violations,
        feasible: violations.total === 0
      });
    }
    setScheduleHistory(prev => prev.map(dropK));
  }

  // Delete a teacher or room. Classes that were using it now break a rule, so the
  // schedule is flagged for an update (otherwise it would still read "conflict-free").
  function handleDeleteFaculty(id) {
    const who = faculty.find(x => x.id === id);
    if (who && who.shared) return; // only the Super Admin changes a teacher of several departments
    const teaching = result ? result.genes.filter(g => g.facultyId === id).length : 0;
    if (!confirm("Delete " + (who ? who.name : "this teacher") + "?\n\n" + (teaching ? "They teach " + teaching + " class(es) in the current schedule; those classes will need a new teacher (Update affected classes). " : "") + "This cannot be undone.")) return;
    const next = faculty.filter(f => f.id !== id);
    setFaculty(next);
    pendingRemovedRef.current.faculty.push(id);
    const used = result ? result.genes.filter(g => g.facultyId === id).length : 0;
    if (used > 0) {
      const f = faculty.find(x => x.id === id);
      flagForUpdate(next, sections, {
        kind: "removed",
        reason: (f ? f.name : "A teacher") + " was removed — " + used + " class(es) need a new teacher."
      });
    }
  }
  function handleDeleteRoom(id) {
    if (!SA.can(role, "editRooms")) return;
    const room = rooms.find(x => x.id === id);
    const inUse = result ? result.genes.filter(g => g.roomId === id).length : 0;
    if (!confirm("Delete " + (room ? room.name : "this room") + "?\n\n" + (inUse ? inUse + " class(es) use it in the current schedule; they will need a new room (Update affected classes). " : "") + "This cannot be undone.")) return;
    const next = rooms.filter(r => r.id !== id);
    setRooms(next);
    const used = result ? result.genes.filter(g => g.roomId === id).length : 0;
    if (used > 0) {
      const r = rooms.find(x => x.id === id);
      flagForUpdate(faculty, sections, {
        kind: "removed",
        reason: (r ? r.name : "A room") + " was removed — " + used + " class(es) need a new room."
      }, next);
    }
  }

  // Manual edit of one class. Arrays in state must not be changed in place,
  // so we copy the genes, change one entry, then re-run the rule checker.
  // Any edit sends the schedule back to "Pending Review".
  function handleEditAssignment(index, newGene) {
    if (!result || refuseLocked()) return;
    const newGenes = result.genes.slice();
    newGenes[index] = newGene;
    const violations = DEP.conflicts(dataNow, newGenes);
    setResult({
      ...result,
      genes: newGenes,
      violations,
      feasible: violations.total === 0,
      approvalStatus: "Pending Review"
    });
  }

  // Manual removal of one class: mark it -1 ("unscheduled") and re-check rules.
  function handleDeleteAssignment(index) {
    if (!result || refuseLocked()) return;
    const newGenes = result.genes.slice();
    newGenes[index] = {
      facultyId: -1,
      roomId: -1,
      slotId: -1
    };
    const violations = DEP.conflicts(dataNow, newGenes);
    setResult({
      ...result,
      genes: newGenes,
      violations,
      feasible: violations.total === 0,
      approvalStatus: "Pending Review"
    });
  }

  // A department's answer for this schedule (POST /api/signoff), or a Super Admin reopening one ("reopen"). The answer is
  // given for what is on screen, so a change still being saved goes first. Returns whether it was recorded.
  async function handleSignoff(department, answer, comment) {
    if (!result) return false;
    if (dirtyRef.current || savingRef.current) {
      setToast("Your last change is still being saved. Try again in a moment.");
      return false;
    }
    const part = approvals.find(a => a.id === department);
    if (answer === "approved" && part) {
      const theirs = DEP.lockedSubjects([{
        ...part,
        status: "approved"
      }], sections);
      const left = DEP.affected(dataNow, result.genes).filter(i => theirs.has(sections[i].id)).length;
      if (left && !confirm(countOf(left, "class", "classes") + " of " + part.name + (left === 1 ? " still has a conflict or waits for a place." : " still have conflicts or wait for a place.") + " Approve anyway?")) return false;
    }
    try {
      await api.send("POST", "/api/signoff", {
        department,
        answer,
        comment,
        version: versionRef.current
      });
      applyData(await api.get("/api/data"));
      return true;
    } catch (e) {
      if (e.body && e.body.signedOut) {
        onSignedOut(e.message);
        return false;
      }
      if (e.status === 409) {
        try {
          applyData(await api.get("/api/data"));
        } catch (e2) {/* the next check tries again */}
      }
      setToast(e.message);
      return false;
    }
  }

  // Unlock the approved schedule (Super Admin): it goes back to Pending Review, and everything works as before.
  function handleUnlock() {
    if (!locked || !SA.can(role, "approveSchedule")) return;
    if (!confirm("Unlock the approved schedule?\n\nIt goes back to Pending Review, and any class can be changed until it is approved again.")) return;
    const {
      approvedAt,
      approvedBy,
      ...rest
    } = result;
    setResult({
      ...rest,
      approvalStatus: "Pending Review",
      approvalComment: ""
    });
    wantLock({
      kind: "unlock"
    });
    pushNotification("Schedule unlocked: it is under review again and may change.", SCHEDULE_NEWS);
    audit("Schedule", "Unlocked the approved schedule");
  }

  // Make an older saved version the current schedule again.
  function handleRestoreHistory(entry) {
    if (refuseDataChange()) return;
    // Re-check the old version against TODAY's data (e.g. availability may have
    // changed since it was generated), so its conflict count is accurate.
    const violations = E.countViolations(faculty, rooms, sections, timeSlots, entry.genes);
    entry = {
      ...entry,
      violations,
      feasible: violations.total === 0
    };
    // Subjects added after that version are not in it: they wait for an update, like any new subject.
    const missing = sections.length - entry.genes.length;
    if (missing > 0) {
      const reason = countOf(missing, "subject") + " added after this version " + (missing === 1 ? "needs" : "need") + " to be placed.";
      entry = {
        ...entry,
        approvalStatus: "Pending Review",
        needsRegeneration: {
          reason,
          triggers: [{
            kind: "subject",
            reason
          }],
          at: new Date().toISOString()
        }
      };
    }
    setResult(entry);
    if (E.isLocked(entry)) audit("Schedule", "Restored an approved schedule (version of " + dateAndTime(entry.generatedAt) + ")"); // it is locked again
    pushNotification("Restored schedule from " + new Date(entry.generatedAt).toLocaleString() + ".", SCHEDULE_NEWS);
    setPage("schedules");
  }

  // Replace all data with fresh sample data (asks for confirmation first).
  // `kind` = "standard" or "expanded"; the sidebar's Reset keeps whichever sample is loaded,
  // and after an upload (kind "school") it loads the standard sample.
  function resetDemoData(kind) {
    if (!SA.can(role, "resetData") || refuseDataChange()) return; // only roles the permission table allows (the button is hidden for the others)
    const k = kind === "expanded" || kind === "standard" ? kind : datasetKind === "expanded" ? "expanded" : "standard";
    const label = k === "expanded" ? "the expanded multi-program sample (about 22 faculty, 48 subjects, 10 labs)" : "the standard sample (9 faculty, 18 subjects, 6 labs)";
    const question = datasetKind === "school" ? "Replace your school's data" + (datasetInfo ? " (uploaded from " + datasetInfo.fileName + ")" : "") + " with " + label + "?\n\n" + "This clears your faculty, subjects, rooms, history and the current schedule, and cannot be undone. " + "If you may need your school's data later, press Cancel and download a backup first (Settings → Backup and restore)." : "Replace all data with " + label + "? This clears faculty, subjects, rooms, history and the current schedule.";
    if (!confirm(question)) return;
    const d = normalizeData(freshData(k));
    setFaculty(d.faculty);
    setFacultyRoster([]);
    setRooms(d.rooms);
    setSections(d.sections);
    setResult(null);
    setScheduleHistory([]);
    setActivityLog([]);
    setDatasetKind(k);
    setDatasetInfo(null);
    setTestLog([]);
    setSampleChosen(true); // loaded on purpose, so it may be scheduled
    setNotifications(prev => prev.map(SA.forStaffOnly)); // new teachers may reuse old teacher numbers
    pushNotification("Loaded " + (k === "expanded" ? "the expanded multi-program sample." : "the standard sample."));
    audit("Data", "Replaced all data with the " + (k === "expanded" ? "expanded multi-program" : "standard") + " sample");
  }

  // ---- The Excel importer (a card in Class Schedules' right column; see importer.js and section 4c) ----
  // The template and the current data also have the Deans and Program Chairs sheet (their accounts, with each one's position),
  // for those who manage accounts.
  async function handleDownloadTemplate() {
    const departments = SA.can(role, "manageAccounts") ? (await api.get("/api/departments")).departments : undefined;
    return downloadWorkbook("SchedWiseAI-template.xlsx", SchedImport.templateRows({
      departments
    })).then(() => logActivity("Export", "SchedWiseAI-template.xlsx (blank template)"));
  }
  async function handleDownloadCurrentData() {
    const name = "SchedWiseAI-data-" + new Date().toISOString().slice(0, 10) + ".xlsx";
    let chairs;
    if (SA.can(role, "manageAccounts")) {
      const [{
        accounts
      }, {
        departments
      }] = await Promise.all([api.get("/api/accounts"), api.get("/api/departments")]);
      chairs = accounts.filter(a => SA.isScoped(a.role) && DEP.findDepartment(departments, a.department)).map(a => ({
        employeeNo: a.username,
        name: a.name,
        lastName: a.lastName,
        firstName: a.firstName,
        middleName: a.middleName,
        department: DEP.findDepartment(departments, a.department).name,
        position: SA.roleLabel(a.role)
      }));
    }
    return downloadWorkbook(name, SchedImport.currentDataRows({
      faculty,
      sections,
      rooms,
      chairs
    })).then(() => logActivity("Export", name + " (" + faculty.length + " faculty, " + sections.length + " subjects, " + rooms.length + " rooms)"));
  }
  // Replaces the data with a checked upload, all at once. Like Reset Data it clears the
  // schedule and its saved versions; notifications and the activity log are kept,
  // but earlier notifications become staff-only (new teachers may reuse old teacher numbers).
  // accounts ({ make, follow, chairs }, from "Replace your data?"): the accounts are made by the server in the same save.
  // roster (parseWorkbook's roster): the workbook's Faculty sheet, kept so Add Faculty can take a teacher's ID number from it.
  function handleApplySchoolData(data, fileName, accounts, roster) {
    if (!SA.can(role, "uploadData") || refuseDataChange()) return;
    if (accounts && SA.can(role, "manageAccounts") && (accounts.make || accounts.follow.length || accounts.chairs || accounts.deleteAccounts)) wantAccounts({
      make: accounts.make ? "all" : null,
      follow: accounts.follow,
      chairs: accounts.chairs,
      deleteAccounts: accounts.deleteAccounts
    });
    const d = normalizeData({
      faculty: data.faculty,
      sections: data.sections,
      rooms: data.rooms,
      facultyRoster: roster || []
    });
    setFaculty(d.faculty);
    setFacultyRoster(d.facultyRoster);
    setSections(d.sections);
    setRooms(d.rooms);
    setResult(null);
    setScheduleHistory([]);
    setTestLog([]);
    setNotifications(prev => prev.map(SA.forStaffOnly));
    setChairDept("All");
    setSelectedFacultyId(null);
    setDatasetKind("school");
    setDatasetInfo({
      fileName,
      uploadedAt: new Date().toISOString()
    });
    const counts = countOf(d.faculty.length, "teacher") + ", " + countOf(d.sections.length, "subject") + ", " + countOf(d.rooms.length, "room");
    pushNotification("Uploaded school data from " + fileName + ": " + counts + ".");
    logActivity("Upload", fileName + " (" + counts + ")");
    audit("Data", "Uploaded the school's data from " + fileName + " (" + counts + ")");
    setToast("Your school's data is in: " + counts + ". Press Generate Schedule to build their timetable.");
    goToPage("schedules");
  }

  // Backup: everything as a .json file, locked with the password the person typed (section 4b,
  // cipher.js). Returns { ok, message } for the form that asked for the password.
  async function handleDownloadBackup(password) {
    if (!SA.can(role, "backup")) return {
      ok: false,
      message: "Your role cannot download backups."
    };
    const name = "schedwiseai-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    const backup = makeBackup({
      faculty,
      facultyRoster,
      rooms,
      sections,
      result,
      notifications,
      scheduleHistory,
      activityLog,
      chairDept,
      datasetKind,
      datasetInfo,
      sampleChosen
    });
    let file;
    try {
      file = await SC.protectText(JSON.stringify(backup), password);
    } catch (e) {
      return {
        ok: false,
        message: "The backup could not be locked, so nothing was downloaded (" + e.message + ")."
      };
    }
    downloadJSON(name, file);
    logActivity("Backup", name + " (password-protected; " + faculty.length + " faculty, " + sections.length + " subjects)");
    // The download has happened whatever becomes of the next save, so its log line goes on its own.
    api.send("POST", "/api/audit", {
      kind: "Backup",
      detail: "Downloaded a password-protected backup of all data (" + name + ")"
    }).catch(e => {
      if (e.body && e.body.signedOut) onSignedOut(e.message);
    });
    return {
      ok: true,
      message: "Backup downloaded, protected with your password. Keep the password somewhere other than the file: without it the backup cannot be opened."
    };
  }
  // Restore: a password-protected file is opened with its password first (openBackupText; without
  // one, the answer is { needsPassword } and the page asks for it). Then the backup is fully checked,
  // and nothing changes unless it is valid AND the user confirms. Replaces the data only. Who is
  // signed in, and as which role, stays as it is.
  async function handleRestoreBackup(text, fileName, password) {
    if (!SA.can(role, "backup")) return {
      ok: false,
      message: "Your role cannot restore backups."
    };
    const o = await openBackupText(text, password);
    if (o.needsPassword) return {
      ok: false,
      needsPassword: true,
      message: o.message || ""
    };
    if (o.error) return {
      ok: false,
      message: o.error
    };
    const p = parseBackup(o.text);
    if (p.error) return {
      ok: false,
      message: p.error
    };
    const c = p.counts;
    const when = p.exportedAt ? new Date(p.exportedAt).toLocaleString() : "an unknown date";
    if (!confirm("Restore \"" + fileName + "\" (saved " + when + ")?\n\nIt contains " + c.faculty + " faculty, " + c.sections + " subjects, " + c.rooms + " rooms" + (c.hasSchedule ? ", a schedule and " + c.versions + " saved version(s)" : ", and no schedule") + "." + (p.note ? " " + p.note : "") + "\n\nThis REPLACES all of the school's current data in SchedWiseAI, for everyone, and cannot be undone. Download a backup first if you want to keep it." + (locked ? "\n\nThe current schedule is approved and locked. Restoring the backup replaces it too." : "") + (o.protectedFile ? "" : "\n\nThis backup is not password-protected: anyone with the file can read it. After restoring, download a new (protected) backup and delete this file."))) {
      return {
        ok: false,
        message: "Restore cancelled. Nothing was changed."
      };
    }
    const n = p.data;
    wantLock({
      kind: "restore"
    }); // a backup may replace a locked schedule, and may hold an approved one
    setFaculty(n.faculty);
    setFacultyRoster(n.facultyRoster || []);
    setRooms(n.rooms);
    setSections(n.sections);
    setResult(n.result || null);
    setNotifications(n.notifications);
    setScheduleHistory(n.scheduleHistory);
    setActivityLog(n.activityLog);
    setChairDept(n.chairDept || "All");
    setDatasetKind(n.datasetKind === "expanded" || n.datasetKind === "school" ? n.datasetKind : "standard");
    setDatasetInfo(n.datasetKind === "school" ? n.datasetInfo || null : null);
    setSampleChosen(n.sampleChosen === true);
    setTestLog([]);
    setSelectedFacultyId(null);
    pushNotification("Restored data from backup \"" + fileName + "\".");
    audit("Backup", "Replaced all data with the backup “" + fileName + "” (" + (o.protectedFile ? "password-protected" : "not password-protected") + ")");
    return {
      ok: true,
      message: "Restored " + c.faculty + " faculty, " + c.sections + " subjects and " + c.rooms + " rooms from \"" + fileName + "\"." + (p.note ? " " + p.note : "")
    };
  }

  // The Super Admin names the school's Data Protection Officer for the privacy notice (Settings).
  // The server saves and logs it. Returns null when saved, otherwise the reason.
  async function handleSavePrivacy(changes) {
    if (!SA.can(role, "editPrivacyNotice")) return "Your role cannot do that.";
    try {
      setPrivacy(await api.send("PUT", "/api/privacy", {
        dpoName: changes.dpoName,
        dpoContact: changes.dpoContact
      }));
      return null;
    } catch (e) {
      if (e.body && e.body.signedOut) {
        onSignedOut(e.message);
        return null;
      }
      return e.message;
    }
  }

  // Testing tools: deliberately add a conflict (or all of them) to the current schedule.
  // The result is recounted, sent back to "Pending Review", and flagged so testers can
  // try "Update affected classes" on it. Each step is logged and notified.
  function handleCreateTestConflict(kind) {
    if (!result || !SA.can(role, "makeTestConflicts") || refuseDataChange()) return;
    const kinds = kind === "all" ? TEST_CONFLICT_KINDS.map(k => k[0]) : [kind];
    let data = {
      faculty,
      rooms,
      sections,
      timeSlots,
      genes: result.genes
    };
    const messages = [];
    kinds.forEach(k => {
      const res = makeTestConflict(k, data);
      const label = (TEST_CONFLICT_KINDS.find(x => x[0] === k) || [k, k])[1];
      if (res.error) {
        messages.push({
          ok: false,
          text: label + ": skipped. " + res.error
        });
        return;
      }
      data = {
        ...data,
        genes: res.genes,
        sections: res.sections,
        faculty: res.faculty
      };
      messages.push({
        ok: true,
        text: label + ": " + res.message
      });
    });
    if (messages.some(m => m.ok)) {
      if (data.sections !== sections) setSections(data.sections);
      if (data.faculty !== faculty) setFaculty(data.faculty);
      const violations = E.countViolations(data.faculty, rooms, data.sections, timeSlots, data.genes);
      const prev = result.needsRegeneration;
      const trigger = {
        kind: "test",
        reason: "Test conflicts were added (" + messages.filter(m => m.ok).length + ")."
      };
      setResult({
        ...result,
        genes: data.genes,
        violations,
        feasible: violations.total === 0,
        approvalStatus: "Pending Review",
        updateSummary: null,
        needsRegeneration: {
          reason: trigger.reason,
          triggers: (prev && prev.triggers || []).concat([trigger]),
          at: new Date().toISOString()
        }
      });
      pushNotification("Test conflict(s) added: " + messages.filter(m => m.ok).length + ". Conflicts now: " + violations.total + ".");
      logActivity("Test", messages.filter(m => m.ok).length + " test conflict(s) added");
    }
    setTestLog(prev => messages.concat(prev).slice(0, 20));
  }

  // Lookup tables: find a faculty member / room / time slot by id instantly.
  const facultyById = Object.fromEntries(faculty.map(f => [f.id, f]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));
  const slotById = Object.fromEntries(timeSlots.map(t => [t.id, t]));
  const roleLabel = role ? roleLabelOf(role) : "";
  // Who "I" am when signed in as Faculty: the teacher the account is linked to (by name,
  // on the Accounts page). There is no fallback: an account that is not linked sees a
  // message, never another teacher's schedule.
  const myFaculty = role === "faculty" ? SA.linkedFaculty(me, faculty) : null;
  const currentUserName = me ? me.name : "";
  // The notifications this person may see (SA.canSeeNotification): a Faculty Member gets
  // schedule news and news about their own classes; the Super Admin
  // all of them, a Chair those the server gave them (their department's). Read marks are per account.
  const myFacultyId = myFaculty ? myFaculty.id : null;
  const canSee = n => SA.canSeeNotification(n, role, myFacultyId);
  const myNotifications = notifications.filter(n => canSee(n) && !clearedIds.has(n.id)).map(n => ({
    ...n,
    unread: !readIds.has(n.id) && SA.isUnreadFor(n, me.id)
  }));
  const unreadCount = myNotifications.filter(n => n.unread).length;

  // ---- Live: what the others change, every few seconds ----
  // While the page is shown, the browser asks the server every 5 seconds whether the data changed (GET /api/live/<version>),
  // and at once when the page is shown again. Asking is not activity, so the 15-minute sign-out still comes. Newer data is
  // put on screen only when nothing of this person's waits to be saved and no window is open (otherwise the next check
  // tries again), so nothing is lost; a new notification for this person pops up as a message.
  const liveRef = useRef(null);
  liveRef.current = {
    quiet: () => !generating && !dirtyRef.current && !savingRef.current && !document.querySelector("[role=dialog]"),
    take(answer) {
      if (canSave && JSON.stringify(dataSnapshot()) !== savedJsonRef.current) return; // a change the save has not seen yet
      const known = new Set(notifications.map(n => n.id));
      applyData(answer);
      const fresh = (answer.data && answer.data.notifications || []).filter(n => !known.has(n.id) && canSee(n) && SA.isUnreadFor(n, me.id));
      if (fresh.length) setToast((fresh.length === 1 ? "New notification: " : countOf(fresh.length, "new notification") + ". The newest: ") + fresh[0].message);
    }
  };
  useEffect(() => {
    let asking = false;
    async function check() {
      if (asking || document.hidden || !liveRef.current.quiet()) return;
      asking = true;
      try {
        const r = await api.get("/api/live/" + versionRef.current);
        if (r.data !== undefined && r.version > versionRef.current && liveRef.current.quiet()) liveRef.current.take(r);
      } catch (e) {
        if (e.body && e.body.signedOut) onSignedOut(e.message); // anything else (the server not answering): the next check tries again
      } finally {
        asking = false;
      }
    }
    const timer = setInterval(check, LIVE_CHECK_MS);
    const onShown = () => {
      if (!document.hidden) check();
    };
    document.addEventListener("visibilitychange", onShown);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Back and Forward ----
  // Each change of page goes into the browser's history (a tab inside a page does not), so Back opens the page before.
  // A page this role may not see is never opened that way.
  const firstPageRef = useRef(true);
  useEffect(() => {
    if (firstPageRef.current) {
      firstPageRef.current = false;
      window.history.replaceState({
        page
      }, "");
      return;
    }
    if (!window.history.state || window.history.state.page !== page) window.history.pushState({
      page
    }, "");
  }, [page]);
  useEffect(() => {
    const onMove = e => {
      const p = e.state && e.state.page;
      if (p && SA.canSeePage(role, p)) setPage(p);
    };
    window.addEventListener("popstate", onMove);
    return () => window.removeEventListener("popstate", onMove);
  }, [role]);

  // Change page and close the mobile sidebar. A page this role may not see (permission
  // table) is never opened, whatever link asked for it.
  function goToPage(key) {
    if (!SA.canSeePage(role, key)) return;
    setPage(key);
    setRoomPopup(null);
    setAccountPopup(null);
    setSidebarOpen(false);
  }
  // Brings the person to the Excel importer on Class Schedules, with the focus on it.
  function openSchoolData() {
    setImporterWanted(true);
    goToPage("schedules");
  }
  // The page shown: the chosen one if this role may see it, otherwise the Overview.
  const shownPage = SA.canSeePage(role, page) ? page : "dashboard";
  const onPage = key => shownPage === key;
  const schoolDataCard = /*#__PURE__*/React.createElement(SchoolDataCard, {
    wanted: importerWanted,
    onShown: () => setImporterWanted(false),
    datasetKind: datasetKind,
    datasetInfo: datasetInfo,
    faculty: faculty,
    canMakeAccounts: SA.can(role, "manageAccounts"),
    meId: me ? me.id : null,
    onDownloadTemplate: handleDownloadTemplate,
    onDownloadCurrent: handleDownloadCurrentData,
    lockedWhy: dataLockedWhy,
    codesLost: next => datasetKind === "school" ? SchedImport.codesLost(sections, next) : 0,
    onApply: handleApplySchoolData,
    onDownloadBackup: handleDownloadBackup
  });
  // Class Schedules: the page, or for a Faculty Member the My Full Schedule window (their Overview's My week).
  const schedulesPage = /*#__PURE__*/React.createElement(SchedulesPage, {
    result: result,
    sections: sections,
    facultyById: facultyById,
    roomById: roomById,
    timeSlots: timeSlots,
    generating: generating,
    onGenerate: handleGenerate,
    canGenerate: canGenerate,
    onOpenSetup: () => setImporterWanted(true),
    department: chair ? chair.department : null,
    importer: SA.can(role, "uploadData") ? schoolDataCard : null,
    importerWanted: importerWanted,
    tab: scheduleTab,
    setTab: setScheduleTab,
    role: role,
    faculty: faculty,
    rooms: rooms,
    focus: conflictFocus,
    onBackToConflicts: () => goToPage("conflicts"),
    selectedFacultyId: selectedFacultyId,
    setSelectedFacultyId: setSelectedFacultyId,
    onEditAssignment: (index, gene) => refuseHeld(index) || setAssignmentModal({
      index,
      gene
    }),
    approvals: approvals,
    onSignoff: handleSignoff,
    onUnlock: handleUnlock,
    onGiveClasses: SA.can(role, "editSchedule") ? openGive : null,
    onClassCodes: SA.can(role, "editSchedule") ? () => setCodesOpen(true) : null,
    onUpdateSchedule: handleUpdateSchedule,
    myFacultyId: myFaculty ? myFaculty.id : null,
    accountId: me ? me.id : null,
    history: SA.can(role, "viewHistory") ? scheduleHistory : null,
    onRestoreHistory: handleRestoreHistory,
    restoreLockedWhy: dataLockedWhy
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "flex min-h-screen"
  }, sidebarOpen && /*#__PURE__*/React.createElement("div", {
    className: "fixed inset-0 bg-black/40 z-40 md:hidden",
    onClick: () => setSidebarOpen(false)
  }), /*#__PURE__*/React.createElement("aside", {
    className: "no-print w-64 shrink-0 bg-[#0b1d4a] flex flex-col justify-between py-5 h-screen fixed md:sticky top-0 left-0 z-50 " + "transition-transform duration-200 ease-in-out " + (sidebarOpen ? "translate-x-0" : "-translate-x-full") + " md:translate-x-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "overflow-y-auto"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center justify-between px-5 pb-6"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2.5"
  }, /*#__PURE__*/React.createElement("div", {
    className: "w-9 h-9 rounded-xl bg-amber-400 flex items-center justify-center shrink-0"
  }, /*#__PURE__*/React.createElement(IconCalendar, {
    size: 18,
    className: "text-[#0b1d4a]"
  })), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-white font-semibold text-[15px] leading-tight"
  }, "SchedWiseAI"), /*#__PURE__*/React.createElement("div", {
    className: "text-[#A0ABC6] text-[12px] leading-tight"
  }, "World Citi Colleges"))), /*#__PURE__*/React.createElement("button", {
    onClick: () => setSidebarOpen(false),
    "aria-label": "Close menu",
    className: "md:hidden text-[#B4BDD3] hover:text-white p-1"
  }, /*#__PURE__*/React.createElement(IconX, {
    size: 18
  }))), /*#__PURE__*/React.createElement("div", {
    className: "px-5 pb-2 pt-2 text-[12px] tracking-wide text-[#8F9BBA] font-medium"
  }, "Workspace"), /*#__PURE__*/React.createElement("nav", {
    className: "px-3 space-y-0.5"
  }, visibleNav.map(item => {
    const Icon2 = item.icon;
    const active = page === item.key;
    const badge = item.key === "conflicts" && result && !result.feasible ? result.violations.total : null;
    return /*#__PURE__*/React.createElement("button", {
      key: item.key,
      onClick: () => goToPage(item.key),
      className: "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors " + (active ? "bg-white/10 text-white border-l-2 border-amber-400 pl-3" : "text-[#B4BDD3] hover:text-white hover:bg-white/5")
    }, /*#__PURE__*/React.createElement(Icon2, {
      size: 17,
      className: active ? "text-amber-400" : ""
    }), /*#__PURE__*/React.createElement("span", {
      className: "flex-1 text-left"
    }, item.label), badge ? /*#__PURE__*/React.createElement("span", {
      className: "bg-rose-600 text-white text-[10px] font-semibold rounded-full w-5 h-5 flex items-center justify-center"
    }, badge) : null);
  })), /*#__PURE__*/React.createElement("div", {
    className: "px-5 pb-2 pt-6 text-[12px] tracking-wide text-[#8F9BBA] font-medium"
  }, "Account"), /*#__PURE__*/React.createElement("nav", {
    className: "px-3 space-y-0.5"
  }, SA.can(role, "resetData") && /*#__PURE__*/React.createElement("button", {
    onClick: () => resetDemoData(),
    className: "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#B4BDD3] hover:text-white hover:bg-white/5"
  }, /*#__PURE__*/React.createElement(IconRefresh, {
    size: 17
  }), /*#__PURE__*/React.createElement("span", null, "Reset Data")), /*#__PURE__*/React.createElement("button", {
    onClick: () => goToPage("settings"),
    className: "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#B4BDD3] hover:text-white hover:bg-white/5"
  }, /*#__PURE__*/React.createElement(IconSettings, {
    size: 17
  }), /*#__PURE__*/React.createElement("span", null, "Settings")), /*#__PURE__*/React.createElement("button", {
    onClick: signOutAfterSaving,
    className: "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#B4BDD3] hover:text-white hover:bg-white/5"
  }, /*#__PURE__*/React.createElement(IconLogOut, {
    size: 17
  }), /*#__PURE__*/React.createElement("span", null, "Sign Out")))), /*#__PURE__*/React.createElement("div", {
    className: "mx-3 px-2 shrink-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2.5 px-2 py-2 rounded-lg bg-white/5"
  }, /*#__PURE__*/React.createElement("div", {
    className: "w-8 h-8 rounded-full bg-amber-400 flex items-center justify-center text-[#0b1d4a] font-semibold text-xs shrink-0"
  }, initials(currentUserName)), /*#__PURE__*/React.createElement("div", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-white text-[14px] font-semibold leading-tight truncate"
  }, currentUserName), /*#__PURE__*/React.createElement("div", {
    className: "text-[#A0ABC6] text-[12px] leading-tight truncate"
  }, roleLabel), chair && /*#__PURE__*/React.createElement("div", {
    className: "text-[#A0ABC6] text-[12px] leading-tight truncate",
    title: chair.department.name
  }, chair.department.name))))), /*#__PURE__*/React.createElement("div", {
    className: "flex-1 flex flex-col min-w-0"
  }, /*#__PURE__*/React.createElement("header", {
    className: "no-print bg-white border-b border-slate-100 px-4 sm:px-8 py-3.5 flex items-center gap-3 sm:gap-4"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => setSidebarOpen(true),
    "aria-label": "Open menu",
    className: "md:hidden shrink-0 w-9 h-9 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center"
  }, /*#__PURE__*/React.createElement(IconMenu, {
    size: 18,
    className: "text-slate-600"
  })), SA.can(role, "search") ? /*#__PURE__*/React.createElement(GlobalSearch, {
    role: role,
    faculty: faculty,
    sections: sections,
    rooms: rooms,
    result: result,
    myFacultyId: myFaculty ? myFaculty.id : null,
    onOpenFaculty: f => setFacultyProfileModal(f),
    onOpenSection: s => setSectionModal(s),
    onOpenRoom: r => {
      goToPage("rooms");
      setRoomPopup(r.id);
    },
    onOpenAccount: id => {
      goToPage("accounts");
      setAccountPopup({
        id
      });
    },
    onOpenMySchedule: () => {
      setScheduleTab("faculty");
      setMyScheduleOpen(true);
    }
  }) : /*#__PURE__*/React.createElement("div", {
    className: "flex-1"
  }), /*#__PURE__*/React.createElement("div", {
    className: "relative shrink-0"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => setNotificationsOpen(o => !o),
    "aria-label": "Notifications",
    className: "relative w-9 h-9 rounded-full bg-slate-50 border border-slate-200 flex items-center justify-center"
  }, /*#__PURE__*/React.createElement(IconBell, {
    size: 16,
    className: "text-slate-500"
  }), unreadCount > 0 && /*#__PURE__*/React.createElement("span", {
    className: "absolute -top-1 -right-1 bg-rose-600 text-white text-[10px] font-semibold rounded-full min-w-[16px] h-4 px-1 flex items-center justify-center"
  }, unreadCount)), notificationsOpen && /*#__PURE__*/React.createElement(NotificationPanel, {
    notifications: myNotifications,
    onMarkRead: id => markRead([id]),
    onMarkAllRead: () => markRead(myNotifications.filter(n => n.unread).map(n => n.id)),
    onClear: () => clearNotices(myNotifications),
    onSeeAll: () => {
      setNotificationsOpen(false);
      setAllNoticesOpen(true);
    }
  })), /*#__PURE__*/React.createElement("div", {
    className: "text-right hidden lg:block shrink-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-slate-900 text-sm font-semibold leading-tight"
  }, "This is a prototype"), /*#__PURE__*/React.createElement("div", {
    className: "text-slate-500 text-xs leading-tight"
  }, HOSTED ? "Data is kept on the online server" : "Data is kept on this computer"))), /*#__PURE__*/React.createElement("main", {
    className: "flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6" + (myScheduleOpen ? " no-print" : "")
  }, onPage("dashboard") && /*#__PURE__*/React.createElement(DashboardPage, {
    role: role,
    userName: currentUserName,
    faculty: faculty,
    rooms: rooms,
    sections: sections,
    result: result,
    slotById: slotById,
    generating: generating,
    onGenerate: handleGenerate,
    canGenerate: canGenerate,
    lockedWhy: lockedWhy,
    department: chair ? chair.department : null,
    approvals: approvals,
    notifications: myNotifications,
    onSeeAllNotifications: () => setAllNoticesOpen(true),
    scheduleHistory: scheduleHistory,
    activityLog: activityLog,
    myFaculty: myFaculty,
    averageUnits: averageUnits,
    onNavigate: goToPage,
    datasetKind: datasetKind,
    onOpenSetup: openSchoolData,
    onUpdateSchedule: handleUpdateSchedule,
    onOpenMySchedule: () => {
      setScheduleTab("grid");
      setMyScheduleOpen(true);
    }
  }), onPage("faculty") && /*#__PURE__*/React.createElement(FacultyPage, {
    faculty: faculty,
    sections: sections,
    result: result,
    onImport: SA.can(role, "uploadData") ? () => setCsvImportKind("faculty") : null,
    onAdd: () => setFacultyModal("new"),
    onViewProfile: f => setFacultyProfileModal(f),
    department: chair ? chair.department : null
  }), onPage("subjects") && /*#__PURE__*/React.createElement(SubjectsPage, {
    sections: sections,
    onImport: SA.can(role, "uploadData") ? () => setCsvImportKind("subjects") : null,
    department: chair ? chair.department : null,
    onAdd: chair && !chair.department.programs.length ? null : () => setSectionModal("new"),
    onEdit: s => setSectionModal(s),
    onDelete: handleDeleteSection,
    onClassCodes: SA.can(role, "editSchedule") ? () => setCodesOpen(true) : null
  }), onPage("rooms") && /*#__PURE__*/React.createElement(RoomsPage, {
    rooms: rooms,
    sections: sections,
    result: result,
    canEdit: SA.can(role, "editRooms"),
    openId: roomPopup,
    onOpen: setRoomPopup,
    onImport: () => setCsvImportKind("rooms"),
    onAdd: () => setRoomModal("new"),
    onEdit: r => setRoomModal(r),
    onDelete: handleDeleteRoom
  }), onPage("departments") && /*#__PURE__*/React.createElement(DepartmentsPage, {
    faculty: faculty,
    sections: sections,
    result: result,
    department: chair ? chair.department : null
  }), onPage("schedules") && schedulesPage, onPage("conflicts") && /*#__PURE__*/React.createElement(ConflictsPage, {
    result: result,
    sections: sections,
    faculty: faculty,
    rooms: rooms,
    timeSlots: timeSlots,
    onGenerate: handleGenerate,
    generating: generating,
    canGenerate: mayGenerate,
    onOpenSetup: openSchoolData,
    department: chair ? chair.department : null,
    onShowConflict: c => {
      setConflictFocus(c);
      setScheduleTab("grid");
      goToPage("schedules");
    }
  }), onPage("reports") && /*#__PURE__*/React.createElement(ReportsPage, {
    faculty: faculty,
    rooms: rooms,
    sections: sections,
    result: result,
    department: chair ? chair.department : null
  }), onPage("accounts") && /*#__PURE__*/React.createElement(AccountsPage, {
    me: me,
    faculty: faculty,
    dataReady: canGenerate,
    openAccountId: accountPopup && accountPopup.id,
    openRequest: accountPopup,
    onSession: onSession,
    onSignedOut: onSignedOut,
    onNewAccounts: (list, renewed) => setNewAccounts({
      list,
      renewed
    }),
    onDataVersion: (from, to) => {
      if (versionRef.current === from) versionRef.current = to;
    }
  }), onPage("settings") && /*#__PURE__*/React.createElement(SettingsPage, {
    role: role,
    me: me,
    hasSchedule: !!result,
    datasetKind: datasetKind,
    lockedWhy: dataLockedWhy,
    onSession: onSession,
    onSignedOut: onSignedOut,
    violationsTotal: result ? result.violations.total : 0,
    onLoadDataset: resetDemoData,
    onCreateTestConflict: handleCreateTestConflict,
    onDownloadBackup: handleDownloadBackup,
    onRestoreBackup: handleRestoreBackup,
    privacy: privacy,
    onSavePrivacy: handleSavePrivacy,
    testLog: testLog,
    onGoTo: goToPage,
    onOpenSchoolData: openSchoolData
  })), myScheduleOpen && /*#__PURE__*/React.createElement("div", {
    className: "print-window"
  }, /*#__PURE__*/React.createElement(Modal, {
    title: "My Full Schedule",
    wide: "table",
    onClose: () => setMyScheduleOpen(false)
  }, schedulesPage))), /*#__PURE__*/React.createElement(Toast, {
    message: toast,
    onClose: () => setToast(null)
  }), allNoticesOpen && /*#__PURE__*/React.createElement(AllNotificationsModal, {
    notifications: myNotifications,
    onMarkRead: id => markRead([id]),
    onClose: () => setAllNoticesOpen(false)
  }), facultyModal && /*#__PURE__*/React.createElement(FacultyModal, {
    initial: facultyModal === "new" ? null : facultyModal,
    allFaculty: faculty,
    facultyRoster: facultyRoster,
    otherAreas: chair ? chair.sharedAreas : null,
    subjectAreas: chair ? subjectAreasOf(faculty.filter(f => !f.shared), sections).filter(a => !chair.sharedAreas.includes(a)) : subjectAreasOf(faculty, sections),
    canMakeAccount: facultyModal === "new" && SA.can(role, "manageAccounts"),
    timeSlots: timeSlots,
    sections: sections,
    result: result,
    onSave: handleSaveFaculty,
    onClose: () => setFacultyModal(null)
  }), sectionModal && /*#__PURE__*/React.createElement(SectionModal, {
    initial: sectionModal === "new" ? null : sectionModal,
    allSections: sections,
    subjectAreas: subjectAreasOf(faculty, sections),
    programs: chair ? chair.department.programs : choicesOf(sections.map(s => s.program).filter(Boolean), ["BSIT", "BSCS", "BSIS"]),
    onSave: s => handleSaveSection(s, sectionModal === "new"),
    onClose: () => setSectionModal(null)
  }), roomModal && /*#__PURE__*/React.createElement(RoomModal, {
    initial: roomModal === "new" ? null : roomModal,
    allRooms: rooms,
    onSave: r => setRooms(roomModal === "new" ? [...rooms, r] : rooms.map(x => x.id === r.id ? r : x)),
    onClose: () => setRoomModal(null)
  }), facultyProfileModal && /*#__PURE__*/React.createElement(FacultyProfileModal, {
    faculty: facultyProfileModal,
    sections: sections,
    result: result,
    slotById: slotById,
    actions: SA.canSeePage(role, "faculty") ? {
      onSchedule: f => {
        setSelectedFacultyId(f.id);
        setScheduleTab("faculty");
        setPage("schedules");
      },
      onGive: result && SA.can(role, "editSchedule") ? f => openGive(f.id) : null,
      onEdit: f => setFacultyModal(f),
      onDelete: f => handleDeleteFaculty(f.id)
    } : null,
    onClose: () => setFacultyProfileModal(null)
  }), assignmentModal && /*#__PURE__*/React.createElement(AssignmentModal, {
    assignment: assignmentModal,
    faculty: faculty,
    rooms: rooms,
    sections: sections,
    genes: result ? result.genes : [],
    busy: dataNow.busy,
    onSave: handleEditAssignment,
    onDelete: handleDeleteAssignment,
    onClose: () => setAssignmentModal(null)
  }), givePrompt !== null && result && facultyById[givePrompt] && /*#__PURE__*/React.createElement(Modal, {
    title: facultyById[givePrompt].name + " was added",
    onClose: () => setGivePrompt(null)
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-4"
  }, "Give them classes now? ", locked || anyApproved ? (locked ? "The schedule is approved" : "Some departments have approved") + ", so only classes without a teacher, or whose teacher has left the list, can be theirs. " : "", "You see the list first, and only the classes you leave ticked get a new teacher", locked ? "; the schedule stays approved" : "", ". You can also do it later: Faculty \u2192 Give classes."), /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 justify-end"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => setGivePrompt(null),
    className: "border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-4 py-2 rounded-lg"
  }, "Not now"), /*#__PURE__*/React.createElement("button", {
    onClick: () => openGive(givePrompt),
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-4 py-2 rounded-lg"
  }, "Give classes\u2026"))), change && change.kind === "update" && /*#__PURE__*/React.createElement(ChangePreviewModal, {
    changes: change.changes,
    unplaced: change.unplaced,
    reasons: change.reasons,
    sections: sections,
    tables: {
      facultyById,
      slotById,
      roomById
    },
    locked: locked,
    department: chair ? chair.department.name : null,
    statusChange: change.statusChange,
    onApply: applyUpdate,
    onClose: () => setChange(null)
  }), change && change.kind === "give" && facultyById[change.teacherId] && /*#__PURE__*/React.createElement(GiveClassesModal, {
    teacher: facultyById[change.teacherId],
    give: change.give,
    off: change.off,
    onToggle: toggleGive,
    sections: sections,
    result: result,
    locked: locked,
    held: anyApproved,
    tables: {
      facultyById,
      roomById
    },
    onApply: applyGive,
    onClose: () => setChange(null)
  }), codesOpen && /*#__PURE__*/React.createElement(ClassCodesModal, {
    sections: sections,
    onDownload: handleDownloadCodes,
    onApply: handleApplyCodes,
    onClose: () => setCodesOpen(false)
  }), newAccounts && /*#__PURE__*/React.createElement(NewAccountsModal, {
    list: newAccounts.list,
    renewed: newAccounts.renewed,
    onClose: () => setNewAccounts(null)
  }), csvImportKind && /*#__PURE__*/React.createElement(CSVImportModal, {
    kind: csvImportKind,
    faculty: faculty,
    onImportFaculty: recs => {
      setFaculty([...faculty, ...recs]);
      pushNotification("Imported " + recs.length + " faculty record(s).");
      logActivity("Import", recs.length + " faculty record(s)");
    },
    onImportSections: recs => {
      const next = [...sections, ...recs];
      setSections(next);
      pushNotification("Imported " + recs.length + " subject record(s).");
      logActivity("Import", recs.length + " subject record(s)");
      // Imported subjects aren't in the current schedule yet, so flag it for an update.
      if (result) flagForUpdate(faculty, next, {
        kind: "subject",
        reason: recs.length + " imported subject(s) need to be placed."
      });
    },
    onImportRooms: recs => {
      setRooms([...rooms, ...recs]);
      pushNotification("Imported " + recs.length + " room record(s).");
      logActivity("Import", recs.length + " room record(s)");
    },
    onClose: () => setCsvImportKind(null)
  }));
}

/* =====================================================================
   10. OVERVIEW (DASHBOARD) PAGE — ROLE-SPECIFIC
   ---------------------------------------------------------------------
   The Overview page is the first thing a user sees after signing in.
   Instead of one generic page, each role gets its own version that
   surfaces the information that role actually acts on:

     Admin   -> approvals, system-wide issues, load snapshot
     Chair   -> the schedule and its issues, department-level workload
                (filterable by subject area)
     Faculty -> my classes this week, my load, preference match

   DashboardPage below is only a "dispatcher": it looks at the current
   role and renders the matching overview component.
   ===================================================================== */

// Counts how many faculty fall into each workload status bucket.
// Re-uses loadStatusFor() so the labels match the Faculty/Workload pages exactly.
function computeLoadBuckets(faculty, sections, result) {
  const buckets = {
    "Overloaded": 0,
    "Near capacity": 0,
    "Balanced": 0,
    "Light load": 0,
    "Underloaded": 0,
    "No assignment yet": 0
  };
  faculty.forEach(f => {
    const label = loadStatusFor(f, sections, result, faculty).label;
    buckets[label] = (buckets[label] || 0) + 1;
  });
  return buckets;
}

// ---------- Small shared building blocks used by all three overviews ----------

// SampleDataBanner: on the Super Admin's Overview while sample data is loaded,
// a reminder that the real data can be set up; the link opens the card on Class Schedules
// (see SchoolDataCard).
function SampleDataBanner({
  onSetup,
  canGenerate
}) {
  return /*#__PURE__*/React.createElement("div", {
    role: "note",
    className: "no-print bg-[#EDF2FD] border border-[#CCD8F5] rounded-xl px-[18px] py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[15px] text-[#1B2A5C]"
  }, /*#__PURE__*/React.createElement("span", null, "You are looking at sample data.", canGenerate ? "" : " Upload your school's workbook to generate a schedule."), /*#__PURE__*/React.createElement("button", {
    onClick: onSetup,
    className: "font-semibold text-[#2448C6] hover:underline text-left"
  }, "Set up with your school's data \u2192"));
}

// The look of the Overviews' buttons and links: the yellow one is always the next step.
const OV_MAIN_BTN = "inline-flex items-center gap-2 h-[46px] px-5 rounded-[10px] bg-amber-400 hover:bg-amber-300 text-[#0B1D4A] text-[15px] font-semibold disabled:opacity-60";
const OV_BTN = "inline-flex items-center gap-2 h-[42px] px-[18px] rounded-[10px] border border-[#D5DCE7] bg-white hover:bg-slate-50 text-[#2F3A58] text-[15px] font-medium disabled:opacity-60";
const OV_SMALL_BTN = "inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[9px] border border-[#D5DCE7] bg-white hover:bg-slate-50 text-[#2F3A58] text-sm font-medium disabled:opacity-60";
const OV_LINK = "text-sm font-medium text-[#2448C6] hover:underline";

// The date under an Overview's greeting: "Thursday, December 3".
const todayText = () => new Date().toLocaleDateString("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric"
});

// OverviewHeading: the plain heading every Overview opens with: the greeting, a line under it (the date), and the
// person's own buttons on the right (under it, full width, on a phone).
function OverviewHeading({
  title,
  sub,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-end justify-between gap-x-5 gap-y-3.5"
  }, /*#__PURE__*/React.createElement("div", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "text-[25px] sm:text-[30px] leading-tight font-bold tracking-tight text-[#0B1D4A]"
  }, title), sub && /*#__PURE__*/React.createElement("p", {
    className: "text-base text-slate-500 mt-1"
  }, sub)), children && /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-3 w-full sm:w-auto [&>*]:w-full sm:[&>*]:w-auto [&>button]:justify-center"
  }, children));
}

// THE OVERVIEW'S LEVELS (Super Admin, Dean, Program Chair): 1 NextStepCard, the one thing to do next; 2 "At a glance"
// StatTiles; 3 one DetailCard, always open; 4 "Also here", quiet Accordions. SectionLabel names levels 2 and 4.
function SectionLabel({
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold uppercase tracking-[.06em] text-[#7A869E] mx-0.5 mb-2.5"
  }, children);
}
const OV_TONES = {
  info: "bg-[#EDF2FD] text-[#2448C6]",
  ok: "bg-[#E7F6EE] text-[#047857]",
  warn: "bg-[#FFF1E2] text-[#C2410C]",
  bad: "bg-[#FFF1F3] text-[#BE123C]",
  amber: "bg-[#FFF7DB] text-[#845400]"
};
const OV_TONE_TEXT = {
  info: "text-[#0B1D4A]",
  ok: "text-[#047857]",
  warn: "text-[#C2410C]",
  bad: "text-[#BE123C]"
};
function IconChip({
  icon: Ic,
  tone = "info",
  big
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "grid place-items-center shrink-0 " + (big ? "w-11 h-11 rounded-xl " : "w-[30px] h-[30px] rounded-[9px] ") + OV_TONES[tone]
  }, /*#__PURE__*/React.createElement(Ic, {
    size: big ? 21 : 16
  }));
}
// StatTile: one number "At a glance": its label with a small icon, the number (in the tone's colour, navy for info) and a line.
function StatTile({
  label,
  icon,
  tone = "info",
  value,
  sub
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-[14px] border border-[#E6EAF1] px-4 pt-3.5 pb-4 min-w-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center justify-between gap-2 text-[13px] font-medium text-slate-500"
  }, label, /*#__PURE__*/React.createElement(IconChip, {
    icon: icon,
    tone: tone
  })), /*#__PURE__*/React.createElement("div", {
    className: "text-[28px] leading-tight font-bold tabular-nums mt-1.5 " + OV_TONE_TEXT[tone]
  }, value), /*#__PURE__*/React.createElement("div", {
    className: "text-[13px] text-slate-500 mt-0.5 break-words"
  }, sub));
}
// DetailCard: an always-open box: a header (icon, title, a one-line summary, a link and anything else on the right),
// a thin line, then the content.
function DetailCard({
  icon,
  tone,
  title,
  summary,
  action,
  onAction,
  headerExtra,
  children
}) {
  return /*#__PURE__*/React.createElement("section", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 min-w-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 py-4 border-b border-[#EEF1F6]"
  }, /*#__PURE__*/React.createElement(IconChip, {
    icon: icon,
    tone: tone
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex-1 min-w-[12rem]"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "text-base font-semibold text-[#0B1D4A] leading-snug"
  }, title), summary && /*#__PURE__*/React.createElement("p", {
    className: "text-[13px] text-slate-500 mt-0.5 break-words"
  }, summary)), headerExtra, action && /*#__PURE__*/React.createElement("button", {
    onClick: onAction,
    className: OV_LINK + " shrink-0"
  }, action, " \u2192")), /*#__PURE__*/React.createElement("div", {
    className: "px-5 pt-4 pb-[18px]"
  }, children));
}
// NextStepCard: the top of the Overview, with an amber edge: a small label, the term's steps as bars (optional:
// [{ name, state: "done"|"now"|"later", when }]), then an icon, the title, its sentences and its buttons.
function NextStepCard({
  eyebrow,
  steps,
  icon,
  title,
  text,
  note,
  actions,
  aside
}) {
  return /*#__PURE__*/React.createElement("section", {
    "aria-label": eyebrow,
    className: "bg-white rounded-2xl border border-slate-100 border-l-4 border-l-amber-400 shadow-[0_4px_14px_rgba(11,29,74,.06)] px-5 sm:px-7 pt-5 sm:pt-6 pb-6"
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold uppercase tracking-[.06em] text-[#7A869E]"
  }, eyebrow), steps && /*#__PURE__*/React.createElement("ol", {
    className: "ov-path"
  }, steps.map(s => /*#__PURE__*/React.createElement("li", {
    key: s.name,
    className: s.state
  }, /*#__PURE__*/React.createElement("span", {
    className: "bar"
  }), /*#__PURE__*/React.createElement("span", {
    className: "name"
  }, s.name, s.state === "done" && " ✓"), s.when && /*#__PURE__*/React.createElement("span", {
    className: "when"
  }, s.when)))), /*#__PURE__*/React.createElement("div", {
    className: "flex items-start gap-4 " + (steps ? "" : "mt-3")
  }, /*#__PURE__*/React.createElement("span", {
    className: "hidden sm:grid"
  }, /*#__PURE__*/React.createElement(IconChip, {
    icon: icon,
    tone: "amber",
    big: true
  })), /*#__PURE__*/React.createElement("div", {
    className: "min-w-0 flex-1"
  }, /*#__PURE__*/React.createElement("h2", {
    className: "text-[22px] leading-tight font-bold text-[#0B1D4A]"
  }, title), text.map((p, i) => /*#__PURE__*/React.createElement("p", {
    key: i,
    className: "text-[15px] leading-relaxed text-[#1A2340] mt-1.5 max-w-[70ch] break-words"
  }, p)), note, (actions || aside) && /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-x-4 gap-y-3 mt-4"
  }, actions, aside && /*#__PURE__*/React.createElement("span", {
    className: "text-sm text-slate-500"
  }, aside)))));
}

// A white box on an Overview: its title (with the number of things waiting in it, when there are any) and an
// optional action, a link such as "See Faculty", which goes under the title when both do not fit.
function Panel({
  title,
  count,
  action,
  onAction,
  children
}) {
  return /*#__PURE__*/React.createElement("section", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 px-5 sm:px-[22px] pt-5 pb-[22px] min-w-0"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3.5"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "text-[17px] leading-snug font-semibold text-[#0B1D4A]"
  }, title, count > 0 && /*#__PURE__*/React.createElement(CountBadge, {
    n: count
  })), action && /*#__PURE__*/React.createElement("button", {
    onClick: onAction,
    className: OV_LINK + " shrink-0"
  }, action)), children);
}

// The orange number beside a box's title: how many things wait in it.
function CountBadge({
  n
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "inline-grid place-items-center min-w-[24px] h-6 px-[7px] ml-2 align-[2px] rounded-full bg-[#FDE7D3] text-[#9A3412] text-[13px] font-bold tabular-nums"
  }, n);
}

// Grey placeholder text for empty lists.
function EmptyNote({
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-400 py-4 text-center"
  }, children);
}

// Coloured pill showing a schedule's approval status (an approved one is locked).
function ApprovalBadge({
  status
}) {
  const s = status || "Pending Review";
  const cls = s === "Approved" ? "bg-emerald-50 text-emerald-700" : s === "Rejected" ? "bg-rose-50 text-rose-700" : "bg-orange-50 text-orange-700";
  return /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-semibold px-2.5 py-1 rounded-full " + cls
  }, s === "Approved" ? "Approved · locked" : s);
}

// Shown instead of "Generate Schedule" on Class Schedules and Conflict Detection while there is
// nothing to schedule yet but the sample a first visit starts with (see canGenerateFrom).
function NeedsWorkbookNote({
  onOpenSetup
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col items-center gap-3"
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600"
  }, "Upload your school's workbook first. The AI builds the schedule from your teachers, subjects and rooms."), /*#__PURE__*/React.createElement("button", {
    onClick: onOpenSetup,
    className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm px-5 py-2.5 rounded-lg flex items-center gap-2"
  }, /*#__PURE__*/React.createElement(IconUpload, {
    size: 15
  }), " Upload school data"), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Just trying it out? Load a sample in Settings \u2192 Testing tools."));
}

// LoadSnapshotBar: how the teachers are spread over the load statuses: one bar, and a key with the counts.
const LOAD_ORDER = [["Overloaded", "#E11D48"], ["Near capacity", "#F97316"], ["Balanced", "#10B981"], ["Light load", "#60A5FA"], ["Underloaded", "#94A3B8"], ["No assignment yet", "#CBD5E1"]];
function LoadSnapshotBar({
  buckets,
  total,
  wide
}) {
  return /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "flex h-3 w-full rounded-md overflow-hidden bg-[#EEF1F6]"
  }, LOAD_ORDER.map(([label, color]) => buckets[label] > 0 && /*#__PURE__*/React.createElement("div", {
    key: label,
    style: {
      width: buckets[label] / Math.max(1, total) * 100 + "%",
      background: color
    },
    title: label + ": " + buckets[label]
  }))), /*#__PURE__*/React.createElement("ul", {
    className: "grid grid-cols-2 gap-x-[18px] gap-y-2 mt-3.5 text-sm" + (wide ? " lg:grid-cols-3 lg:gap-x-8" : "")
  }, LOAD_ORDER.map(([label, color]) => {
    const n = buckets[label] || 0;
    return /*#__PURE__*/React.createElement("li", {
      key: label,
      className: "flex items-center gap-2 min-w-0 " + (n ? "text-[#1A2340]" : "text-slate-500")
    }, /*#__PURE__*/React.createElement("span", {
      className: "w-2.5 h-2.5 rounded-[3px] shrink-0",
      style: {
        background: color
      }
    }), /*#__PURE__*/React.createElement("span", {
      className: "min-w-0"
    }, label), /*#__PURE__*/React.createElement("b", {
      className: "ml-auto tabular-nums " + (n ? "font-semibold text-[#0B1D4A]" : "font-medium")
    }, n));
  })));
}

// ---------- SUPER ADMIN OVERVIEW ----------
// Focus: this term's schedule (where it stands, and the one next step), then what waits for the Super Admin.

// The four steps of a term's schedule. E.scheduleStage says which one is now; the yellow button is that step.
const TERM_STEPS = ["School data", "Generate", "Review and approve", "Keep it up to date"];

// ScheduleCard: "This term's schedule": the four steps (done, now or later, with when each was done), what the
// schedule's state means, in sentences, and the buttons for the next step. Until the data is the school's workbook
// or a sample loaded on purpose (canGenerateFrom), generating is "Upload school data" instead.
function ScheduleCard({
  result,
  canGenerate,
  generating,
  lockedWhy,
  datasetKind,
  counts,
  pendingVersions,
  onGenerate,
  onOpenSetup,
  onNavigate,
  onUpdateSchedule
}) {
  const now = new Date();
  const {
    stage,
    step
  } = E.scheduleStage({
    canGenerate,
    result
  });
  const lower = d => d === "Today" || d === "Yesterday" ? d.toLowerCase() : d;
  const caption = k => k === step ? "Now" : k > step ? "" : k === 1 ? datasetKind === "school" ? "Your workbook" : "Sample data" : k === 2 ? result && result.generatedAt ? E.shortWhen(result.generatedAt, now) : "" : k === 3 ? "Approved" + (result && result.approvedAt ? " " + lower(E.dayText(result.approvedAt, now)) : "") : "";
  const conflicts = result ? result.violations.total : 0;
  const upload = main => /*#__PURE__*/React.createElement("button", {
    onClick: onOpenSetup,
    className: main ? OV_MAIN_BTN : OV_BTN
  }, /*#__PURE__*/React.createElement(IconUpload, {
    size: 16
  }), "Upload school data");
  const generate = (label, main) => !canGenerate ? upload(main) : /*#__PURE__*/React.createElement("button", {
    onClick: onGenerate,
    disabled: generating || !!lockedWhy,
    className: main ? OV_MAIN_BTN : OV_BTN
  }, main ? /*#__PURE__*/React.createElement(IconZap, {
    size: 16
  }) : /*#__PURE__*/React.createElement(IconRefresh, {
    size: 16
  }), generating ? "Generating..." : label);
  const openSchedules = (label, main) => /*#__PURE__*/React.createElement("button", {
    onClick: () => onNavigate("schedules"),
    className: main ? OV_MAIN_BTN : OV_BTN
  }, /*#__PURE__*/React.createElement(IconCalendar, {
    size: 16
  }), label);
  let title,
    text,
    actions,
    aside = "";
  if (stage === "upload") {
    title = "Start with your school's data";
    text = ["Upload your school's workbook first. The AI builds the schedule from your teachers, subjects and rooms."];
    actions = upload(true);
    aside = "Just trying it out? Load a sample in Settings → Testing tools.";
  } else if (stage === "generate") {
    title = "Make the schedule";
    text = [countOf(counts.faculty, "teacher") + ", " + countOf(counts.sections, "class", "classes") + " and " + countOf(counts.rooms, "room") + " are ready. The AI gives every class a teacher, a time and a room, without clashes."];
    actions = generate("Generate Schedule", true);
  } else if (stage === "review") {
    title = "Ready for your review";
    text = [countOf(counts.sections, "class", "classes") + " for " + countOf(counts.faculty, "teacher") + " in " + countOf(counts.rooms, "room") + ", " + (conflicts ? "with " + countOf(conflicts, "conflict") + " left to fix." : "with no conflicts."), "Each department approves its own classes on Class Schedules. When every department has approved, the schedule is locked: after that, a change moves only the classes it affects."].concat(pendingVersions > 1 ? [pendingVersions + " saved versions are waiting for review. Schedule history on Class Schedules shows them all."] : []);
    actions = /*#__PURE__*/React.createElement(React.Fragment, null, openSchedules("Review the schedule", true), generate("Generate again", false));
  } else if (stage === "rejected") {
    title = "The schedule was rejected";
    text = ["Change what needs changing, then generate a new one. The rejected schedule stays in the schedule history on Class Schedules."];
    actions = /*#__PURE__*/React.createElement(React.Fragment, null, generate("Generate again", true), openSchedules("Open Class Schedules", false));
  } else if (stage === "approved") {
    title = "Approved and locked";
    text = ["Teachers see this schedule as final. When something changes, such as a teacher's new times or a new teacher, only the classes it affects move."].concat(conflicts ? ["It still has " + countOf(conflicts, "conflict") + "."] : []);
    actions = openSchedules("Open Class Schedules", false);
    aside = "To make a new schedule, unlock it on Class Schedules first.";
  } else {
    const nr = result.needsRegeneration;
    const reasons = (nr.triggers || []).map(t => t && t.reason).filter(Boolean);
    const list = reasons.length ? reasons : [nr.reason];
    title = "A change waits for an update";
    text = list.slice(0, 3).concat(list.length > 3 ? ["And " + countOf(list.length - 3, "other change") + "."] : []).concat(["Update affected classes moves only the classes involved; every other class stays where it is."]);
    actions = /*#__PURE__*/React.createElement("button", {
      onClick: onUpdateSchedule,
      disabled: generating,
      className: OV_MAIN_BTN
    }, /*#__PURE__*/React.createElement(IconRefresh, {
      size: 16
    }), generating ? "Updating..." : "Update affected classes");
  }
  const icon = {
    upload: IconUpload,
    generate: IconZap,
    review: IconCalendar,
    rejected: IconAlert,
    approved: IconCheckCircle
  }[stage] || IconRefresh;
  return /*#__PURE__*/React.createElement(NextStepCard, {
    eyebrow: "This term's schedule",
    icon: icon,
    title: title,
    text: text,
    actions: actions,
    aside: aside,
    steps: TERM_STEPS.map((name, i) => ({
      name,
      state: i + 1 < step ? "done" : i + 1 === step ? "now" : "later",
      when: caption(i + 1)
    })),
    note: result && result.approvalComment && /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500 mt-2 break-words"
    }, "Comment: \u201C", result.approvalComment, "\u201D")
  });
}
// The lines of "Waiting for you" (the Super Admin) and "Waiting for your decision" (a Dean or Program Chair): an icon,
// a sentence, and the line's buttons, which go under the sentence on a phone.
const TODO_LI = "flex flex-wrap sm:flex-nowrap items-start gap-x-3.5 gap-y-2.5 py-3.5 border-t border-[#E3E8F0] first:border-t-0 first:pt-0 last:pb-0";
const TODO_LINE = "block text-sm leading-normal text-slate-500 break-words";
function TodoIcon({
  ok,
  children
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "w-[38px] h-[38px] rounded-[10px] grid place-items-center shrink-0 " + (ok ? "bg-[#E7F6EE] text-[#047857]" : "bg-[#FFF1E2] text-[#C2410C]")
  }, children);
}
function TodoText({
  title,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "flex-1 min-w-0 basis-[calc(100%-52px)] sm:basis-0"
  }, /*#__PURE__*/React.createElement("b", {
    className: "block text-base font-semibold leading-snug text-[#0B1D4A] break-words"
  }, title), children);
}
function TodoButtons({
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2 shrink-0 ml-[52px] sm:ml-0 sm:self-center"
  }, children);
}

// IssueLines: the problems found, each with a dot (red: high, orange: medium), the first few, then how many more.
function IssueLines({
  issues,
  max = 3
}) {
  return /*#__PURE__*/React.createElement("ul", {
    className: "mt-1 space-y-1"
  }, issues.slice(0, max).map((iss, i) => /*#__PURE__*/React.createElement("li", {
    key: i,
    className: "flex items-start gap-2 text-sm leading-normal text-slate-600 break-words"
  }, /*#__PURE__*/React.createElement("span", {
    className: "mt-[7px] w-1.5 h-1.5 rounded-full shrink-0 " + (iss.severity === "high" ? "bg-rose-500" : "bg-orange-500")
  }), /*#__PURE__*/React.createElement("span", {
    className: "min-w-0"
  }, iss.text))), issues.length > max && /*#__PURE__*/React.createElement("li", {
    className: "text-sm text-slate-500"
  }, "And ", issues.length - max, " more."));
}

// WaitingForYou: the problems found across the school, or a sentence that says what was checked and found right.
function WaitingForYou({
  issues,
  answers,
  hasSchedule,
  onNavigate,
  bare
}) {
  const list = /*#__PURE__*/React.createElement("ul", null, answers.length > 0 && /*#__PURE__*/React.createElement("li", {
    className: TODO_LI
  }, /*#__PURE__*/React.createElement(TodoIcon, null, /*#__PURE__*/React.createElement(IconCalendar, {
    size: 19
  })), /*#__PURE__*/React.createElement(TodoText, {
    title: "Department approval"
  }, /*#__PURE__*/React.createElement(IssueLines, {
    issues: answers,
    max: 5
  })), /*#__PURE__*/React.createElement(TodoButtons, null, /*#__PURE__*/React.createElement("button", {
    onClick: () => onNavigate("schedules"),
    className: OV_LINK
  }, "See answers"))), /*#__PURE__*/React.createElement("li", {
    className: TODO_LI
  }, issues.length ? /*#__PURE__*/React.createElement(TodoIcon, null, /*#__PURE__*/React.createElement(IconAlert, {
    size: 19
  })) : /*#__PURE__*/React.createElement(TodoIcon, {
    ok: true
  }, /*#__PURE__*/React.createElement(IconCheckCircle, {
    size: 19
  })), /*#__PURE__*/React.createElement(TodoText, {
    title: issues.length ? countOf(issues.length, "problem") + " found" : "No problems found"
  }, issues.length ? /*#__PURE__*/React.createElement(IssueLines, {
    issues: issues
  }) : /*#__PURE__*/React.createElement("span", {
    className: TODO_LINE
  }, hasSchedule ? "No teacher is overloaded, no class has a conflict, every subject area has a qualified teacher, and prerequisites come in order." : "Every subject area has a qualified teacher, and prerequisites come in order.")), /*#__PURE__*/React.createElement(TodoButtons, null, /*#__PURE__*/React.createElement("button", {
    onClick: () => onNavigate("departments"),
    className: OV_LINK
  }, "Open departments"))));
  return bare ? list : /*#__PURE__*/React.createElement(Panel, {
    title: "Waiting for you",
    count: issues.length + answers.length
  }, list);
}

// TeachingLoadPanel: the teachers' load in one sentence (E.loadSentence), then the bar with its key.
function TeachingLoadPanel({
  buckets,
  total,
  hasSchedule,
  onNavigate
}) {
  return /*#__PURE__*/React.createElement(DetailCard, {
    icon: IconUsers,
    title: "Teaching load",
    action: "See Faculty",
    onAction: () => onNavigate("faculty"),
    summary: hasSchedule ? E.loadSentence(buckets, total) : "Generate a schedule to see each teacher's load."
  }, hasSchedule ? /*#__PURE__*/React.createElement(LoadSnapshotBar, {
    buckets: buckets,
    total: total,
    wide: true
  }) : /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500"
  }, "Each teacher's hours show here once the AI has made a schedule."));
}

// Paged: a list shown `per` at a time, so it never grows long (the Super Admin's notifications, the conflicts of a rule).
// children(shown) draws the items of the page shown. With more than `per`: "6–10 of 87" and Previous, the page numbers
// (E.pageNumbers) and Next below. When the list changes, the page stays (the last one when there are fewer).
function Paged({
  items,
  per,
  label,
  children
}) {
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(items.length / per));
  const at = Math.min(page, pageCount),
    first = (at - 1) * per;
  const shown = items.slice(first, first + per);
  const go = p => setPage(Math.min(Math.max(1, p), pageCount));
  const pageBtn = "min-w-[36px] h-9 px-2.5 rounded-lg text-sm font-medium tabular-nums";
  const stepBtn = pageBtn + " border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-default";
  return /*#__PURE__*/React.createElement(React.Fragment, null, children(shown), pageCount > 1 && /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mt-4 pt-3.5 border-t border-[#E3E8F0]"
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-[13px] text-slate-500 tabular-nums"
  }, shown.length > 1 ? first + 1 + "–" + (first + shown.length) : first + 1, " of ", items.length), /*#__PURE__*/React.createElement("nav", {
    "aria-label": label,
    className: "flex flex-wrap items-center gap-1"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => go(at - 1),
    disabled: at === 1,
    className: stepBtn
  }, "Previous"), E.pageNumbers(at, pageCount).map((p, k) => p === "…" ? /*#__PURE__*/React.createElement("span", {
    key: "gap-" + k,
    "aria-hidden": "true",
    className: "px-1 text-slate-500"
  }, "\u2026") : /*#__PURE__*/React.createElement("button", {
    key: p,
    type: "button",
    onClick: () => go(p),
    "aria-label": "Page " + p,
    "aria-current": p === at ? "page" : undefined,
    className: pageBtn + (p === at ? " bg-[#0B1D4A] text-white" : " text-slate-700 hover:bg-slate-100")
  }, p)), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => go(at + 1),
    disabled: at === pageCount,
    className: stepBtn
  }, "Next"))));
}

// NotificationsPanel (the Super Admin's Overview): the 3 newest notifications (unread ones in dark ink), each with when
// it came, so the box never grows long; "See more…" opens all of them (AllNotificationsModal).
function NotificationsPanel({
  notifications,
  onSeeAll,
  bare
}) {
  const now = new Date();
  const Box = bare ? React.Fragment : Panel;
  return /*#__PURE__*/React.createElement(Box, bare ? {} : {
    title: "Notifications"
  }, notifications.length === 0 ? /*#__PURE__*/React.createElement(EmptyNote, null, "No notifications.") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("ul", null, notifications.slice(0, NOTICES_SHOWN).map(n => /*#__PURE__*/React.createElement("li", {
    key: n.id,
    className: "flex justify-between items-baseline gap-4 py-[11px] border-t border-[#E3E8F0] first:border-t-0 first:pt-0 last:pb-0 text-[15px]"
  }, /*#__PURE__*/React.createElement("span", {
    className: "min-w-0 break-words " + (n.unread ? "text-[#0B1D4A] font-semibold" : "text-[#1A2340]")
  }, n.message), /*#__PURE__*/React.createElement("time", {
    dateTime: n.timestamp,
    className: "text-[13px] text-slate-500 whitespace-nowrap tabular-nums"
  }, E.shortWhen(n.timestamp, now))))), notifications.length > NOTICES_SHOWN && /*#__PURE__*/React.createElement("button", {
    onClick: onSeeAll,
    className: OV_LINK + " mt-4"
  }, "See more\u2026")));
}
function AdminOverview(props) {
  const {
    userName,
    faculty,
    rooms,
    sections,
    result,
    generating,
    onGenerate,
    canGenerate,
    notifications,
    scheduleHistory,
    onNavigate,
    datasetKind,
    onOpenSetup
  } = props;
  const {
    issues
  } = computeAllDepartments(faculty, sections, result);
  // Prerequisite problems are also institution-wide, so they are merged into the admin's issue list.
  const allIssues = issues.concat(validateCurriculumSequence(sections).map(i => ({
    severity: "medium",
    text: i.text
  })));
  const buckets = computeLoadBuckets(faculty, sections, result);
  // Every saved version still waiting for a decision (the current one included).
  const pendingVersions = scheduleHistory.filter(h => (h.approvalStatus || "Pending Review") === "Pending Review").length;
  // What the departments' answers ask of the Super Admin: every Not yet, and each part only they can answer.
  const answers = result && !E.isLocked(result) ? (props.approvals || []).flatMap(a => a.status === "notyet" ? [{
    severity: "medium",
    text: a.name + " says Not yet: “" + a.comment + "”"
  }] : !a.status && a.canAnswer ? [{
    severity: "medium",
    text: a.name + " waits for your answer."
  }] : []) : [];
  const conflicts = result ? result.violations.total : 0;
  const nearMax = (buckets["Overloaded"] || 0) + (buckets["Near capacity"] || 0);
  const waiting = allIssues.length + answers.length,
    unread = notifications.filter(n => n.unread).length;
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(OverviewHeading, {
    title: "Welcome back, " + firstName(userName),
    sub: todayText()
  }), datasetKind !== "school" && /*#__PURE__*/React.createElement(SampleDataBanner, {
    onSetup: onOpenSetup,
    canGenerate: canGenerate
  }), /*#__PURE__*/React.createElement(ScheduleCard, {
    result: result,
    canGenerate: canGenerate,
    generating: generating,
    lockedWhy: props.lockedWhy,
    datasetKind: datasetKind,
    counts: {
      faculty: faculty.length,
      sections: sections.length,
      rooms: rooms.length
    },
    pendingVersions: pendingVersions,
    onGenerate: onGenerate,
    onOpenSetup: onOpenSetup,
    onNavigate: onNavigate,
    onUpdateSchedule: props.onUpdateSchedule
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(SectionLabel, null, "At a glance"), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-3.5"
  }, /*#__PURE__*/React.createElement(StatTile, {
    label: "Classes",
    icon: IconBook,
    value: sections.length,
    sub: "for " + countOf(faculty.length, "teacher") + " in " + countOf(rooms.length, "room")
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Conflicts",
    icon: conflicts ? IconAlert : IconCheck,
    tone: !result ? "info" : conflicts ? "bad" : "ok",
    value: result ? conflicts : "—",
    sub: !result ? "no schedule yet" : conflicts ? "to fix on Conflict Detection" : "nothing clashes"
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Near or over their maximum",
    icon: IconGauge,
    tone: nearMax ? "warn" : "info",
    value: result ? nearMax : "—",
    sub: !result ? "no schedule yet" : nearMax ? "teachers to keep an eye on" : "everyone has room"
  }))), /*#__PURE__*/React.createElement(TeachingLoadPanel, {
    buckets: buckets,
    total: faculty.length,
    hasSchedule: !!result,
    onNavigate: onNavigate
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(SectionLabel, null, "Also here"), /*#__PURE__*/React.createElement("div", {
    className: "space-y-2.5"
  }, /*#__PURE__*/React.createElement(Accordion, {
    quiet: true,
    title: "Waiting for you",
    icon: waiting ? IconAlertCircle : IconCheckCircle,
    defaultOpen: waiting > 0,
    summary: waiting ? countOf(waiting, "thing", "things") + " to look at" : "nothing waiting"
  }, /*#__PURE__*/React.createElement(WaitingForYou, {
    bare: true,
    issues: allIssues,
    answers: answers,
    hasSchedule: !!result,
    onNavigate: onNavigate
  })), /*#__PURE__*/React.createElement(Accordion, {
    quiet: true,
    title: "Notifications",
    icon: IconBell,
    summary: unread ? unread + " new" : countOf(notifications.length, "notification")
  }, /*#__PURE__*/React.createElement(NotificationsPanel, {
    bare: true,
    notifications: notifications,
    onSeeAll: props.onSeeAllNotifications
  })))));
}

// OverviewNote: an Overview with nothing to show yet: the greeting, and a sentence that says why and who can change it.
function OverviewNote({
  userName,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(OverviewHeading, {
    title: "Welcome back, " + firstName(userName || ""),
    sub: todayText()
  }), /*#__PURE__*/React.createElement("div", {
    role: "note",
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 px-5 sm:px-[22px] py-5"
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-base text-[#1A2340] max-w-[70ch]"
  }, children)));
}

// ---------- DEAN AND PROGRAM CHAIR OVERVIEW ----------
// Focus: their own department (props.department): its problems, its schedule and its load by subject area. Everything here is counted from the copy of the data the
// server gives them, which holds nothing else. The Super Admin builds and approves the timetable.
// A filter narrows the workload and the problems to one subject area.
const someOf = (n, word, plural) => n ? countOf(n, word, plural) : "no " + (plural || word + "s");
function ChairOverview(props) {
  const {
    userName,
    faculty,
    sections,
    result,
    generating,
    department,
    onNavigate
  } = props;
  const [chairDept, setChairDept] = useState("All");
  const {
    allSpecs,
    deptStats,
    issues
  } = computeAllDepartments(faculty, sections, result);

  // Apply the subject area filter ("All" shows everything).
  const inDept = spec => chairDept === "All" || spec === chairDept;
  const visibleDepts = deptStats.filter(d => inDept(d.spec));
  const visibleIssues = issues.filter(i => inDept(i.spec));
  const own = faculty.filter(f => !f.shared).length,
    shared = faculty.length - own;
  const conflicts = result ? result.violations.total : 0;
  const where = chairDept === "All" ? "" : " in " + chairDept;
  // The department in two sentences: its classes (with its programs) and its teachers, then its schedule's conflicts.
  const deptSentence = department.name + " has " + someOf(sections.length, "class", "classes") + (department.programs.length ? " (" + E.andList(department.programs) + ")" : "") + " and " + someOf(own, "teacher") + (shared ? ", plus " + shared + " shared with other departments" : "") + ". " + (!result ? "There is no schedule yet." : "The schedule has " + someOf(conflicts, "conflict") + ".");
  // Their part of the department approval, while it still waits for them.
  const ownPart = result && !E.isLocked(result) ? (props.approvals || []).find(a => a.id === department.id && a.status !== "approved") : null;
  const step = chairNextStep({
    result,
    ownPart,
    department
  });
  const openSchedules = main => /*#__PURE__*/React.createElement("button", {
    onClick: () => onNavigate("schedules"),
    className: main ? OV_MAIN_BTN : OV_BTN
  }, /*#__PURE__*/React.createElement(IconCalendar, {
    size: 16
  }), step.open);
  const stepActions = step.kind === "update" ? /*#__PURE__*/React.createElement("button", {
    onClick: props.onUpdateSchedule,
    disabled: generating,
    className: OV_MAIN_BTN
  }, /*#__PURE__*/React.createElement(IconRefresh, {
    size: 16
  }), generating ? "Updating..." : "Update affected classes") : step.open ? openSchedules(step.kind === "approve") : null;
  const subjectFilter = /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-600"
  }, /*#__PURE__*/React.createElement("span", {
    className: "shrink-0"
  }, "Subject area"), /*#__PURE__*/React.createElement("select", {
    value: chairDept,
    onChange: e => setChairDept(e.target.value),
    className: "h-9 min-w-0 rounded-[9px] border border-[#D5DCE7] bg-white px-2.5 text-sm text-[#1A2340] focus:outline-none focus:ring-2 focus:ring-amber-400"
  }, /*#__PURE__*/React.createElement("option", {
    value: "All"
  }, "All subject areas"), allSpecs.map(sp => /*#__PURE__*/React.createElement("option", {
    key: sp,
    value: sp
  }, sp))));
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-6"
  }, /*#__PURE__*/React.createElement(OverviewHeading, {
    title: "Welcome back, " + firstName(userName),
    sub: /*#__PURE__*/React.createElement(React.Fragment, null, department.name, " \xB7 ", /*#__PURE__*/React.createElement("span", {
      className: "whitespace-nowrap"
    }, todayText()))
  }), /*#__PURE__*/React.createElement(NextStepCard, {
    eyebrow: "Your next step",
    icon: step.icon,
    title: step.title,
    text: step.text,
    actions: stepActions
  }), sections.length === 0 && /*#__PURE__*/React.createElement("div", {
    role: "note",
    className: "no-print bg-[#EDF2FD] border border-[#CCD8F5] rounded-xl px-[18px] py-3 text-[15px] text-[#1B2A5C]"
  }, department.programs.length ? "There are no classes of " + department.programs.join(", ") + " yet." : department.name + " has no program yet, so there is nothing to show. Ask a Super Admin to add its programs on the Accounts page."), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(SectionLabel, null, "At a glance"), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-3.5"
  }, /*#__PURE__*/React.createElement(StatTile, {
    label: "Classes",
    icon: IconBook,
    value: sections.length,
    sub: "in " + department.name + (result ? ", " + someOf(conflicts, "conflict") : "")
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Teachers",
    icon: IconUsers,
    value: own,
    sub: shared ? shared + " more shared with other departments" : "none shared with other departments"
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Problems" + where,
    icon: visibleIssues.length ? IconAlert : IconCheck,
    tone: visibleIssues.length ? "warn" : "ok",
    value: visibleIssues.length,
    sub: visibleIssues.length ? "listed under Problems to fix" : "nothing to fix"
  }))), /*#__PURE__*/React.createElement(DetailCard, {
    icon: IconChart,
    title: "Workload by subject area",
    summary: "How much of each area's teaching hours are used.",
    action: "See My Faculty",
    onAction: () => onNavigate("faculty"),
    headerExtra: allSpecs.length > 1 && subjectFilter
  }, visibleDepts.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-base text-[#1A2340]"
  }, "There are no subject areas yet.") : /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-[13px] text-slate-500 border-b border-[#D5DCE7]"
  }, /*#__PURE__*/React.createElement("th", {
    className: "py-2 pr-3 font-medium"
  }, "Subject area"), /*#__PURE__*/React.createElement("th", {
    className: "py-2 pr-3 font-medium"
  }, "Teachers"), /*#__PURE__*/React.createElement("th", {
    className: "py-2 pr-3 font-medium"
  }, "Hours used"), /*#__PURE__*/React.createElement("th", {
    className: "py-2 pr-3 font-medium"
  }, "Overloads"), /*#__PURE__*/React.createElement("th", {
    className: "py-2 font-medium"
  }, "Conflicts"))), /*#__PURE__*/React.createElement("tbody", null, visibleDepts.map(({
    spec,
    stats
  }) => /*#__PURE__*/React.createElement("tr", {
    key: spec,
    className: "border-b border-[#EFF2F7] last:border-b-0"
  }, /*#__PURE__*/React.createElement("td", {
    className: "py-2.5 pr-3 font-semibold text-[#0B1D4A]"
  }, spec), /*#__PURE__*/React.createElement("td", {
    className: "py-2.5 pr-3 text-[#1A2340] tabular-nums"
  }, stats.deptFaculty.length), /*#__PURE__*/React.createElement("td", {
    className: "py-2.5 pr-3 text-[#1A2340] tabular-nums min-w-[10rem]"
  }, !result ? "—" : /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-2.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex-1 h-2 rounded-full bg-[#EEF1F6] overflow-hidden"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block h-full rounded-full",
    style: {
      width: Math.min(100, stats.loadPct) + "%",
      background: stats.loadPct > 100 ? "#E11D48" : stats.loadPct >= 80 ? "#F97316" : stats.loadPct >= 50 ? "#10B981" : "#60A5FA"
    }
  })), stats.loadPct, "%")), /*#__PURE__*/React.createElement("td", {
    className: "py-2.5 pr-3 tabular-nums " + (stats.overloads ? "text-rose-700 font-semibold" : "text-slate-500")
  }, stats.overloads), /*#__PURE__*/React.createElement("td", {
    className: "py-2.5 tabular-nums " + (stats.conflicts ? "text-rose-700 font-semibold" : "text-slate-500")
  }, stats.conflicts))))))), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement(SectionLabel, null, "Also here"), /*#__PURE__*/React.createElement(Accordion, {
    quiet: true,
    title: "Problems to fix",
    icon: visibleIssues.length ? IconAlertCircle : IconCheckCircle,
    defaultOpen: visibleIssues.length > 0,
    summary: visibleIssues.length ? countOf(visibleIssues.length, "problem") + where : "none" + where
  }, visibleIssues.length ? /*#__PURE__*/React.createElement(IssueLines, {
    issues: visibleIssues,
    max: 5
  }) : /*#__PURE__*/React.createElement("p", {
    className: TODO_LINE
  }, result ? "No teacher is overloaded, no class has a conflict, and every subject area has a qualified teacher." : "Every subject area has a qualified teacher."), /*#__PURE__*/React.createElement("p", {
    className: "text-[13px] text-slate-500 mt-4 pt-3.5 border-t border-[#E3E8F0]"
  }, deptSentence))));
}
// chairNextStep: what a Dean or Program Chair's "Your next step" card says, in this order: no schedule yet; a change waits
// for an update; their part waits for their answer; they answered Not yet; their part is approved (or the whole schedule
// is locked). -> { kind, icon, title, text: [sentences], open: the Class Schedules button's label or "" }
function chairNextStep({
  result,
  ownPart,
  department
}) {
  if (!result) return {
    kind: "none",
    icon: IconCalendar,
    title: "No schedule yet",
    open: "",
    text: ["A Super Admin generates the schedule for the whole school. You will see " + department.name + "'s classes here once it is made."]
  };
  if (result.needsRegeneration) return {
    kind: "update",
    icon: IconRefresh,
    title: "A change waits for an update",
    open: "",
    text: [result.needsRegeneration.reason, "Update affected classes moves only the classes involved; every other class stays where it is."]
  };
  if (ownPart && ownPart.status === "notyet") return {
    kind: "notyet",
    icon: IconAlert,
    title: "You answered Not yet",
    open: "Open Class Schedules",
    text: ["“" + ownPart.comment + "”", "Approve " + department.name + "'s classes on Class Schedules once it is fixed."]
  };
  if (ownPart) return {
    kind: "approve",
    icon: IconCheck,
    title: "Approve " + department.name + "'s classes",
    open: "Look over my classes",
    text: ["Look over your classes on Class Schedules, then approve them, or answer Not yet with a reason."]
  };
  return {
    kind: "done",
    icon: IconCheckCircle,
    title: E.isLocked(result) ? "The schedule is approved and locked" : "Your classes are approved",
    open: "Open Class Schedules",
    text: [E.isLocked(result) ? "Teachers see it as final. When something changes, only the classes it affects move." : "The schedule is locked once every department has approved."]
  };
}

// ---------- FACULTY OVERVIEW ----------
// Focus: "what is my next class, and what does my week look like?"
// Faculty never generate schedules, so there is no Generate button here.
// todayAndNext(classes, now): a teacher's classes today and their next class, read from the
// weekly timetable (classes = [{ g, sec, slot }]). The week repeats, so after Saturday the
// next class is the first one of the week (Sunday has no classes).
//   -> { day: "Tue" (null on Sunday),
//        today: the day's classes in time order, each with state "done", "now" or "later",
//        next:  the class going on now or the next one, with daysAhead (0 = today, 1 = tomorrow...)
//               or null when the teacher has no classes }
function todayAndNext(classes, now) {
  const jsDay = now.getDay(); // 0 = Sunday, 1 = Monday ... 6 = Saturday
  const day = jsDay === 0 ? null : E.DAYS[jsDay - 1];
  const minutes = now.getHours() * 60 + now.getMinutes();
  const inOrder = list => list.slice().sort((a, b) => a.slot.start - b.slot.start);
  const today = day ? inOrder(classes.filter(c => c.slot.day === day)).map(c => ({
    ...c,
    state: minutes >= c.slot.end ? "done" : minutes >= c.slot.start ? "now" : "later"
  })) : [];
  const left = today.find(c => c.state !== "done");
  if (left) return {
    day,
    today,
    next: {
      ...left,
      daysAhead: 0
    }
  };
  for (let ahead = 1; ahead <= 7; ahead++) {
    // up to the same weekday next week
    const d = (jsDay + ahead) % 7;
    if (d === 0) continue; // Sunday
    const first = inOrder(classes.filter(c => c.slot.day === E.DAYS[d - 1]))[0];
    if (first) return {
      day,
      today,
      next: {
        ...first,
        state: "later",
        daysAhead: ahead
      }
    };
  }
  return {
    day,
    today,
    next: null
  };
}

// The colours of the notice under a teacher's greeting (orange: the schedule may still change, green: final, red:
// rejected).
const NOTICE_CLS = {
  wait: "bg-[#FFF4E8] border-[#FCDDBA] text-[#9A3412]",
  final: "bg-[#E9F7EF] border-[#BFE6CF] text-[#065F46]",
  rejected: "bg-[#FFF1F2] border-[#FECDD3] text-[#9F1239]"
};

// What a teacher reads while the schedule waits for "Update affected classes": a general line that names nobody,
// whatever the cause (a test conflict, a removed teacher or room, a new subject, a teacher's new times).
const UPDATE_NOTICE = "The schedule is being updated after recent changes. Only the affected classes will be moved.";

// ScheduleNotice: under a teacher's greeting, whether their schedule is final or may still change.
function ScheduleNotice({
  result
}) {
  const approval = result.approvalStatus || "Pending Review";
  const kind = result.needsRegeneration ? "wait" : approval === "Approved" ? "final" : approval === "Rejected" ? "rejected" : "wait";
  const text = result.needsRegeneration ? UPDATE_NOTICE : approval === "Approved" ? "Your schedule has been approved and is final." : approval === "Rejected" ? "The current schedule was rejected and is being revised." : "The current schedule is still pending review and may change.";
  return /*#__PURE__*/React.createElement("div", {
    role: "note",
    className: "flex items-start gap-2.5 px-4 py-3 rounded-xl border text-[15px] " + NOTICE_CLS[kind]
  }, /*#__PURE__*/React.createElement(IconInfo, {
    size: 18,
    className: "shrink-0 mt-0.5"
  }), /*#__PURE__*/React.createElement("span", {
    className: "min-w-0"
  }, text));
}

// NextClassCard: the class going on now, or the next one, as the Weekly Timetable's card made larger: when (now, today,
// tomorrow or the weekday), the class, its subject, its room, and its codes on OrangeApps and ClassIn with Copy buttons.
function NextClassCard({
  next,
  roomById
}) {
  const when = next.state === "now" ? "Now, until " + E.clockLabel(next.slot.end) : (next.daysAhead === 0 ? "Today" : next.daysAhead === 1 ? "Tomorrow" : E.DAY_NAMES[next.slot.day]) + ", " + String(next.slot.time).replace("-", "–");
  const codes = E.codesOf(next.sec);
  return /*#__PURE__*/React.createElement("div", {
    className: "next-class " + (next.roomId === E.ONLINE_ROOM_ID ? "online" : "lab")
  }, /*#__PURE__*/React.createElement("div", {
    className: "nc-when"
  }, when), /*#__PURE__*/React.createElement("div", {
    className: "nc-code"
  }, /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, next.sec.subjectCode), " \xB7 ", /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, next.sec.sectionName)), /*#__PURE__*/React.createElement("div", {
    className: "nc-subject"
  }, next.sec.subjectName), /*#__PURE__*/React.createElement("div", {
    className: "nc-room"
  }, /*#__PURE__*/React.createElement(IconDoor, {
    size: 18
  }), next.label && next.label + " · ", roomLabel(next.roomId, roomById)), codes.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "nc-codes"
  }, codes.map(c => /*#__PURE__*/React.createElement("span", {
    key: c.key,
    "data-code": c.label
  }, c.label, /*#__PURE__*/React.createElement("b", {
    "data-value": ""
  }, c.code), /*#__PURE__*/React.createElement(CopyButton, {
    text: c.code,
    label: "the " + c.label + " code of " + nameOfClass(next.sec),
    className: "no-print nc-copy"
  })))));
}

// WeekSummary: "This week" in words: the classes, the hours of the maximum, the load, and how many of the class meetings
// fall on the teacher's preferred days. (The full schedule opens from My week.)
function WeekSummary({
  classes,
  meetings,
  prefHits,
  status,
  maxUnits
}) {
  const item = (label, value) => /*#__PURE__*/React.createElement("div", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("dt", {
    className: "text-sm text-slate-500"
  }, label), /*#__PURE__*/React.createElement("dd", {
    className: "mt-0.5 text-lg font-semibold text-[#0B1D4A] tabular-nums"
  }, value));
  return /*#__PURE__*/React.createElement(Panel, {
    title: "This week"
  }, /*#__PURE__*/React.createElement("dl", {
    className: "grid grid-cols-2 gap-x-4 gap-y-3.5"
  }, item("Classes", classes), item("Hours", status.assigned + " of " + maxUnits), item("Load", /*#__PURE__*/React.createElement("span", {
    title: status.reason,
    className: "inline-block px-2.5 py-px rounded-full text-[15px] font-semibold " + status.color
  }, status.label)), item("On your preferred days", meetings ? prefHits + " of " + meetings + (meetings > classes ? " meetings" : "") : "No classes")));
}

// MyWeek: the teacher's week, Monday to Saturday, in the Weekly Timetable's cards. Today is marked, and today's classes are
// tagged Done (greyed, still readable), Now and Next. On a phone the other days without classes fold into one sentence.
// "View My Full Schedule" opens the whole timetable (Weekly Timetable, My Schedule, print) in a window: onOpenMySchedule.
const WEEK_TAGS = {
  done: "Done",
  now: "Now",
  next: "Next"
};
function MyWeek({
  myClasses,
  roomById,
  now,
  hasSchedule,
  onOpenMySchedule
}) {
  const {
    day: today,
    next
  } = todayAndNext(myClasses, now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const dayClasses = d => myClasses.filter(c => c.slot.day === d).sort((a, b) => a.slot.start - b.slot.start);
  const folded = E.DAYS.filter(d => d !== today && dayClasses(d).length === 0);
  const tagOf = c => c.slot.day !== today ? "" : minutes >= c.slot.end ? "done" : minutes >= c.slot.start ? "now" : next && next.daysAhead === 0 && next.g === c.g && next.slot.id === c.slot.id ? "next" : "";
  const NOTE = "text-[13px] text-slate-500 mt-3 mx-0.5";
  return /*#__PURE__*/React.createElement(Panel, {
    title: "My week",
    action: hasSchedule ? "View My Full Schedule" : null,
    onAction: onOpenMySchedule
  }, !hasSchedule ? /*#__PURE__*/React.createElement("p", {
    className: "text-base text-[#1A2340]"
  }, "No schedule has been generated yet.") : myClasses.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-base text-[#1A2340]"
  }, "You have no classes in the current schedule.") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "my-week grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-6 gap-2 sm:gap-2.5"
  }, E.DAYS.map(d => {
    const list = dayClasses(d),
      isToday = d === today;
    return /*#__PURE__*/React.createElement("div", {
      key: d,
      className: "min-w-0 rounded-xl p-2.5 sm:min-h-[132px] " + (isToday ? "bg-[#FFFBEB] ring-1 ring-inset ring-[#F7E3A3]" : "bg-[#F6F8FB]") + (list.length || isToday ? "" : " hidden sm:block")
    }, /*#__PURE__*/React.createElement("div", {
      className: "flex items-center justify-between gap-1.5 mx-0.5 mb-2.5 text-[15px] font-semibold text-[#0B1D4A]"
    }, d, isToday && /*#__PURE__*/React.createElement("span", {
      className: "text-xs font-semibold text-[#845400] bg-[#FDECB5] px-2 py-px rounded-full"
    }, "Today")), list.length === 0 ? /*#__PURE__*/React.createElement("div", {
      className: "text-[13px] text-slate-400 mx-0.5"
    }, "No classes") : /*#__PURE__*/React.createElement("div", {
      className: "space-y-2"
    }, list.map((c, i) => {
      const tag = tagOf(c);
      return /*#__PURE__*/React.createElement("div", {
        key: i,
        className: classCardCls(c.sec, false, c.roomId === E.ONLINE_ROOM_ID) + (tag === "done" ? " done" : "")
      }, /*#__PURE__*/React.createElement("div", {
        className: "cc-time"
      }, /*#__PURE__*/React.createElement(ClassTime, {
        time: c.slot.time
      }), tag && /*#__PURE__*/React.createElement("span", {
        className: "wk-tag " + tag
      }, WEEK_TAGS[tag])), /*#__PURE__*/React.createElement("div", {
        className: "cc-code"
      }, /*#__PURE__*/React.createElement("span", {
        className: "whitespace-nowrap"
      }, c.sec.subjectCode), " \xB7 ", /*#__PURE__*/React.createElement("span", {
        className: "whitespace-nowrap"
      }, c.sec.sectionName)), /*#__PURE__*/React.createElement("div", {
        className: "cc-room"
      }, c.label && c.label + " · ", roomLabel(c.roomId, roomById)));
    })));
  })), folded.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: NOTE + " sm:hidden"
  }, "No classes on ", E.andList(folded.map(d => E.DAY_NAMES[d])), "."), !today && /*#__PURE__*/React.createElement("p", {
    className: NOTE
  }, "Today is Sunday, so there are no classes today."), /*#__PURE__*/React.createElement("p", {
    className: NOTE
  }, "From the weekly timetable, which repeats every week.")));
}

// MyDetailsPanel: what the school has on record for the signed-in teacher (read-only). A Dean, a Program Chair or a
// Super Admin changes it.
function MyDetailsPanel({
  myFaculty,
  slotById
}) {
  const allDays = E.DAYS.every(d => (myFaculty.preferredDays || []).includes(d));
  const rows = [["ID number", myFaculty.idNumber || "—"], ["Employment", myFaculty.employmentStatus || "—"], ["Subject areas", (myFaculty.specializations || []).join(", ") || "—"], ["Maximum hours", myFaculty.maxUnits], ["Preferred days", allDays || !(myFaculty.preferredDays || []).length ? "No preference" : myFaculty.preferredDays.join(", ")], ["Preferred time slots", (myFaculty.preferredTimeSlotIds || []).length ? describeSlots(myFaculty.preferredTimeSlotIds, slotById) : "None"], ["Teaching time", describeTeachingTime(myFaculty.teachingTimes)], ["Unavailable times", (myFaculty.unavailableSlotIds || []).length ? describeSlots(myFaculty.unavailableSlotIds, slotById) : "None", true]];
  return /*#__PURE__*/React.createElement(Panel, {
    title: "My details"
  }, /*#__PURE__*/React.createElement("dl", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3"
  }, rows.map(([label, value, wide]) => /*#__PURE__*/React.createElement("div", {
    key: label,
    className: "min-w-0" + (wide ? " sm:col-span-2" : "")
  }, /*#__PURE__*/React.createElement("dt", {
    className: "text-[13px] text-slate-500"
  }, label), /*#__PURE__*/React.createElement("dd", {
    className: "mt-px text-[15px] text-[#1A2340] break-words"
  }, value)))), /*#__PURE__*/React.createElement("p", {
    className: "text-[13px] text-slate-500 mt-3.5"
  }, "To change your subject areas, maximum hours, teaching time or unavailable times, ask your Dean or Program Chair, or a Super Admin."));
}
function FacultyOverview(props) {
  const {
    myFaculty,
    sections,
    result,
    slotById,
    onOpenMySchedule
  } = props;
  // The Overview keeps its own clock and refreshes every minute, so the next class, Now and Done stay right while the
  // page is open.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60 * 1000);
    return () => clearInterval(t);
  }, []);
  if (!myFaculty) return /*#__PURE__*/React.createElement(OverviewNote, {
    userName: props.userName
  }, "Your account is not linked to a teacher in the Faculty list, so there is no schedule to show yet. Ask a Super Admin to check your account on the Accounts page.");
  const status = loadStatusFor(myFaculty, sections, result, props.faculty, props.averageUnits);
  const roomById = Object.fromEntries((props.rooms || []).map(r => [r.id, r]));
  // This teacher's scheduled meetings (a lecture and a lab each), skipping manually removed classes.
  const myClasses = result ? result.genes.flatMap((g, i) => g.facultyId === myFaculty.id && sections[i] ? shownMeetings(sections[i], g).map(m => ({
    g,
    sec: sections[i],
    slot: m.at,
    roomId: m.roomId,
    label: m.label
  })) : []) : [];
  const {
    next
  } = todayAndNext(myClasses, now);
  // How many of the meetings fall on one of the teacher's preferred days.
  const prefHits = myClasses.filter(c => myFaculty.preferredDays.includes(c.slot.day)).length;
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(OverviewHeading, {
    title: "Welcome back, " + firstName(myFaculty.name),
    sub: todayText()
  }), result && /*#__PURE__*/React.createElement(ScheduleNotice, {
    result: result
  }), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 lg:grid-cols-[1fr_1.55fr] gap-5 items-start"
  }, /*#__PURE__*/React.createElement(WeekSummary, {
    classes: new Set(myClasses.map(c => c.g)).size,
    meetings: myClasses.length,
    prefHits: prefHits,
    status: status,
    maxUnits: myFaculty.maxUnits
  }), /*#__PURE__*/React.createElement("section", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("h2", {
    className: "text-[17px] leading-snug font-semibold text-[#0B1D4A] mb-2.5"
  }, next && next.state === "now" ? "Class in progress" : "Next class"), next ? /*#__PURE__*/React.createElement(NextClassCard, {
    next: next,
    roomById: roomById
  }) : /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 px-5 sm:px-[22px] py-5 text-base text-[#1A2340]"
  }, !result ? "No schedule has been generated yet. Your classes appear here once a Super Admin generates it." : "You have no classes in the current schedule."))), /*#__PURE__*/React.createElement(MyDetailsPanel, {
    myFaculty: myFaculty,
    slotById: slotById
  }), /*#__PURE__*/React.createElement(MyWeek, {
    myClasses: myClasses,
    roomById: roomById,
    now: now,
    hasSchedule: !!result,
    onOpenMySchedule: onOpenMySchedule
  }));
}

// Dispatcher: picks the overview that matches the signed-in role. A Dean and a Program Chair (SA.isScoped) get the same one.
function DashboardPage(props) {
  if (props.role === "admin") return /*#__PURE__*/React.createElement(AdminOverview, props);
  if (SA.isScoped(props.role)) return props.department ? /*#__PURE__*/React.createElement(ChairOverview, props) : /*#__PURE__*/React.createElement(OverviewNote, {
    userName: props.userName
  }, DEP.NO_DEPARTMENT);
  if (props.role === "faculty") return /*#__PURE__*/React.createElement(FacultyOverview, props);
  return null; // no other role signs in
}

/* =====================================================================
   11. OTHER PAGES
   ===================================================================== */

// TableShell: the shared white card around every data table, with optional
// Export CSV / Import CSV / Add buttons in its header (and `extra`, another one,
// before them). `no-print` hides the buttons when printing.
function TableShell({
  title,
  onAdd,
  addLabel,
  onImport,
  onExport,
  extra,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center justify-between flex-wrap gap-2 px-6 py-4 border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("h2", {
    className: "font-semibold text-slate-900"
  }, title), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center flex-wrap gap-2 no-print"
  }, extra, onExport && /*#__PURE__*/React.createElement("button", {
    onClick: onExport,
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconDownload, {
    size: 15
  }), " Export CSV"), onImport && /*#__PURE__*/React.createElement("button", {
    onClick: onImport,
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconUpload, {
    size: 15
  }), " Import CSV"), onAdd && /*#__PURE__*/React.createElement("button", {
    onClick: onAdd,
    className: "flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-medium px-3.5 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconPlus, {
    size: 15
  }), " ", addLabel))), children);
}

// ---------------------------------------------------------------------
// LOAD STATUS — the ONE place that decides a teacher's workload label.
// Every page (Faculty, Workload Management, Departments, the Overviews and
// Reports) calls loadStatusFor(), so they always show the same status, and
// the "How is load status calculated?" panel reads LOAD_RULES, so its text
// always matches the rule actually used.
//
//   Load %  = assigned hours ÷ the teacher's own maximum hours × 100,
//             rounded to the nearest whole number.
//   Assigned hours = the hours of the classes the teacher has in the
//             CURRENT schedule (manually removed classes don't count).
//   Average hours  = all assigned hours ÷ number of teachers (the same
//             quantity the AI tries to make even when it generates).
//
// Rules, checked in this order:
//   1. Overloaded     more hours than the teacher's maximum
//   2. Near capacity  load % is LOAD_RULES.nearCapacityPct (80) or more
//   3. Underloaded    0 hours assigned
//   4. Light load     fewer than LOAD_RULES.lightLoadShare (half) of the
//                     average hours per teacher — compared with COLLEAGUES
//   5. Balanced       everything else
// Before any schedule exists, everyone is "No assignment yet".
// ---------------------------------------------------------------------
const LOAD_RULES = {
  nearCapacityPct: 80,
  // a prototype setting, not a CHED or school rule
  lightLoadShare: 0.5 // "Light load" = below half of the average hours per teacher
};

// assignedUnits(f, sections, result): total hours (E.hoursOf) of the classes teacher f has in the schedule. A Dean or Program Chair has only
// their own classes: for a shared teacher the hours in other departments (unitsElsewhere) are added.
function assignedUnits(facultyMember, sections, result) {
  if (!result) return 0;
  return result.genes.reduce((sum, g, i) => g.facultyId === facultyMember.id && sections[i] ? sum + E.hoursOf(sections[i]) : sum, facultyMember.unitsElsewhere || 0);
}
// averageUnits(faculty, sections, result): all assigned hours ÷ number of teachers (E.averageUnits).
// loadStatusFor asks for it once per teacher, so it is worked out once per schedule and
// list (one pass over the classes) and remembered: recomputing it for each of 153 teachers
// took about 0.4 s every time the Faculty page opened. The app replaces these lists with
// new ones when anything changes, so a remembered value is never out of date.
// A Dean or Program Chair does not have the whole school's classes: their schedule carries the school's average (SchoolApp).
const averageCache = new WeakMap(); // result -> { faculty, sections, avg }
function averageUnits(faculty, sections, result) {
  if (!result || !faculty || faculty.length === 0) return 0;
  if (typeof result.averageUnits === "number") return result.averageUnits;
  const hit = averageCache.get(result);
  if (hit && hit.faculty === faculty && hit.sections === sections) return hit.avg;
  const avg = E.averageUnits(faculty, sections, result.genes);
  averageCache.set(result, {
    faculty,
    sections,
    avg
  });
  return avg;
}

// `faculty` (the whole list) is needed for the Light load comparison. Every
// page passes it; if it is ever left out, Light load is simply not checked.
// `average` is the school's average load when the whole list is not here: a Faculty
// Member's Overview has only their own record, and the server sends the average.
function loadStatusFor(facultyMember, sections, result, faculty, average) {
  const max = facultyMember.maxUnits;
  if (!result) {
    return {
      label: "No assignment yet",
      assigned: 0,
      pct: 0,
      color: "text-slate-400 bg-slate-50",
      reason: "No schedule has been generated yet."
    };
  }
  const assigned = assignedUnits(facultyMember, sections, result);
  // Guard: a maximum of 0 (or less) would divide by zero. Treat it as 0% with
  // nothing assigned, and as over the limit (999) with anything assigned.
  const pct = max > 0 ? Math.round(assigned / max * 100) : assigned > 0 ? 999 : 0;
  const ofText = assigned + " of " + max + " hours" + (max > 0 ? " = " + pct + "%" : "");
  const cut = LOAD_RULES.nearCapacityPct;
  if (assigned > max) return {
    label: "Overloaded",
    assigned,
    pct,
    color: "text-rose-700 bg-rose-50",
    reason: ofText + ". More than the maximum of " + max + " hours."
  };
  if (pct >= cut) return {
    label: "Near capacity",
    assigned,
    pct,
    color: "text-orange-700 bg-orange-50",
    reason: ofText + ". At or above the " + cut + "% cutoff, but not over the maximum."
  };
  if (assigned === 0) return {
    label: "Underloaded",
    assigned,
    pct,
    color: "text-slate-600 bg-slate-100",
    reason: "0 hours. This teacher has no classes in the current schedule."
  };
  if (typeof average === "number" || faculty && faculty.length > 1) {
    const avg = typeof average === "number" ? average : averageUnits(faculty, sections, result);
    const lightBelow = avg * LOAD_RULES.lightLoadShare;
    if (assigned < lightBelow) return {
      label: "Light load",
      assigned,
      pct,
      color: "text-blue-800 bg-blue-50",
      reason: ofText + ". Fewer than half the average load in this schedule (" + avg.toFixed(1) + " hours per teacher, so below " + lightBelow.toFixed(1) + ")."
    };
  }
  return {
    label: "Balanced",
    assigned,
    pct,
    color: "text-emerald-700 bg-emerald-50",
    reason: ofText + ". Below the " + cut + "% cutoff and at least half the average load per teacher."
  };
}

// FacultyPage: the faculty list — a table with the load (hours and a bar in the colour of the load status), the Status
// (Full-time or Part-time), and View Profile / View Schedule / Edit / Delete actions per row.
// ---------------------------------------------------------------------
// Faculty List: search, filters and sorting, and the summary cards above it.
//   filterFaculty(faculty, statusById, filter) -> the matching teachers, sorted.
//   filter = { text, area, time, employment, status, sort }   ("" = any)
//     text  matches a name or a subject area (any capitals)
//     time  "Morning" / "Afternoon" / "Evening" (listed in their teaching time)
//           or "Any time" (no teaching time set)
//     status  a load status from loadStatusFor ("Overloaded", "Underloaded"...)
//     sort  "name", "loadHigh" (largest share of their maximum first) or "loadLow"
// Clicking a number or chip on a summary card sets that one filter (again: clears it).
// ---------------------------------------------------------------------
const NO_FACULTY_FILTER = {
  text: "",
  area: "",
  time: "",
  employment: "",
  status: "",
  sort: "name"
};
const FACULTY_SORTS = [["name", "Name (A–Z)"], ["loadHigh", "Most loaded first"], ["loadLow", "Least loaded first"]];
const LOAD_STATUS_FILTERS = [["Overloaded", "Overloaded"], ["Near capacity", "Near capacity"], ["Balanced", "Balanced"], ["Light load", "Light load"], ["Underloaded", "Underloaded (no classes)"]];
// listName(teacher) -> "Dela Cruz, Juan Santos": how the Faculty list shows and sorts a name (Last, First Middle). A teacher
// named before names had parts (2026-12-12) keeps the whole name.
const listName = f => f.lastName ? f.lastName + ", " + [f.firstName, f.middleName].filter(Boolean).join(" ") : f.name;
function filterFaculty(faculty, statusById, f) {
  const text = (f.text || "").trim().toLowerCase();
  const shown = faculty.filter(x => {
    if (text && !x.name.toLowerCase().includes(text) && !listName(x).toLowerCase().includes(text) && !(x.idNumber || "").toLowerCase().includes(text) && !x.specializations.some(s => s.toLowerCase().includes(text))) return false;
    if (f.area && !x.specializations.includes(f.area)) return false;
    const times = teachingTimesOrAny(x.teachingTimes);
    if (f.time === "Any time" ? times.length > 0 : f.time && !times.includes(f.time)) return false;
    if (f.employment && (x.employmentStatus || "") !== f.employment) return false;
    if (f.status && statusById[x.id].label !== f.status) return false;
    return true;
  });
  const byName = (a, b) => listName(a).localeCompare(listName(b));
  const load = x => statusById[x.id].pct;
  return shown.sort(f.sort === "loadHigh" ? (a, b) => load(b) - load(a) || byName(a, b) : f.sort === "loadLow" ? (a, b) => load(a) - load(b) || byName(a, b) : byName);
}

// SharedBadge: a teacher who also teaches for other departments (a Dean's or Program Chair's list).
function SharedBadge() {
  return /*#__PURE__*/React.createElement("span", {
    title: "Also teaches for other departments",
    className: "ml-1.5 inline-block text-[12px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 align-middle"
  }, "Shared");
}

// EmploymentPill: the Faculty list's Status (since 2026-12-04): Full-time or Part-time, "—" when none is set.
const EMPLOYMENT_PILL = {
  "Full-time": "text-slate-700 bg-slate-100",
  "Part-time": "text-amber-900 bg-amber-50"
};
function EmploymentPill({
  status
}) {
  if (!status) return /*#__PURE__*/React.createElement("span", {
    className: "text-slate-400"
  }, "\u2014");
  return /*#__PURE__*/React.createElement("span", {
    className: "inline-block whitespace-nowrap text-xs font-medium px-2 py-1 rounded-full " + (EMPLOYMENT_PILL[status] || EMPLOYMENT_PILL["Full-time"])
  }, status);
}

// LoadBar: a teacher's load as a bar (the Workload Management page's, which the Faculty page took over on 2026-12-03): the
// load % of their own maximum hours, in the colour of their load status (loadStatusFor), with a mark at the near-capacity
// cutoff; full width at 100% and over.
// Since 2026-12-04 the bar is where the load status shows (the Status column is the employment status): its tooltip says the
// status and why (loadStatusFor's reason).
const LOAD_BAR_COLOR = {
  "Overloaded": "bg-rose-500",
  "Near capacity": "bg-orange-400",
  "Balanced": "bg-emerald-500",
  "Light load": "bg-blue-400",
  "Underloaded": "bg-slate-300",
  "No assignment yet": "bg-slate-200"
};
function LoadBar({
  pct,
  label,
  reason,
  maxUnits
}) {
  const shown = maxUnits > 0 ? pct : 0,
    cut = LOAD_RULES.nearCapacityPct;
  return /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-2 mt-1.5",
    "data-load-bar": shown,
    title: label + ": " + (reason || (maxUnits > 0 ? pct + "% of their maximum hours." : "no maximum hours."))
  }, /*#__PURE__*/React.createElement("span", {
    className: "relative h-2 w-24 rounded-full bg-slate-100 overflow-hidden",
    "aria-hidden": "true"
  }, /*#__PURE__*/React.createElement("span", {
    "data-fill": "",
    className: "absolute inset-y-0 left-0 " + (LOAD_BAR_COLOR[label] || "bg-slate-200"),
    style: {
      width: Math.min(100, shown) + "%"
    }
  }), /*#__PURE__*/React.createElement("span", {
    className: "absolute inset-y-0 w-0.5 bg-slate-500",
    style: {
      left: cut + "%"
    }
  })), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-600"
  }, maxUnits > 0 ? pct + "%" : "—"));
}

// PageHead: a page's title, one line under it, and its buttons on the right (Faculty, Subjects, Departments, Reports).
function PageHead({
  title,
  sub,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-start justify-between gap-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "min-w-0 flex-1 basis-72"
  }, /*#__PURE__*/React.createElement("h2", {
    className: "text-xl font-semibold text-[#0B1D4A]"
  }, title), sub && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mt-0.5"
  }, sub)), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2 no-print shrink-0"
  }, children));
}
function AddButton({
  onClick,
  label
}) {
  return /*#__PURE__*/React.createElement("button", {
    onClick: onClick,
    className: "flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] text-sm font-semibold px-3.5 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconPlus, {
    size: 15
  }), " ", label);
}
function FiltersButton({
  onClick,
  count
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClick,
    "aria-haspopup": "dialog",
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconFilter, {
    size: 15
  }), " Filters", count > 0 && /*#__PURE__*/React.createElement("span", {
    className: "ml-0.5 text-[12px] font-semibold bg-amber-100 text-amber-900 rounded-full px-1.5"
  }, count));
}
// FiltersModal: the less-used filters of a list page, in a pop-up. The choices apply at once; Clear empties them.
function FiltersModal({
  onClear,
  onClose,
  children
}) {
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Filters",
    onClose: onClose
  }, children, /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClear,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Clear filters"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm font-semibold px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0b1d4a]"
  }, "Show results")));
}
const searchCls = "w-full sm:w-80 border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400";
function Chip({
  on,
  onClick,
  label,
  n,
  title
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClick,
    "aria-pressed": on,
    title: title,
    className: "text-[13px] px-3 py-1.5 rounded-full border " + (on ? "bg-amber-50 border-amber-300 text-amber-900 font-semibold" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50")
  }, label, " ", /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, n));
}

// FacultyChips: quick filters over the cards (everyone, load, employment, teaching time). One chip on at a time;
// clicking the one that is on clears it. The sort order is kept.
function FacultyChips({
  faculty,
  statusById,
  hasSchedule,
  filter,
  setFilter
}) {
  const count = test => faculty.filter(test).length;
  const pick = (key, value) => setFilter({
    ...NO_FACULTY_FILTER,
    sort: filter.sort,
    [key]: filter[key] === value ? "" : value
  });
  const statuses = choicesOf(E.EMPLOYMENT_STATUSES, faculty.map(f => f.employmentStatus), []).filter(s => s && count(f => f.employmentStatus === s));
  const times = E.TEACHING_TIMES.map(t => t.name).concat(["Any time"]);
  const inTime = (f, t) => {
    const l = teachingTimesOrAny(f.teachingTimes);
    return t === "Any time" ? !l.length : l.includes(t);
  };
  const any = ["text", "area", "time", "employment", "status"].some(k => filter[k]);
  return /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-1.5 no-print"
  }, /*#__PURE__*/React.createElement(Chip, {
    on: !any,
    onClick: () => setFilter({
      ...NO_FACULTY_FILTER,
      sort: filter.sort
    }),
    label: "Everyone",
    n: faculty.length,
    title: "Show everyone"
  }), hasSchedule && /*#__PURE__*/React.createElement(Chip, {
    on: filter.status === "Overloaded",
    onClick: () => pick("status", "Overloaded"),
    label: "Overloaded",
    n: count(f => statusById[f.id].label === "Overloaded"),
    title: "Over their maximum hours"
  }), hasSchedule && /*#__PURE__*/React.createElement(Chip, {
    on: filter.status === "Underloaded",
    onClick: () => pick("status", "Underloaded"),
    label: "Without classes",
    n: count(f => statusById[f.id].label === "Underloaded"),
    title: "No classes in the current schedule"
  }), statuses.map(s => /*#__PURE__*/React.createElement(Chip, {
    key: s,
    on: filter.employment === s,
    onClick: () => pick("employment", s),
    label: s,
    n: count(f => f.employmentStatus === s),
    title: "Show only: " + s
  })), times.map(t => {
    const n = count(f => inTime(f, t));
    return n ? /*#__PURE__*/React.createElement(Chip, {
      key: t,
      on: filter.time === t,
      onClick: () => pick("time", t),
      label: t,
      n: n,
      title: "Teaching time: " + t + " (a teacher with two teaching times counts in both)"
    }) : null;
  }));
}

// FacultyCard: one teacher: initials, name, ID and employment, the load bar, subject areas and the load status.
// Clicking it opens the Faculty Profile, which has the teacher's buttons.
function FacultyCard({
  f,
  status,
  hasSchedule,
  onOpen
}) {
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpen(f),
    "data-teacher": f.id,
    className: "text-left bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md p-4 flex flex-col gap-3 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-3 min-w-0"
  }, /*#__PURE__*/React.createElement("span", {
    className: "w-9 h-9 rounded-full bg-[#E8EDF8] text-[#0B1D4A] grid place-items-center text-[13px] font-bold shrink-0"
  }, initials(f.name)), /*#__PURE__*/React.createElement("span", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block font-semibold text-[#0B1D4A] truncate",
    title: listName(f)
  }, listName(f)), /*#__PURE__*/React.createElement("span", {
    className: "block text-[13px] text-slate-500 truncate"
  }, [f.idNumber, f.employmentStatus].filter(Boolean).join(" · ") || (f.shared ? "" : "—"), f.shared && /*#__PURE__*/React.createElement(SharedBadge, null)))), /*#__PURE__*/React.createElement("span", {
    className: "block"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex justify-between text-[13px] text-slate-600"
  }, /*#__PURE__*/React.createElement("span", null, status.assigned, " of ", f.maxUnits, " hours")), /*#__PURE__*/React.createElement(LoadBar, {
    pct: status.pct,
    label: status.label,
    reason: status.reason,
    maxUnits: f.maxUnits
  }), f.unitsElsewhere > 0 && /*#__PURE__*/React.createElement("span", {
    className: "block text-[12px] text-slate-400 mt-1"
  }, f.unitsElsewhere, " for other departments")), /*#__PURE__*/React.createElement("span", {
    className: "flex items-end justify-between gap-2 mt-auto"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex flex-wrap gap-1 min-w-0"
  }, f.specializations.map(s => /*#__PURE__*/React.createElement("span", {
    key: s,
    className: "text-[12px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md"
  }, s))), hasSchedule && /*#__PURE__*/React.createElement("span", {
    title: status.reason,
    className: "shrink-0 whitespace-nowrap text-xs font-medium px-2 py-1 rounded-full " + status.color
  }, status.label === "Underloaded" ? "Without classes" : status.label)));
}
function FacultyPage({
  faculty,
  sections,
  result,
  onImport,
  onAdd,
  onViewProfile,
  department
}) {
  // Each teacher's load status, worked out once per change (the cards, the chips and the filters all use it).
  const statusById = useMemo(() => Object.fromEntries(faculty.map(f => [f.id, loadStatusFor(f, sections, result, faculty)])), [faculty, sections, result]);
  const [filter, setFilter] = useState(NO_FACULTY_FILTER);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const shown = filterFaculty(faculty, statusById, filter);
  const filtered = ["text", "area", "time", "employment", "status"].some(k => filter[k]);
  const inPopup = ["area", "time", "employment", "status"].filter(k => filter[k]).length + (filter.sort !== NO_FACULTY_FILTER.sort ? 1 : 0);
  const areas = Array.from(new Set(faculty.flatMap(f => f.specializations))).sort((a, b) => a.localeCompare(b));
  const employment = choicesOf(E.EMPLOYMENT_STATUSES, faculty.map(f => f.employmentStatus), []).filter(Boolean);
  const slotById = Object.fromEntries(E.buildTimeSlots().map(t => [t.id, t]));
  const set = (key, value) => setFilter({
    ...filter,
    [key]: value
  });
  const clear = () => setFilter({
    ...NO_FACULTY_FILTER,
    sort: filter.sort
  });
  const own = faculty.filter(f => !f.shared).length,
    shared = faculty.length - own;
  const sub = department ? countOf(own, "teacher") + " of " + department.name + (shared ? ", and " + countOf(shared, "shared teacher") + " who also " + (shared === 1 ? "teaches" : "teach") + " for other departments" : "") : countOf(faculty.length, "teacher") + " in the school";
  const exportCSV = () => downloadCSV("faculty.csv", ["Name", "ID Number", "Specializations", "Max Hours", "Current Load (hours)", "Load Status", "Preferred Days", "Preferred Time Slots", "Teaching Time", "Employment Status"], shown.map(f => {
    const st = statusById[f.id];
    return [listName(f), f.idNumber || "", f.specializations.join("; "), f.maxUnits, st.assigned, st.label, f.preferredDays.join("; "), describeSlots(f.preferredTimeSlotIds || [], slotById), teachingTimesOrAny(f.teachingTimes).join("; ") || "Any time", f.employmentStatus || ""];
  }));
  const more = [onImport && {
    label: "Upload from a CSV file…",
    icon: IconUpload,
    onClick: onImport
  }, {
    label: "Download CSV (teachers shown)",
    icon: IconDownload,
    onClick: exportCSV
  }].filter(Boolean);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-4"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Faculty",
    sub: sub
  }, /*#__PURE__*/React.createElement(MenuButton, {
    label: "More",
    items: more
  }), onAdd && /*#__PURE__*/React.createElement(AddButton, {
    onClick: onAdd,
    label: "Add Faculty"
  })), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2 no-print"
  }, /*#__PURE__*/React.createElement(FiltersButton, {
    onClick: () => setFiltersOpen(true),
    count: inPopup
  }), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500",
    "aria-live": "polite"
  }, "Showing ", shown.length, " of ", faculty.length), filtered && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: clear,
    className: "text-xs font-medium text-blue-800 hover:underline"
  }, "Clear filters")), faculty.length > 0 && /*#__PURE__*/React.createElement(FacultyChips, {
    faculty: faculty,
    statusById: statusById,
    hasSchedule: !!result,
    filter: filter,
    setFilter: setFilter
  }), shown.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl border border-slate-100 px-6 py-10 text-center text-sm text-slate-400"
  }, faculty.length === 0 ? department ? "No teachers yet. Press Add Faculty." : "No faculty yet. Press Add Faculty, or upload your school's data on Class Schedules." : "No teacher matches these filters.", filtered && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: clear,
    className: "ml-2 text-blue-800 hover:underline"
  }, "Clear filters")) : /*#__PURE__*/React.createElement("div", {
    className: "grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(240px,1fr))]"
  }, shown.map(f => /*#__PURE__*/React.createElement(FacultyCard, {
    key: f.id,
    f: f,
    status: statusById[f.id],
    hasSchedule: !!result,
    onOpen: onViewProfile
  }))), filtersOpen && /*#__PURE__*/React.createElement(FiltersModal, {
    onClose: () => setFiltersOpen(false),
    onClear: () => setFilter({
      ...NO_FACULTY_FILTER,
      text: filter.text
    })
  }, /*#__PURE__*/React.createElement(Field, {
    label: "Subject area"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.area,
    onChange: e => set("area", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All subject areas"), areas.map(a => /*#__PURE__*/React.createElement("option", {
    key: a,
    value: a
  }, a)))), /*#__PURE__*/React.createElement(Field, {
    label: "Teaching time"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.time,
    onChange: e => set("time", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All teaching times"), E.TEACHING_TIMES.map(t => /*#__PURE__*/React.createElement("option", {
    key: t.name,
    value: t.name
  }, t.name)), /*#__PURE__*/React.createElement("option", {
    value: "Any time"
  }, "Any time (none set)"))), /*#__PURE__*/React.createElement(Field, {
    label: "Employment status"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.employment,
    onChange: e => set("employment", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All employment"), employment.map(s => /*#__PURE__*/React.createElement("option", {
    key: s,
    value: s
  }, s)))), /*#__PURE__*/React.createElement(Field, {
    label: "Load status" + (result ? "" : " (generate a schedule first)")
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.status,
    onChange: e => set("status", e.target.value),
    disabled: !result
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All load statuses"), LOAD_STATUS_FILTERS.map(([v, label]) => /*#__PURE__*/React.createElement("option", {
    key: v,
    value: v
  }, label)))), /*#__PURE__*/React.createElement(Field, {
    label: "Sort"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.sort,
    onChange: e => set("sort", e.target.value)
  }, FACULTY_SORTS.map(([v, label]) => /*#__PURE__*/React.createElement("option", {
    key: v,
    value: v
  }, label))))));
}

// SubjectsPage: the curriculum as a board, one column per year level and one card per subject (the classes with the same
// program, code and year level). A card opens SubjectClassesModal with every class's details and its Edit / Delete.
// Search, and the School Year / Program / Category filters (in a pop-up), only change what is SHOWN: every listed class is
// scheduled. Prerequisite-order problems are one line that opens their list.
const NO_SUBJECT_FILTER = {
  text: "",
  sy: "",
  program: "",
  category: ""
};
function TypeChip({
  s
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full " + (E.isOnline(s) ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-800")
  }, classTypeLabel(s));
}
function SubjectClassesModal({
  group,
  onEdit,
  onDelete,
  onClose
}) {
  const s = group.items[0],
    slotById = Object.fromEntries(E.buildTimeSlots().map(t => [t.id, t]));
  const row = (label, value) => /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "text-xs text-slate-400 mb-0.5"
  }, label), /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-slate-800"
  }, value || "—"));
  return /*#__PURE__*/React.createElement(Modal, {
    title: s.subjectCode + " · " + s.subjectName,
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm mb-4"
  }, row("Program", s.program), row("Year level", yearLabel(s.yearLevel)), row("Category", s.category), row("Units (hours a week)", s.units + " (" + countOf(E.hoursOf(s), "hour") + ")"), row("Specialization", s.requiredSpecialization), row("Prerequisite", s.prerequisiteCode)), /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold uppercase tracking-[.06em] text-[#7A869E] mb-2"
  }, countOf(group.items.length, "section")), /*#__PURE__*/React.createElement("div", {
    className: "border border-slate-100 rounded-xl divide-y divide-slate-100"
  }, group.items.map(x => /*#__PURE__*/React.createElement("div", {
    key: x.id,
    className: "flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold text-[#0B1D4A] w-28"
  }, x.sectionName), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500"
  }, [x.schoolYear && "SY " + x.schoolYear, x.semester].filter(Boolean).join(" · ") || "—"), /*#__PURE__*/React.createElement(TypeChip, {
    s: x
  }), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500"
  }, x.enrolledStudents, " enrolled"), x.fixedSlotId != null && /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500"
  }, "\uD83D\uDCCC ", describeSlots([x.fixedSlotId], slotById)), /*#__PURE__*/React.createElement("span", {
    className: "ml-auto flex"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => {
      onClose();
      onEdit(x);
    },
    title: "Edit",
    "aria-label": "Edit " + x.subjectCode + " " + x.sectionName,
    className: "text-slate-400 hover:text-blue-600 p-1.5"
  }, /*#__PURE__*/React.createElement(IconEdit, {
    size: 15
  })), /*#__PURE__*/React.createElement("button", {
    onClick: () => {
      onClose();
      onDelete(x.id);
    },
    title: "Delete",
    "aria-label": "Delete " + x.subjectCode + " " + x.sectionName,
    className: "text-slate-400 hover:text-rose-700 p-1.5"
  }, /*#__PURE__*/React.createElement(IconTrash, {
    size: 15
  })))))));
}
function SubjectsPage({
  sections,
  onImport,
  onAdd,
  onEdit,
  onDelete,
  onClassCodes,
  department
}) {
  const curriculumIssues = validateCurriculumSequence(sections);
  const [filter, setFilter] = useState(NO_SUBJECT_FILTER);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [openKey, setOpenKey] = useState(null);
  const programs = Array.from(new Set(sections.map(s => s.program).filter(Boolean))).sort();
  const schoolYears = Array.from(new Set(sections.map(s => s.schoolYear).filter(Boolean))).sort();
  const slotById = Object.fromEntries(E.buildTimeSlots().map(t => [t.id, t]));
  const q = filter.text.trim().toLowerCase();
  const shown = sections.filter(s => (!filter.sy || s.schoolYear === filter.sy) && (!filter.program || s.program === filter.program) && (!filter.category || s.category === filter.category) && (!q || [s.subjectCode, s.subjectName, s.sectionName].some(v => String(v || "").toLowerCase().includes(q))));
  const groups = [];
  const byKey = {};
  shown.forEach(s => {
    const key = [s.program || "", s.subjectCode, s.yearLevel].join("|");
    if (!byKey[key]) {
      byKey[key] = {
        key,
        items: []
      };
      groups.push(byKey[key]);
    }
    byKey[key].items.push(s);
  });
  groups.sort((a, b) => a.items[0].subjectCode.localeCompare(b.items[0].subjectCode));
  const columns = [1, 2, 3, 4].map(y => ({
    name: yearLabel(y),
    groups: groups.filter(g => Number(g.items[0].yearLevel) === y)
  }));
  const other = groups.filter(g => !YEAR_LABELS[g.items[0].yearLevel]);
  if (other.length) columns.push({
    name: "Other",
    groups: other
  });
  const open = openKey && byKey[openKey];
  const set = (key, value) => setFilter({
    ...filter,
    [key]: value
  });
  const inPopup = ["sy", "program", "category"].filter(k => filter[k]).length;
  const subjectsN = new Set(sections.map(s => [s.program || "", s.subjectCode, s.yearLevel].join("|"))).size;
  const sub = countOf(subjectsN, "subject") + ", " + countOf(sections.length, "class", "classes") + (department && department.programs.length ? " in " + department.programs.join(", ") + " (" + department.name + ")" : "");
  const exportCSV = () => downloadCSV("subjects.csv", ["Program", "School Year", "Category", "Code", "Subject", "Section", "Year Level", "Semester", "Units", "Hours a week", "Specialization", "Class Type", "Fixed Time", "Enrolled", "Prerequisite"].concat(E.PLATFORMS.map(p => p.header)), shown.map(s => [s.program || "", s.schoolYear || "", s.category || "", s.subjectCode, s.subjectName, s.sectionName, yearLabel(s.yearLevel), s.semester || "", s.units, E.hoursOf(s), s.requiredSpecialization, classTypeLabel(s), s.fixedSlotId != null ? describeSlots([s.fixedSlotId], slotById) : "", s.enrolledStudents, s.prerequisiteCode || ""].concat(codeValues(s))));
  const more = [onImport && {
    label: "Upload from a CSV file…",
    icon: IconUpload,
    onClick: onImport
  }, {
    label: "Download CSV (classes shown)",
    icon: IconDownload,
    onClick: exportCSV
  }, onClassCodes && {
    label: "Class codes…",
    icon: IconKey,
    onClick: onClassCodes
  }].filter(Boolean);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-4"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Subjects",
    sub: sub
  }, /*#__PURE__*/React.createElement(MenuButton, {
    label: "More",
    items: more
  }), onAdd && /*#__PURE__*/React.createElement(AddButton, {
    onClick: onAdd,
    label: "Add Subject"
  })), department && !department.programs.length && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 bg-white border border-slate-100 rounded-2xl px-5 py-3"
  }, department.name, " has no program yet. Ask a Super Admin to add its programs on the Accounts page."), curriculumIssues.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-3 bg-orange-50 border border-orange-100 text-orange-900 rounded-2xl px-4 py-3 text-sm"
  }, /*#__PURE__*/React.createElement(IconAlertCircle, {
    size: 18,
    className: "text-orange-700 shrink-0"
  }), /*#__PURE__*/React.createElement("span", {
    className: "flex-1"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, countOf(curriculumIssues.length, "prerequisite issue")), " \xB7 a subject is offered before the subject it needs."), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setIssuesOpen(true),
    className: OV_LINK
  }, "See them")), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2 no-print"
  }, /*#__PURE__*/React.createElement(FiltersButton, {
    onClick: () => setFiltersOpen(true),
    count: inPopup
  }), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500",
    "aria-live": "polite"
  }, "Showing ", countOf(shown.length, "class", "classes"), " of ", sections.length), (q || inPopup > 0) && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setFilter(NO_SUBJECT_FILTER),
    className: "text-xs font-medium text-blue-800 hover:underline"
  }, "Clear filters")), sections.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl border border-slate-100 px-6 py-10 text-center text-sm text-slate-400"
  }, "No subjects yet. Press Add Subject", department ? "" : ", or upload your school's data on Class Schedules", ".") : /*#__PURE__*/React.createElement("div", {
    className: "grid gap-3.5 items-start grid-cols-1 sm:grid-cols-2 " + (columns.length > 4 ? "xl:grid-cols-5" : "xl:grid-cols-4")
  }, columns.map(c => /*#__PURE__*/React.createElement("section", {
    key: c.name,
    "aria-label": c.name,
    className: "bg-[#F6F8FB] rounded-2xl p-3 min-w-0"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "flex justify-between px-1 mb-1 text-sm font-semibold text-[#0B1D4A]"
  }, c.name, /*#__PURE__*/React.createElement("span", {
    className: "font-normal text-slate-500"
  }, c.groups.length)), c.groups.length === 0 && /*#__PURE__*/React.createElement("p", {
    className: "px-1 py-2 text-[13px] text-slate-400"
  }, shown.length < sections.length ? "None matches" : "No subject"), c.groups.map(g => {
    const s = g.items[0],
      fixed = g.items.some(x => x.fixedSlotId != null);
    return /*#__PURE__*/React.createElement("button", {
      key: g.key,
      type: "button",
      onClick: () => setOpenKey(g.key),
      "data-subject": s.subjectCode,
      className: "mt-2 w-full text-left bg-white border border-[#E6EAF1] rounded-xl px-3 py-2.5 text-[13px] hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
    }, /*#__PURE__*/React.createElement("span", {
      className: "flex items-center justify-between gap-2"
    }, /*#__PURE__*/React.createElement("span", {
      className: "font-bold text-[#0B1D4A]"
    }, s.subjectCode), /*#__PURE__*/React.createElement(TypeChip, {
      s: s
    })), /*#__PURE__*/React.createElement("span", {
      className: "block mt-1 text-slate-700"
    }, s.subjectName), /*#__PURE__*/React.createElement("span", {
      className: "block mt-1.5 text-slate-500"
    }, countOf(g.items.length, "section"), " \xB7 ", countOf(E.hoursOf(s), "hour"), s.program && !department ? " · " + s.program : "", fixed ? " · 📌" : ""));
  })))), open && /*#__PURE__*/React.createElement(SubjectClassesModal, {
    group: open,
    onEdit: onEdit,
    onDelete: onDelete,
    onClose: () => setOpenKey(null)
  }), issuesOpen && /*#__PURE__*/React.createElement(Modal, {
    title: "Curriculum prerequisite issues",
    onClose: () => setIssuesOpen(false)
  }, /*#__PURE__*/React.createElement("ul", {
    className: "space-y-1.5"
  }, curriculumIssues.map((iss, i) => /*#__PURE__*/React.createElement("li", {
    key: i,
    className: "text-sm text-orange-800 flex items-start gap-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "mt-1.5 w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0"
  }), iss.text)))), filtersOpen && /*#__PURE__*/React.createElement(FiltersModal, {
    onClose: () => setFiltersOpen(false),
    onClear: () => setFilter({
      ...NO_SUBJECT_FILTER,
      text: filter.text
    })
  }, /*#__PURE__*/React.createElement(Field, {
    label: "School year"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.sy,
    onChange: e => set("sy", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All"), schoolYears.map(y => /*#__PURE__*/React.createElement("option", {
    key: y,
    value: y
  }, "SY ", y)))), /*#__PURE__*/React.createElement(Field, {
    label: "Program"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.program,
    onChange: e => set("program", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All"), programs.map(pr => /*#__PURE__*/React.createElement("option", {
    key: pr,
    value: pr
  }, pr)))), /*#__PURE__*/React.createElement(Field, {
    label: "Category"
  }, /*#__PURE__*/React.createElement("select", {
    className: inputCls,
    value: filter.category,
    onChange: e => set("category", e.target.value)
  }, /*#__PURE__*/React.createElement("option", {
    value: ""
  }, "All"), /*#__PURE__*/React.createElement("option", {
    value: "Major"
  }, "Major"), /*#__PURE__*/React.createElement("option", {
    value: "Minor"
  }, "Minor")))));
}

// RoomsPage: laboratory room table with CSV import/export. canEdit: rooms are the whole school's, so a Dean or Program Chair only
// reads them.
// RoomsPage: one soft card per laboratory (seats, and how full its week is). A card opens RoomWeekModal. Only a Super Admin
// changes rooms (canEdit); everyone else looks. openId / onOpen: the room whose pop-up is open (the top bar's search opens one too).
const roomUseWord = pct => pct === 0 ? ["Not used", "text-slate-500", "bg-slate-300"] : pct >= 85 ? ["Almost full", "text-rose-700", "bg-rose-600"] : pct >= 65 ? ["Busy", "text-orange-700", "bg-orange-500"] : ["Has room", "text-[#2448C6]", "bg-[#1E3A8A]"];
function RoomsPage({
  rooms,
  sections,
  result,
  canEdit,
  onImport,
  onAdd,
  onEdit,
  onDelete,
  openId,
  onOpen
}) {
  const used = result ? roomHalves(sections, result.genes) : null,
    weekHalves = E.DAYS.length * E.HALVES;
  const opened = openId != null ? rooms.find(r => r.id === openId) : null; // room ids start at 0
  const more = [canEdit && {
    label: "Upload rooms (CSV)",
    icon: IconUpload,
    onClick: onImport
  }, {
    label: "Download rooms (CSV)",
    icon: IconDownload,
    onClick: () => downloadCSV("rooms.csv", ["Name", "Capacity"], rooms.map(r => [r.name, r.capacity]))
  }].filter(Boolean);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Rooms",
    sub: countOf(rooms.length, "laboratory room") + ", shared by every department. Online classes need no room." + (canEdit ? "" : " Only a Super Admin changes them.")
  }, /*#__PURE__*/React.createElement(MenuButton, {
    label: "More",
    items: more
  }), canEdit && /*#__PURE__*/React.createElement(AddButton, {
    onClick: onAdd,
    label: "Add room"
  })), rooms.length === 0 ? /*#__PURE__*/React.createElement(EmptyNote, null, "No laboratory rooms yet.") : /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5"
  }, rooms.map(r => {
    const h = used ? used[r.id] || 0 : 0,
      pct = Math.round(h / weekHalves * 100),
      [word, wordCls, barCls] = roomUseWord(pct);
    return /*#__PURE__*/React.createElement("button", {
      key: r.id,
      type: "button",
      onClick: () => onOpen(r.id),
      "aria-haspopup": "dialog",
      className: "text-left bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-4 hover:shadow-md hover:border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
    }, /*#__PURE__*/React.createElement("span", {
      className: "flex items-center gap-3"
    }, /*#__PURE__*/React.createElement(IconChip, {
      icon: IconDoor,
      tone: "info"
    }), /*#__PURE__*/React.createElement("span", {
      className: "min-w-0"
    }, /*#__PURE__*/React.createElement("span", {
      className: "block font-semibold text-[#0B1D4A] truncate"
    }, r.name), /*#__PURE__*/React.createElement("span", {
      className: "block text-[13px] text-slate-500"
    }, countOf(r.capacity, "seat")))), used && /*#__PURE__*/React.createElement("span", {
      className: "block mt-4"
    }, /*#__PURE__*/React.createElement("span", {
      className: "flex justify-between text-[13px]"
    }, /*#__PURE__*/React.createElement("span", {
      className: "text-slate-600 tabular-nums"
    }, h / 2, " of ", weekHalves / 2, " hours"), /*#__PURE__*/React.createElement("span", {
      className: "font-semibold " + wordCls
    }, word)), /*#__PURE__*/React.createElement("span", {
      className: "block h-2 rounded-full bg-[#EEF1F6] mt-1.5 overflow-hidden"
    }, /*#__PURE__*/React.createElement("span", {
      className: "block h-full rounded-full " + barCls,
      style: {
        width: Math.min(100, pct) + "%"
      }
    }))));
  })), !!opened && /*#__PURE__*/React.createElement(RoomWeekModal, {
    room: opened,
    sections: sections,
    result: result,
    canEdit: canEdit,
    onClose: () => onOpen(null),
    onEdit: () => {
      onOpen(null);
      onEdit(opened);
    },
    onDelete: () => {
      onOpen(null);
      onDelete(opened.id);
    }
  }));
}
// RoomWeekModal: one lab's week: its periods (shaded when a class is in it) and the classes in it.
function RoomWeekModal({
  room,
  sections,
  result,
  canEdit,
  onClose,
  onEdit,
  onDelete
}) {
  const perPeriod = E.HALVES / E.PERIODS;
  const meetings = result ? result.genes.flatMap((g, i) => (sections[i] ? E.meetingsOf(sections[i], g) : []).filter(m => m.roomId === room.id).map(m => ({
    m,
    s: sections[i]
  }))) : [];
  meetings.sort((a, b) => a.m.start - b.m.start);
  const taken = (d, p) => {
    const from = d * E.HALVES + p * perPeriod,
      to = from + perPeriod;
    return meetings.find(({
      m
    }) => m.start < to && m.start + m.halves > from);
  };
  const hours = meetings.reduce((n, {
    m
  }) => n + m.halves, 0) / 2;
  return /*#__PURE__*/React.createElement(Modal, {
    title: room.name,
    wide: true,
    onClose: onClose
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 -mt-2 mb-4"
  }, countOf(room.capacity, "seat"), result ? " · " + countOf(hours, "hour") + " of classes a week" : " · no schedule yet"), result && /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-xs border-separate",
    style: {
      borderSpacing: 3
    }
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    className: "w-20"
  }), E.DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d,
    className: "font-medium text-slate-500 pb-1"
  }, d)))), /*#__PURE__*/React.createElement("tbody", null, Array.from({
    length: E.PERIODS
  }, (_, p) => /*#__PURE__*/React.createElement("tr", {
    key: p
  }, /*#__PURE__*/React.createElement("td", {
    className: "text-slate-500 whitespace-nowrap pr-1"
  }, E.timeOf(p * perPeriod, perPeriod).time), E.DAYS.map((d, di) => {
    const hit = taken(di, p);
    return /*#__PURE__*/React.createElement("td", {
      key: d,
      title: hit ? hit.s.subjectCode + " · " + hit.s.sectionName : "Free",
      className: "h-6 rounded " + (hit ? "bg-[#C9D6F5]" : "bg-slate-50")
    });
  }))))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1.5"
  }, "Shaded: a class is in this lab. Point at one to see which.")), meetings.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "mt-4"
  }, /*#__PURE__*/React.createElement("h4", {
    className: "text-sm font-semibold text-slate-800 mb-1.5"
  }, "Classes in this lab"), /*#__PURE__*/React.createElement("ul", {
    className: "border border-slate-100 rounded-xl divide-y divide-[#EEF1F6] text-sm max-h-56 overflow-y-auto"
  }, meetings.map(({
    m,
    s
  }, k) => /*#__PURE__*/React.createElement("li", {
    key: k,
    className: "flex justify-between gap-3 px-3 py-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-slate-800"
  }, s.subjectCode, " \xB7 ", s.sectionName), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500 whitespace-nowrap"
  }, E.timeOf(m.start, m.halves).label))))), canEdit && /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2 mt-5 pt-4 border-t border-slate-100"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onEdit,
    className: "flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
  }, /*#__PURE__*/React.createElement(IconEdit, {
    size: 15
  }), " Edit"), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onDelete,
    className: "flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-rose-700"
  }, /*#__PURE__*/React.createElement(IconTrash, {
    size: 15
  }), " Delete")));
}

// computeDepartmentStats(spec, faculty, sections, result)
// Treats each specialization (e.g. "Networking") as a department and works out:
//   • its faculty and sections
//   • each member's assigned hours and status
//   • teaching load % = total assigned hours ÷ total max hours
//   • how many members are overloaded / underloaded
//   • how many of its sections have a conflict (unqualified teacher,
//     teacher double-booked, or room double-booked)
function computeDepartmentStats(spec, faculty, sections, result) {
  // Members of this department = anyone who lists this specialization.
  const deptFaculty = faculty.filter(f => f.specializations.includes(spec));
  // Keep each section's original index `i`, because genes[i] belongs to sections[i].
  const deptSectionEntries = sections.map((s, i) => ({
    s,
    i
  })).filter(({
    s
  }) => s.requiredSpecialization === spec);
  let totalAssigned = 0,
    totalCapacity = 0,
    overloads = 0,
    underloads = 0,
    conflicts = 0;
  const facultyStats = deptFaculty.map(f => {
    totalCapacity += f.maxUnits;
    const assigned = assignedUnits(f, sections, result);
    totalAssigned += assigned;
    // Status comes from the shared loadStatusFor() so Departments matches every other page.
    const st = loadStatusFor(f, sections, result, faculty);
    if (st.label === "Overloaded") overloads++;
    if (st.label === "Underloaded") underloads++;
    return {
      faculty: f,
      assigned,
      pct: st.pct,
      status: st.label,
      color: st.color,
      reason: st.reason
    };
  });
  if (result) {
    // No rooms or time slots are needed for these three rules.
    const hit = new Set(E.listConflicts(faculty, [], sections, [], result.genes).filter(e => ["unqualified", "facultyConflicts", "roomConflicts"].includes(e.rule)).flatMap(e => e.indices));
    conflicts = deptSectionEntries.filter(({
      i
    }) => hit.has(i)).length;
  }
  const noQualifiedFaculty = deptFaculty.length === 0 && deptSectionEntries.length > 0;
  const loadPct = totalCapacity > 0 ? Math.round(totalAssigned / totalCapacity * 100) : 0;
  return {
    deptFaculty,
    deptSections: deptSectionEntries.map(d => d.s),
    facultyStats,
    totalAssigned,
    totalCapacity,
    loadPct,
    overloads,
    underloads,
    conflicts,
    noQualifiedFaculty
  };
}

// subjectAreasOf(faculty, sections): the school's subject areas (each one a "department"),
// taken from the data itself — every teacher's areas and every subject's area — in A–Z order.
function subjectAreasOf(faculty, sections) {
  return Array.from(new Set([...faculty.flatMap(f => f.specializations || []), ...sections.map(s => s.requiredSpecialization)])).filter(Boolean).sort((a, b) => a.localeCompare(b));
}

// computeAllDepartments(faculty, sections, result)
// Runs computeDepartmentStats for every subject area and turns the numbers
// into a list of human-readable issues. Shared by the Departments page and
// the Admin/Chair overviews so they always report the same issues.
function computeAllDepartments(faculty, sections, result) {
  const allSpecs = subjectAreasOf(faculty, sections);
  const deptStats = allSpecs.map(spec => ({
    spec,
    stats: computeDepartmentStats(spec, faculty, sections, result)
  }));
  const avgLoadPct = deptStats.length ? Math.round(deptStats.reduce((s, d) => s + d.stats.loadPct, 0) / deptStats.length) : 0;
  const issues = [];
  deptStats.forEach(({
    spec,
    stats
  }) => {
    if (stats.noQualifiedFaculty) issues.push({
      spec,
      severity: "high",
      text: "No qualified faculty available for " + stats.deptSections.length + " section(s) in " + spec + "."
    });
    if (stats.overloads > 0) issues.push({
      spec,
      severity: "high",
      text: stats.overloads + " faculty member(s) in " + spec + " are overloaded beyond their maximum hours."
    });
    if (stats.conflicts > 0) issues.push({
      spec,
      severity: "medium",
      text: stats.conflicts + " section(s) in " + spec + " have an unresolved scheduling conflict."
    });
  });
  return {
    allSpecs,
    deptStats,
    avgLoadPct,
    issues
  };
}

// DepartmentsPage: the subject areas as cards (problem areas first), with three numbers on top. A card opens its teachers'
// hours and what to do about its problems. department: a Dean's or Program Chair's: only the subject areas of their own
// classes, with the teachers who teach them (shared ones included).
const AREA_TODO = {
  noQualifiedFaculty: "Open Faculty and add this subject area to a teacher who can teach it, or add a new teacher. Then update the schedule.",
  overloads: "Open the overloaded teacher on Faculty and give one of their classes to a teacher with room (Give classes). Then update the schedule.",
  conflicts: "Open Conflict Detection: the class in conflict opens on the Weekly Timetable, where you can move it."
};
function areaState(stats) {
  if (stats.noQualifiedFaculty) return {
    label: "No qualified teacher",
    color: "text-rose-700 bg-rose-50",
    problem: true
  };
  if (stats.overloads > 0) return {
    label: "Overloaded teacher",
    color: "text-rose-700 bg-rose-50",
    problem: true
  };
  if (stats.conflicts > 0) return {
    label: "Conflict",
    color: "text-orange-700 bg-orange-50",
    problem: true
  };
  if (!stats.deptSections.length) return {
    label: "No classes",
    color: "text-slate-600 bg-slate-100"
  };
  return {
    label: "All good",
    color: "text-emerald-700 bg-emerald-50"
  };
}
function AreaModal({
  spec,
  stats,
  issues,
  onClose
}) {
  return /*#__PURE__*/React.createElement(Modal, {
    title: spec,
    onClose: onClose,
    wide: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 -mt-2 mb-4"
  }, countOf(stats.deptFaculty.length, "teacher"), " \xB7 ", countOf(stats.deptSections.length, "class", "classes"), " \xB7 load ", stats.loadPct, "%"), issues.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "space-y-2 mb-4"
  }, issues.map((iss, i) => /*#__PURE__*/React.createElement("div", {
    key: i,
    className: "bg-orange-50 border border-orange-100 rounded-xl px-4 py-3 text-sm"
  }, /*#__PURE__*/React.createElement("div", {
    className: "font-medium text-orange-900"
  }, iss.text), /*#__PURE__*/React.createElement("div", {
    className: "text-slate-700 mt-1"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, "What to do:"), " ", AREA_TODO[iss.kind])))), /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold uppercase tracking-[.06em] text-[#7A869E] mb-2"
  }, "Hours per teacher"), stats.facultyStats.length === 0 ? /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500"
  }, "No teacher lists ", spec, " as a specialization yet.") : /*#__PURE__*/React.createElement("div", {
    className: "space-y-2"
  }, stats.facultyStats.map(fs => /*#__PURE__*/React.createElement("div", {
    key: fs.faculty.id,
    className: "grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-3 text-sm"
  }, /*#__PURE__*/React.createElement("span", {
    className: "truncate text-slate-800",
    title: fs.faculty.name
  }, fs.faculty.name), /*#__PURE__*/React.createElement(LoadBar, {
    pct: fs.pct,
    label: fs.status,
    reason: fs.reason,
    maxUnits: fs.faculty.maxUnits
  }), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-2 justify-end"
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500 tabular-nums"
  }, fs.assigned, "/", fs.faculty.maxUnits, " h"), /*#__PURE__*/React.createElement("span", {
    title: fs.reason,
    className: "text-xs font-medium px-2 py-1 rounded-full whitespace-nowrap " + fs.color
  }, fs.status))))));
}
function DepartmentsPage({
  faculty,
  sections,
  result,
  department
}) {
  const [openSpec, setOpenSpec] = useState(null);
  const all = computeAllDepartments(faculty, sections, result);
  const mine = department ? new Set(sections.map(s => s.requiredSpecialization).filter(Boolean)) : null;
  const deptStats = mine ? all.deptStats.filter(d => mine.has(d.spec)) : all.deptStats;
  const kindOf = d => [d.stats.noQualifiedFaculty && "noQualifiedFaculty", d.stats.overloads > 0 && "overloads", d.stats.conflicts > 0 && "conflicts"].filter(Boolean);
  const issuesOf = d => {
    const texts = all.issues.filter(i => i.spec === d.spec).map(i => i.text);
    return kindOf(d).map((kind, i) => ({
      kind,
      text: texts[i]
    }));
  };
  const rows = deptStats.map(d => ({
    ...d,
    state: areaState(d.stats)
  })).sort((a, b) => (b.state.problem ? 1 : 0) - (a.state.problem ? 1 : 0) || a.spec.localeCompare(b.spec));
  const attention = rows.filter(r => r.state.problem).length;
  const avg = deptStats.length ? Math.round(deptStats.reduce((s, d) => s + d.stats.loadPct, 0) / deptStats.length) : 0;
  const open = openSpec && rows.find(r => r.spec === openSpec);
  const exportCSV = () => downloadCSV("department_summary.csv", ["Specialization", "Faculty", "Sections", "Teaching Load", "Overloads", "Conflicts"], deptStats.map(({
    spec,
    stats
  }) => [spec, stats.deptFaculty.length, stats.deptSections.length, stats.loadPct + "%", stats.overloads, stats.conflicts]));
  const barColor = pct => pct > 100 ? "bg-rose-500" : pct >= LOAD_RULES.nearCapacityPct ? "bg-orange-400" : "bg-[#1E3A8A]";
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: department ? "Subject areas of " + department.name : "Departments",
    sub: department ? "Who teaches your subject areas and how full they are" : "Subject areas across the school: who teaches them and how full they are"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: exportCSV,
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconDownload, {
    size: 15
  }), " Download CSV")), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-3 gap-3.5"
  }, /*#__PURE__*/React.createElement(StatTile, {
    label: "Subject areas",
    icon: IconBuilding,
    value: rows.length,
    sub: countOf(faculty.length, "teacher")
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Average load",
    icon: IconGauge,
    tone: result && avg > 100 ? "bad" : "info",
    value: result ? avg + "%" : "—",
    sub: result ? "of the teachers' maximum hours" : "No schedule yet"
  }), /*#__PURE__*/React.createElement(StatTile, {
    label: "Need attention",
    icon: attention ? IconAlert : IconCheckCircle,
    tone: attention ? "warn" : "ok",
    value: attention,
    sub: attention ? "open a card to see what to do" : "nothing to fix"
  })), rows.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl border border-slate-100 px-6 py-10 text-center text-sm text-slate-400"
  }, "No subject areas yet: they come from the teachers' specializations and the subjects.") : /*#__PURE__*/React.createElement("div", {
    className: "grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]"
  }, rows.map(({
    spec,
    stats,
    state
  }) => /*#__PURE__*/React.createElement("button", {
    key: spec,
    type: "button",
    onClick: () => setOpenSpec(spec),
    "data-area": spec,
    className: "text-left bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex items-start justify-between gap-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold text-[#0B1D4A]"
  }, spec), /*#__PURE__*/React.createElement("span", {
    className: "shrink-0 text-xs font-medium px-2 py-1 rounded-full " + state.color
  }, state.label)), /*#__PURE__*/React.createElement("span", {
    className: "block text-[13px] text-slate-500 mt-1"
  }, countOf(stats.deptFaculty.length, "teacher"), " \xB7 ", countOf(stats.deptSections.length, "class", "classes")), /*#__PURE__*/React.createElement("span", {
    className: "flex justify-between text-[13px] text-slate-600 mt-3"
  }, /*#__PURE__*/React.createElement("span", null, "Load"), /*#__PURE__*/React.createElement("span", {
    className: "tabular-nums"
  }, result ? stats.loadPct + "%" : "—")), /*#__PURE__*/React.createElement("span", {
    className: "block h-2 rounded-full bg-slate-100 overflow-hidden mt-1.5",
    "aria-hidden": "true"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block h-full rounded-full " + barColor(stats.loadPct),
    style: {
      width: (result ? Math.min(100, stats.loadPct) : 0) + "%"
    }
  }))))), open && /*#__PURE__*/React.createElement(AreaModal, {
    spec: open.spec,
    stats: open.stats,
    issues: issuesOf(open),
    onClose: () => setOpenSpec(null)
  }));
}

// RegenerationBanner: shown when something (a teacher's new unavailable times,
// a new subject, a new fixed time) means the schedule should be updated.
//   "Update affected classes" — moves ONLY the classes that now break a rule
//                               (recommended; everything else stays put).
//   "Full regenerate"         — builds a brand-new schedule from scratch (not while it is locked).
// Faculty are only told that an update is coming.
// The staff read the exact reason (it can name a removed teacher or room); someone
// who cannot edit the schedule (a Faculty Member) reads UPDATE_NOTICE, which names nobody.
// department: a Dean's or Program Chair's, whose update moves only their own classes that need it.
function RegenerationBanner({
  result,
  sections,
  faculty,
  canEdit,
  generating,
  onGenerate,
  canGenerate,
  onUpdate,
  department
}) {
  // Also shown when the live conflict count is above zero but nothing flagged a change
  // (for example a teacher or room was edited directly), so the fix is one click away; and, for
  // those who can update it, while a new subject still waits to be placed.
  const flagged = !!(result && result.needsRegeneration),
    locked = E.isLocked(result);
  const waiting = canEdit ? waitingCount(result, sections) : 0;
  if (!result || !flagged && result.violations.total === 0 && waiting === 0) return null;
  const n = flagged ? (result.needsRegeneration.triggers || []).length : 0;
  // Subjects that cannot be placed at all (no qualified teacher / no big-enough lab) are not
  // fixed by an update, so when they are the ONLY problem the banner says what to change instead.
  const impossible = result.violations.unplaceable || 0;
  const onlyImpossible = !flagged && impossible > 0 && result.violations.total === impossible && waiting === 0;
  const onlyWaiting = !flagged && waiting > 0 && result.violations.total === impossible;
  // ...and when every one that waits does so for a teacher with room (E.noRoomFor), an update cannot place them either.
  const noRoom = onlyWaiting && !department && faculty ? E.noRoomFor(faculty, sections, result.genes.slice(0, sections.length)).length : 0;
  const onlyNoRoom = noRoom > 0 && noRoom === waiting;
  return /*#__PURE__*/React.createElement("div", {
    className: "no-print bg-orange-50 border border-orange-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-start gap-2 text-sm text-orange-900"
  }, /*#__PURE__*/React.createElement(IconAlertCircle, {
    size: 18,
    className: "text-orange-700 shrink-0 mt-0.5"
  }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
    className: "font-semibold"
  }, flagged ? "Schedule needs an update" : onlyImpossible ? "Some subjects cannot be scheduled" : onlyNoRoom ? countOf(waiting, "class waits", "classes wait") + " for a teacher with room" : onlyWaiting ? countOf(waiting, "class", "classes") + " waiting to be placed" : "Conflicts found in this schedule"), /*#__PURE__*/React.createElement("div", null, flagged ? canEdit ? result.needsRegeneration.reason + (n > 1 ? " (+" + (n - 1) + " earlier change" + (n > 2 ? "s" : "") + ")" : "") : UPDATE_NOTICE : onlyImpossible ? impossible + " subject(s) have no qualified teacher or no laboratory big enough. Conflict Detection lists them and what to change." : onlyNoRoom ? "No teacher who can teach " + (waiting === 1 ? "it has room for it" : "them has room for them") + " within their maximum hours. Conflict Detection lists " + (waiting === 1 ? "it" : "them") + " and what to change." : onlyWaiting ? "Subjects added after the schedule was made. Update affected classes places them." : result.violations.total + " rule violation(s) in this schedule. Update affected classes moves only the classes involved."), canEdit && locked && !onlyImpossible && !onlyNoRoom && /*#__PURE__*/React.createElement("div", {
    className: "mt-1 text-xs"
  }, "The schedule is locked: no other class moves, and you see the changes before they are made."), canEdit && !locked && department && !onlyImpossible && !onlyNoRoom && /*#__PURE__*/React.createElement("div", {
    className: "mt-1 text-xs"
  }, "Only the classes of ", department.name, " that need it move; no other class does."))), onlyImpossible || onlyNoRoom ? null : canEdit ? /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col items-stretch sm:items-end gap-1.5 shrink-0"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: onUpdate,
    disabled: generating,
    className: "flex items-center justify-center gap-1.5 bg-orange-700 hover:bg-orange-800 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60"
  }, /*#__PURE__*/React.createElement(IconRefresh, {
    size: 14
  }), " ", generating ? "Updating..." : "Update affected classes"), canGenerate && !locked && /*#__PURE__*/React.createElement("button", {
    onClick: onGenerate,
    disabled: generating,
    className: "text-xs text-orange-800 underline"
  }, "or full regenerate (rebuilds everything)")) : /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-orange-800 shrink-0"
  }, "Your schedule will be updated soon."));
}

// UpdateSummary: after an "Update affected classes", lists exactly which
// classes moved (from → to) and how many stayed put. onlyFacultyId (a Faculty Member, who
// does not see the whole timetable): only their own moved classes.
// inWindow: inside UpdateSummaryLine's pop-up, which has the heading, so no card and no heading of its own.
const updateTitle = u => u.gaveTo ? "Classes given to " + u.gaveTo : "What changed in this update";
function UpdateSummary({
  result,
  sections,
  facultyById,
  onlyFacultyId,
  inWindow
}) {
  const all = result.updateSummary;
  if (result.kind !== "update" || !all) return null;
  const mine = g => g && g.facultyId === onlyFacultyId;
  const u = onlyFacultyId === undefined ? all : {
    ...all,
    changes: all.changes.filter(c => mine(c.from) || mine(c.to))
  };
  const where = (g, sec) => {
    const time = g && !g.isNew ? E.timeText(sec, g) : "";
    if (!time) return "not scheduled";
    const f = facultyById[g.facultyId];
    return time + " · " + (f ? f.name : "—");
  };
  return /*#__PURE__*/React.createElement("div", {
    className: inWindow ? "" : "no-print bg-white rounded-2xl p-5 shadow-sm border border-slate-100"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-2 mb-3"
  }, !inWindow && /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 text-sm"
  }, updateTitle(u)), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700"
  }, u.moved, " ", gaveClasses(result) ? "with a new teacher" : "moved"), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700"
  }, u.unchanged, " unchanged"), u.shifted > 0 && /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500"
  }, "(", u.shifted, " shifted to make room)")), onlyFacultyId !== undefined && u.changes.length === 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500"
  }, gaveClasses(result) ? "None of your classes changed." : "None of your classes moved."), /*#__PURE__*/React.createElement("ul", {
    className: "divide-y divide-slate-50"
  }, u.changes.map(c => {
    const sec = sections[c.index];
    if (!sec) return null;
    return /*#__PURE__*/React.createElement("li", {
      key: c.index,
      className: "py-2 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
    }, /*#__PURE__*/React.createElement("span", {
      className: "font-medium text-slate-900"
    }, sec.subjectCode, " \xB7 ", sec.sectionName), /*#__PURE__*/React.createElement("span", {
      className: "text-xs text-slate-500"
    }, where(c.from, sec), " ", /*#__PURE__*/React.createElement("span", {
      className: "text-slate-400"
    }, "\u2192"), " ", /*#__PURE__*/React.createElement("span", {
      className: "text-slate-800 font-medium"
    }, where(c.to, sec))));
  })));
}

// UpdateSummaryLine: for those who see the whole timetable, the "What changed" card of Class Schedules' right column:
// the last update in one sentence, with the full list (UpdateSummary) in a pop-up. Nothing after a full generation.
function UpdateSummaryLine(props) {
  const {
    result,
    bare
  } = props;
  const [open, setOpen] = useState(false);
  const u = result.updateSummary;
  if (result.kind !== "update" || !u) return null;
  return /*#__PURE__*/React.createElement("div", {
    className: bare ? "space-y-2" : "no-print bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-2"
  }, !bare && /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900"
  }, "What changed"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700"
  }, gaveClasses(result) ? countOf(u.moved, "class", "classes") + " given to " + (u.gaveTo || "another teacher") + "." : "This update moved " + countOf(u.moved, "class", "classes") + "; " + countOf(u.unchanged, "class", "classes") + " stayed where they were."), /*#__PURE__*/React.createElement("button", {
    onClick: () => setOpen(true),
    "aria-haspopup": "dialog",
    className: "text-sm font-medium px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
  }, "See what changed"), open && /*#__PURE__*/React.createElement(Modal, {
    title: updateTitle(u),
    wide: true,
    onClose: () => setOpen(false)
  }, /*#__PURE__*/React.createElement(UpdateSummary, _extends({}, props, {
    inWindow: true
  }))));
}

// ---------- Course and section views of the one timetable ----------
// The college has ONE timetable: teachers and labs are shared between courses, so the AI
// schedules every course together and no two courses can book the same teacher or room at
// once. A course's or a section's schedule is a view of it. A course is a class's Program
// (BSIT, BSN, ...); a section is its section name (BSN-1A). view = { course, section },
// each "all" or a name.
const ALL_CLASSES = {
  course: "all",
  section: "all"
};
const naturalOrder = (a, b) => a.localeCompare(b, undefined, {
  numeric: true,
  sensitivity: "base"
}); // BSN-2A before BSN-10A
const courseOf = s => (s.program || "").trim();
const sectionOf = s => (s.sectionName || "").trim();
// "1st Semester" stays as it is (uploads and samples store it so); a bare "1st" gets the word.
const semesterText = s => {
  const t = String(s || "").trim();
  return !t ? "" : /semester$/i.test(t) ? t : t + " Semester";
};
function courseOptions(sections) {
  return Array.from(new Set(sections.map(courseOf).filter(Boolean))).sort(naturalOrder);
}
function sectionOptions(sections, course) {
  return Array.from(new Set(sections.filter(s => courseOf(s) === course).map(sectionOf).filter(Boolean))).sort(naturalOrder);
}
// Is this class in the view? A class with no section name shows only under "All sections".
function inCourseView(section, view) {
  if (!view || view.course === "all") return true;
  if (courseOf(section) !== view.course) return false;
  return view.section === "all" || sectionOf(section) === view.section;
}
// The meetings of one class, for showing: each with its time (E.timeOf) and, for a class with a lecture and a lab, its name.
function shownMeetings(section, gene) {
  const two = E.needsOf(section).length > 1;
  return E.meetingsOf(section, gene).map(m => ({
    ...m,
    at: E.timeOf(m.start, m.halves),
    label: two ? m.kind === "lab" ? "Lab" : "Lecture" : ""
  }));
}
// One printable timetable per section of a course (for students): cells[day][half hour of the day] = the meetings that
// start then (time, subject, room, teacher); count = classes placed, unscheduled = not placed yet.
// semester and schoolYear are given when every class of the section shares them. classes = the
// rows of the table of platform codes: in week order, the ones not placed yet last.
function sectionTimetables(sections, genes, course, facultyById, roomById) {
  return sectionOptions(sections, course).map(name => {
    const mine = sections.map((s, i) => ({
      s,
      meetings: genes[i] ? shownMeetings(s, genes[i]) : [],
      f: genes[i] && facultyById[genes[i].facultyId]
    })).filter(x => courseOf(x.s) === course && sectionOf(x.s) === name);
    const cells = {};
    mine.forEach(({
      s,
      meetings,
      f
    }) => meetings.forEach(m => {
      const day = cells[m.at.day] = cells[m.at.day] || {},
        from = m.start % E.HALVES;
      (day[from] = day[from] || []).push({
        code: s.subjectCode,
        name: s.subjectName || "",
        time: m.at.time,
        label: m.label,
        room: roomLabel(m.roomId, roomById),
        teacher: f ? f.name : "—"
      });
    }));
    const count = mine.filter(x => x.meetings.length).length,
      unscheduled = mine.length - count;
    const classes = mine.map(({
      s,
      meetings,
      f
    }) => {
      const join = list => list.join(" / ") || "—";
      return {
        id: s.id,
        at: meetings.length ? Math.min(...meetings.map(m => m.start)) : Number.MAX_SAFE_INTEGER,
        code: s.subjectCode,
        name: s.subjectName || "",
        units: s.units,
        day: join(meetings.map(m => m.at.day)),
        time: join(meetings.map(m => m.at.time)),
        room: join(meetings.map(m => roomLabel(m.roomId, roomById))),
        codes: codeValues(s),
        teacher: meetings.length && f ? f.name : "—"
      };
    }).sort((a, b) => a.at - b.at || a.code.localeCompare(b.code));
    const shared = key => {
      const v = Array.from(new Set(mine.map(x => x.s[key] || "")));
      return v.length === 1 ? v[0] : "";
    };
    return {
      section: name,
      semester: shared("semester"),
      schoolYear: shared("schoolYear"),
      cells,
      count,
      unscheduled,
      classes
    };
  });
}
// The chosen course and section are remembered for each account in this browser, so a
// Nursing chair's Class Schedules opens on Nursing. (A preference, not school data: it is
// not in backups. A course that no longer exists falls back to all classes.)
const COURSE_VIEW_KEY = "schedwiseai_course_view_v1";
function loadCourseView(accountId) {
  try {
    const v = (JSON.parse(localStorage.getItem(COURSE_VIEW_KEY) || "{}") || {})[accountId];
    return v && typeof v.course === "string" && typeof v.section === "string" ? {
      course: v.course,
      section: v.section
    } : ALL_CLASSES;
  } catch (e) {
    return ALL_CLASSES;
  }
}
function saveCourseView(accountId, view) {
  if (!accountId) return;
  try {
    const all = JSON.parse(localStorage.getItem(COURSE_VIEW_KEY) || "{}") || {};
    all[accountId] = {
      course: view.course,
      section: view.section
    };
    localStorage.setItem(COURSE_VIEW_KEY, JSON.stringify(all));
  } catch (e) {/* storage blocked: the choice lasts until the page is closed */}
}

// SectionTimetablesPrint: "Print section timetables" (for students). One page per section of
// the chosen course: Monday to Saturday across, a row for each time a class starts, and in each meeting's
// cell its whole time, subject, room and teacher. With `codes`, a table of the section's classes and their
// platform codes follows (for a section that has any), like the one on the school's own schedule:
// on the same page when it fits, otherwise whole on the next. It is shown only on paper (class "print-only").
// (Its widths, on A4 and short bond: the longest time and a code of up to 11 digits stay on one line, and long words whole.)
const CODE_TABLE = [["Code", "9.5%"], ["Course", "17.5%"], ["Units", "6%"], ["Day", "5.5%"], ["Time", "14.5%"], ["Room", "10.5%"]].concat(E.PLATFORMS.map(p => [p.label, "12.5%"])).concat([["Teacher", "11.5%"]]);
function SectionTimetablesPrint({
  course,
  timetables,
  codes
}) {
  const startsOf = t => Array.from(new Set(Object.values(t.cells).flatMap(day => Object.keys(day).map(Number)))).sort((a, b) => a - b);
  const printed = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
  const cell = {
    border: "1px solid #cbd5e1",
    padding: "4px 5px",
    verticalAlign: "top"
  };
  const low = {
    ...cell,
    padding: "4px"
  }; // the table of codes: a little narrower
  return /*#__PURE__*/React.createElement("div", {
    className: "print-only"
  }, timetables.map((t, k) => /*#__PURE__*/React.createElement("section", {
    key: t.section,
    className: k < timetables.length - 1 ? "page-break" : ""
  }, /*#__PURE__*/React.createElement("h1", {
    style: {
      fontSize: "18px",
      fontWeight: 700,
      margin: "0 0 2px"
    }
  }, t.section, " \u2014 Class schedule"), /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: "12px",
      color: "#475569",
      margin: "0 0 8px"
    }
  }, course, t.semester ? " · " + semesterText(t.semester) : "", t.schoolYear ? " · School year " + t.schoolYear : "", " · ", countOf(t.count, "class", "classes"), t.unscheduled ? " (" + t.unscheduled + " not scheduled yet)" : ""), /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      fontSize: "10px",
      tableLayout: "fixed",
      overflowWrap: "break-word"
    }
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    style: {
      ...cell,
      width: "10%",
      textAlign: "left",
      background: "#f1f5f9"
    }
  }, "Starts"), E.DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d,
    style: {
      ...cell,
      textAlign: "left",
      background: "#f1f5f9"
    }
  }, d)))), /*#__PURE__*/React.createElement("tbody", null, startsOf(t).map(from => /*#__PURE__*/React.createElement("tr", {
    key: from
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      ...cell,
      whiteSpace: "nowrap",
      color: "#334155"
    }
  }, E.clockLabel(E.timeOf(from, 1).start)), E.DAYS.map(d => /*#__PURE__*/React.createElement("td", {
    key: d,
    style: cell
  }, ((t.cells[d] || {})[from] || []).map((c, j) => /*#__PURE__*/React.createElement("div", {
    key: j,
    style: {
      marginBottom: "3px"
    }
  }, /*#__PURE__*/React.createElement("div", {
    style: {
      color: "#334155"
    }
  }, c.time, c.label && " · " + c.label), /*#__PURE__*/React.createElement("div", {
    style: {
      fontWeight: 700
    }
  }, c.code), /*#__PURE__*/React.createElement("div", null, c.name), /*#__PURE__*/React.createElement("div", {
    style: {
      color: "#475569"
    }
  }, c.room, " \xB7 ", c.teacher))))))))), codes && t.classes.some(c => c.codes.some(Boolean)) && /*#__PURE__*/React.createElement("div", {
    "data-codes": "",
    style: {
      breakInside: "avoid",
      marginTop: "10px"
    }
  }, /*#__PURE__*/React.createElement("h2", {
    style: {
      fontSize: "12px",
      fontWeight: 700,
      margin: "0 0 4px"
    }
  }, t.section, " \u2014 Classes and platform codes"), /*#__PURE__*/React.createElement("table", {
    style: {
      width: "100%",
      borderCollapse: "collapse",
      fontSize: "10px",
      tableLayout: "fixed",
      overflowWrap: "anywhere"
    }
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, CODE_TABLE.map(([label, width]) => /*#__PURE__*/React.createElement("th", {
    key: label,
    style: {
      ...low,
      width,
      textAlign: "left",
      background: "#f1f5f9",
      whiteSpace: "nowrap"
    }
  }, label)))), /*#__PURE__*/React.createElement("tbody", null, t.classes.map(c => /*#__PURE__*/React.createElement("tr", {
    key: c.id,
    style: {
      breakInside: "avoid"
    }
  }, /*#__PURE__*/React.createElement("td", {
    style: {
      ...low,
      fontWeight: 700
    }
  }, c.code), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.name), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.units), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.day), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.time), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.room), c.codes.map((code, j) => /*#__PURE__*/React.createElement("td", {
    key: j,
    style: {
      ...low,
      fontFamily: 'ui-monospace, Consolas, "Courier New", monospace',
      fontSize: "11px",
      fontWeight: 700
    }
  }, code || "—")), /*#__PURE__*/React.createElement("td", {
    style: low
  }, c.teacher)))))), /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: "9px",
      color: "#64748b",
      marginTop: "6px"
    }
  }, "Printed from SchedWiseAI on ", printed, "."))));
}

// classCardCls: the class names of a class card (styles.css): a soft tint and a coloured edge on the left
// (yellow: laboratory, blue: online), and an orange outline when the last update moved the class. `online` is given
// for one meeting: the lecture of a class that also has a lab is online.
const classCardCls = (section, moved, online = E.isOnline(section)) => "class-card " + (online ? "online" : "lab") + (moved ? " moved" : "");

// ClassTime: a class's time with an en dash, which breaks only after the dash ("11:30 AM–" / "1:00 PM").
function ClassTime({
  time
}) {
  return /*#__PURE__*/React.createElement("span", null, String(time || "").split("-").map((part, k) => /*#__PURE__*/React.createElement(React.Fragment, {
    key: k
  }, k > 0 && /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, "\u2013"), /*#__PURE__*/React.createElement("wbr", null)), /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, part))));
}

// GridClassLines: the lines of one meeting's card on the Weekly Timetable, on screen and on paper: its time (with "Moved",
// "New teacher" or "In conflict"), the subject and section, the teacher, and the room with the seats used.
function GridClassLines({
  cell,
  moved,
  roomById
}) {
  return /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "cc-time"
  }, /*#__PURE__*/React.createElement(ClassTime, {
    time: cell.time
  }), moved && /*#__PURE__*/React.createElement("span", {
    className: "cc-moved"
  }, moved)), /*#__PURE__*/React.createElement("div", {
    className: "cc-code"
  }, /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, cell.section.subjectCode), " \xB7 ", /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, cell.section.sectionName), cell.section.fixedSlotId != null && /*#__PURE__*/React.createElement("span", {
    title: "Fixed day/period",
    className: "cc-pin"
  }, "\uD83D\uDCCC")), /*#__PURE__*/React.createElement("div", {
    className: "cc-who"
  }, cell.faculty ? cell.faculty.name : "—"), /*#__PURE__*/React.createElement("div", {
    className: "cc-room"
  }, cell.label && cell.label + " · ", roomLabel(cell.roomId, roomById), roomById[cell.roomId] && /*#__PURE__*/React.createElement(React.Fragment, null, " \xB7 ", /*#__PURE__*/React.createElement("span", {
    className: "whitespace-nowrap"
  }, cell.section.enrolledStudents, "/", roomById[cell.roomId].capacity, " seats"))));
}

// GridTimeLabel: a time in the Weekly Timetable's Time column, centred on the line it names (the top edge of its row),
// as in a calendar: a class from 7:00 to 8:30 AM runs from the 7:00 line to the 8:30 line. The white background
// keeps the line from crossing the text.
function GridTimeLabel({
  label,
  strong
}) {
  return /*#__PURE__*/React.createElement("span", {
    className: "absolute left-1 top-0 -translate-y-1/2 px-1 bg-white leading-4 whitespace-nowrap tabular-nums " + (strong ? "text-[13px] font-semibold text-[#0B1D4A]" : "text-[12px] text-slate-400")
  }, label);
}

// WeeklyGridPrint: the Weekly Timetable on paper. One row per time a class starts (Monday to Saturday across, as there are no
// classes on Sunday), each meeting a card with its whole time. The screen's grid is drawn in half-hour rows; there, a
// cell that covers several rows cannot grow when a card moves to the next page, so cards would slide under the next ones.
// A plain row simply continues on the next page, and a card is never split. It is drawn only while printing.
function WeeklyGridPrint({
  grid,
  roomById,
  movedSet,
  movedLabel
}) {
  const starts = Array.from(new Set(E.DAYS.flatMap(d => grid[d].map(c => c.start % E.HALVES)))).sort((a, b) => a - b);
  return /*#__PURE__*/React.createElement("table", {
    className: "print-grid"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    className: "print-time"
  }, "Starts"), E.DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d
  }, d)))), /*#__PURE__*/React.createElement("tbody", null, starts.map(from => /*#__PURE__*/React.createElement("tr", {
    key: from
  }, /*#__PURE__*/React.createElement("td", {
    className: "print-time"
  }, E.clockLabel(E.timeOf(from, 1).start)), E.DAYS.map(d => /*#__PURE__*/React.createElement("td", {
    key: d
  }, grid[d].filter(c => c.start % E.HALVES === from).map(cell => /*#__PURE__*/React.createElement("div", {
    key: cell.index + cell.kind,
    className: "print-card " + classCardCls(cell.section, movedSet.has(cell.index), cell.roomId === E.ONLINE_ROOM_ID)
  }, /*#__PURE__*/React.createElement(GridClassLines, {
    cell: cell,
    moved: movedSet.has(cell.index) && movedLabel,
    roomById: roomById
  })))))))));
}

// ClassCodesButton: opens the Class codes window, from Subjects (Class Schedules has it under More).
function ClassCodesButton({
  onClick
}) {
  return /*#__PURE__*/React.createElement("button", {
    onClick: onClick,
    title: "The codes of the classes on OrangeApps and ClassIn: enter many at once from an Excel list.",
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconKey, {
    size: 15
  }), " Class codes\u2026");
}

// ScheduleStatusCard: the schedule's state and the departments' answers (Class Schedules): Full Regenerate, the approval
// status, what is still wrong, the AI's score (a department sees its classes instead), and who has approved their classes:
// Approve / Not yet for the part this account answers, Reopen for the Super Admin, Unlock… once every part has approved.
// In the right column; full width for a Faculty Member.
function ScheduleStatusCard({
  result,
  sections,
  faculty,
  department,
  role,
  generating,
  onGenerate,
  canGenerate,
  approvals,
  onSignoff,
  onUnlock,
  bare
}) {
  const [reason, setReason] = useState(null); // { id, text }: the part whose "Not yet" reason is being written
  const [sending, setSending] = useState(false);
  const canBuild = SA.can(role, "generateSchedule"),
    canApprove = SA.can(role, "approveSchedule");
  const locked = E.isLocked(result);
  const unscheduledCount = result.violations.unscheduled || 0,
    waiting = waitingCount(result, sections);
  const chip = "text-xs font-medium px-2.5 py-1 rounded-lg";
  const approved = approvals.filter(a => a.status === "approved").length;
  const showParts = approvals.length > 0 && !(locked && !approvals.some(a => a.status)); // approved before answers: none to show
  const btn = "text-xs font-medium px-2.5 py-1 rounded-lg disabled:opacity-60 ";
  const plain = btn + "bg-white border border-slate-200 hover:bg-slate-50 text-slate-700";
  async function send(id, answer, comment) {
    setSending(true);
    const ok = await onSignoff(id, answer, comment);
    setSending(false);
    if (ok) setReason(null);
  }
  return /*#__PURE__*/React.createElement("div", {
    className: bare ? "space-y-3" : "no-print bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
  }, !bare && /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 whitespace-nowrap"
  }, "Schedule status"), canBuild && canGenerate && !locked && /*#__PURE__*/React.createElement("button", {
    onClick: onGenerate,
    disabled: generating,
    title: "Builds a brand-new schedule from scratch; the classes of departments that approved stay.",
    className: "shrink-0 flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-3 py-1.5 rounded-lg disabled:opacity-60"
  }, /*#__PURE__*/React.createElement(IconRefresh, {
    size: 14
  }), " ", generating ? "Regenerating..." : "Full Regenerate")), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center flex-wrap gap-2"
  }, /*#__PURE__*/React.createElement(ApprovalBadge, {
    status: result.approvalStatus
  }), locked && (result.approvedBy || result.approvedAt) && /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500"
  }, [result.approvedBy && "by " + result.approvedBy, result.approvedAt && dateAndTime(result.approvedAt)].filter(Boolean).join(", ")), result.approvalComment && /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500 italic"
  }, "\u201C", result.approvalComment, "\u201D")), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: chip + " " + (result.feasible ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")
  }, result.feasible ? "✓ Conflict-free" : "⚠ " + result.violations.total + " conflicts remaining"), unscheduledCount > 0 && /*#__PURE__*/React.createElement("span", {
    className: chip + " bg-slate-100 text-slate-600"
  }, unscheduledCount, " unscheduled (manually removed)"), waiting > 0 && /*#__PURE__*/React.createElement("span", {
    className: chip + " bg-orange-50 text-orange-700"
  }, waiting, " waiting to be placed")), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, department ? department.name + " · " + countOf(sections.length, "class", "classes") : "Fitness score " + result.fitness.toFixed(1) + " after " + countOf(result.convergence.length, "generation")), showParts && /*#__PURE__*/React.createElement("div", {
    className: "border-t border-slate-100 pt-3"
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm font-medium text-slate-900"
  }, approved, " of ", approvals.length, " departments approved"), /*#__PURE__*/React.createElement("ul", {
    className: "divide-y divide-slate-100"
  }, approvals.map(a => {
    const mine = a.canAnswer && !locked,
      yes = a.status === "approved";
    const who = [a.by, a.at && dateAndTime(a.at)].filter(Boolean).join(", ");
    return /*#__PURE__*/React.createElement("li", {
      key: a.id,
      "data-part": a.id,
      className: "py-2"
    }, /*#__PURE__*/React.createElement("div", {
      className: "flex items-start justify-between gap-2"
    }, /*#__PURE__*/React.createElement("div", {
      className: "min-w-0"
    }, /*#__PURE__*/React.createElement("div", {
      className: "text-sm text-slate-900"
    }, a.name), /*#__PURE__*/React.createElement("div", {
      className: "text-xs break-words " + (yes ? "text-emerald-700" : a.status === "notyet" ? "text-rose-700" : "text-slate-500")
    }, yes ? "Approved" + (who && " by " + who) : a.status === "notyet" ? "Not yet" + (a.comment ? ": “" + a.comment + "”" : "") : "Waiting")), /*#__PURE__*/React.createElement("div", {
      className: "flex gap-1.5 shrink-0"
    }, mine && !yes && /*#__PURE__*/React.createElement("button", {
      onClick: () => send(a.id, "approved"),
      disabled: sending,
      className: btn + "bg-emerald-700 hover:bg-emerald-800 text-white"
    }, "Approve"), mine && !(canApprove && yes) && /*#__PURE__*/React.createElement("button", {
      onClick: () => setReason(reason && reason.id === a.id ? null : {
        id: a.id,
        text: ""
      }),
      className: plain
    }, "Not yet"), canApprove && yes && /*#__PURE__*/React.createElement("button", {
      onClick: () => send(a.id, "reopen"),
      disabled: sending,
      className: plain
    }, "Reopen"))), mine && reason && reason.id === a.id && /*#__PURE__*/React.createElement("form", {
      onSubmit: e => {
        e.preventDefault();
        send(a.id, "notyet", reason.text);
      },
      className: "mt-1.5 flex gap-1.5"
    }, /*#__PURE__*/React.createElement("input", {
      className: inputCls + " flex-1 min-w-0",
      value: reason.text,
      maxLength: 200,
      autoFocus: true,
      placeholder: "Why not yet?",
      "aria-label": "Why " + a.name + " is not okay yet",
      onChange: e => setReason({
        id: a.id,
        text: e.target.value
      })
    }), /*#__PURE__*/React.createElement("button", {
      type: "submit",
      disabled: sending || !reason.text.trim(),
      className: plain
    }, "Send")));
  })), !locked && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "An approved department's classes are locked. When every department has approved, the whole schedule is.")), locked && canApprove && /*#__PURE__*/React.createElement("button", {
    onClick: onUnlock,
    title: "Puts the schedule back under review, so that any class can be changed.",
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconLock, {
    size: 15
  }), " Unlock\u2026"));
}

// AiResultCard: "How the AI did" (Class Schedules, Super Admin): a pie of where the placed classes are, on a day
// their teacher prefers or another day (the AI scores the first: E.preferredDayCounts), and the AI's learning curve
// (ConvergenceCard) in a pop-up.
function AiResultCard({
  result,
  facultyById,
  timeSlots,
  bare
}) {
  const [open, setOpen] = useState(false);
  const c = E.preferredDayCounts(result.genes, facultyById, timeSlots);
  if (c.preferred + c.other === 0) return null;
  return /*#__PURE__*/React.createElement("div", {
    className: bare ? "space-y-3" : "no-print bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3"
  }, !bare && /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900"
  }, "How the AI did"), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "The AI tries to put each class meeting on a day its teacher prefers. This is where they are now."), /*#__PURE__*/React.createElement(PieChart, {
    stacked: true,
    title: "Where the class meetings are",
    slices: [{
      label: "On the teacher's preferred days",
      value: c.preferred,
      color: "#b7791f"
    }, {
      label: "On other days",
      value: c.other,
      color: "#94a3b8"
    }]
  }), (result.convergence || []).length > 0 && /*#__PURE__*/React.createElement("button", {
    onClick: () => setOpen(true),
    "aria-haspopup": "dialog",
    className: "text-sm font-medium text-blue-800 hover:underline"
  }, "See the learning curve"), open && /*#__PURE__*/React.createElement(Modal, {
    title: "How the AI improved this schedule",
    wide: true,
    onClose: () => setOpen(false)
  }, /*#__PURE__*/React.createElement(ConvergenceCard, {
    result: result
  })));
}

// secondTabLabel: the name of Class Schedules' one-teacher tab for each role.
function secondTabLabel(role) {
  return role === "admin" ? "Faculty" : role === "faculty" ? "My Schedule" : "My Faculty"; // dean and chair: "My Faculty"
}

// SchedulesPage: where schedules are generated, reviewed, approved, and edited.
//   • The timetable on the left, with its tools (Class codes, Schedule history, Export CSV, Print/PDF)
//   • For those who see the whole timetable, cards on the right: ScheduleStatusCard (Approve/Reject),
//     AiResultCard (Super Admin), What changed (UpdateSummaryLine) and the Excel importer (importer, Super Admin)
//   • "Weekly Timetable": builds grid[day][period] from the genes, then draws it
//   • "Faculty" / "My Faculty" / "My Schedule" (secondTabLabel): one person's classes in time order
// Clicking a class opens AssignmentModal (not available to Faculty role, nor while the schedule is locked).
// For the Faculty role, the person shown is always myFacultyId.
// department: a Dean's or Program Chair's. Everything on this page is then their department's only; building and approving the
// timetable, and the AI's figures, which are the whole school's, are the Super Admin's.
function SchedulesPage({
  result,
  sections,
  facultyById,
  roomById,
  timeSlots,
  generating,
  onGenerate,
  canGenerate,
  onOpenSetup,
  department,
  tab,
  setTab,
  role,
  faculty,
  rooms,
  selectedFacultyId,
  setSelectedFacultyId,
  onEditAssignment,
  approvals,
  onSignoff,
  onUnlock,
  onGiveClasses,
  onClassCodes,
  myFacultyId,
  onUpdateSchedule,
  accountId,
  history,
  onRestoreHistory,
  restoreLockedWhy,
  focus,
  onBackToConflicts,
  importer,
  importerWanted
}) {
  // Permissions for this page come from the permission table (accounts.js): who may generate
  // and edit, who may approve, and who sees the whole timetable (a Faculty Member sees only
  // their own classes: in the grid, in Export CSV and in "What changed").
  const canEdit = SA.can(role, "editSchedule"),
    canBuild = SA.can(role, "generateSchedule");
  const locked = E.isLocked(result),
    canEditClass = canEdit && !locked; // an approved schedule is locked
  const seeWhole = SA.can(role, "seeWholeTimetable");
  const shownGene = g => seeWhole || myFacultyId != null && g.facultyId === myFacultyId;
  const [detailsIndex, setDetailsIndex] = useState(null); // the class whose Class details pop-up is open
  const [printOpen, setPrintOpen] = useState(false); // the Print or download pop-up
  const [historyOpen, setHistoryOpen] = useState(false); // the Schedule history window (history: the Super Admin's)
  // Course and section view of the timetable (those who see the whole timetable; see
  // courseOptions). Remembered for this account. A course or section that no longer exists
  // in the data falls back to all classes / all sections.
  const [view, setView] = useState(() => focus ? ALL_CLASSES : loadCourseView(accountId)); // a conflict: all, so its classes show
  useEffect(() => {
    saveCourseView(accountId, view);
  }, [accountId, view.course, view.section]);
  const courses = seeWhole ? courseOptions(sections) : [];
  const courseView = !seeWhole || view.course !== "all" && !courses.includes(view.course) ? ALL_CLASSES : view.section === "all" || sectionOptions(sections, view.course).includes(view.section) ? view : {
    course: view.course,
    section: "all"
  };
  const inView = i => !!sections[i] && inCourseView(sections[i], courseView);
  // "Print section timetables": render one page per section (SectionTimetablesPrint), print,
  // then go back. window.print() returns when the print dialog closes.
  const [printingSections, setPrintingSections] = useState(false);
  const [printCodes, setPrintCodes] = useState(true); // with the table of platform codes
  useEffect(() => {
    if (!printingSections) return;
    const t = setTimeout(() => {
      window.print();
      setPrintingSections(false);
    }, 60);
    return () => clearTimeout(t);
  }, [printingSections]);
  // The paper version of the Weekly Timetable (WeeklyGridPrint) exists only while printing: drawing every class twice
  // on screen would slow a big timetable down. The browser says when it is about to print (the Print button and
  // Ctrl+P alike), and flushSync draws the paper version before it takes the page.
  const [printingGrid, setPrintingGrid] = useState(false);
  useEffect(() => {
    if (tab !== "grid" || printingSections) return;
    const start = () => ReactDOM.flushSync(() => setPrintingGrid(true));
    const end = () => setPrintingGrid(false);
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", end);
    return () => {
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", end);
      setPrintingGrid(false);
    };
  }, [tab, printingSections]);
  // A conflict picked on Conflict Detection: the first of its classes is brought into view once, when the grid shows it.
  const shownConflict = useRef(null);
  useEffect(() => {
    if (!focus || tab !== "grid" || shownConflict.current === focus) return;
    const card = document.querySelector("[data-conflict]");
    if (card) {
      card.scrollIntoView({
        block: "center",
        inline: "center"
      });
      shownConflict.current = focus;
    }
  });
  const statusCard = result && /*#__PURE__*/React.createElement(ScheduleStatusCard, {
    result: result,
    sections: sections,
    faculty: faculty,
    department: department,
    role: role,
    generating: generating,
    onGenerate: onGenerate,
    canGenerate: canGenerate,
    approvals: approvals || [],
    onSignoff: onSignoff,
    onUnlock: onUnlock
  });
  // For those who see the whole timetable, the cards go in a column on the right of it (under it below 1280 px);
  // they never print, and the timetable prints full width. A Faculty Member's page keeps one column.
  const twoColumns = seeWhole && (!!result || !!importer);
  // How the AI did: the Super Admin's, when there are placed classes to score (AiResultCard is empty otherwise).
  const aiCounts = result && !department && SA.can(role, "seeConvergence") ? E.preferredDayCounts(result.genes, facultyById, timeSlots) : null;
  const showAi = !!aiCounts && aiCounts.preferred + aiCounts.other > 0;
  const withCards = left => !twoColumns ? left : /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_18rem] gap-5 items-start print:block"
  }, left, /*#__PURE__*/React.createElement("aside", {
    className: "no-print space-y-3 min-w-0"
  }, result && /*#__PURE__*/React.createElement(Accordion, {
    title: "Schedule status",
    icon: IconCheck,
    summary: result.approvalStatus || "Pending Review",
    defaultOpen: true
  }, React.cloneElement(statusCard, {
    bare: true
  })), result && result.kind === "update" && result.updateSummary && /*#__PURE__*/React.createElement(Accordion, {
    title: "What changed",
    icon: IconHistory,
    defaultOpen: true,
    summary: gaveClasses(result) ? result.updateSummary.moved + " given" : result.updateSummary.moved + " moved"
  }, /*#__PURE__*/React.createElement(UpdateSummaryLine, {
    result: result,
    sections: sections,
    facultyById: facultyById,
    bare: true
  })), showAi && /*#__PURE__*/React.createElement(Accordion, {
    title: "How the AI did",
    icon: IconChart
  }, /*#__PURE__*/React.createElement(AiResultCard, {
    result: result,
    facultyById: facultyById,
    timeSlots: timeSlots,
    bare: true
  })), importer && /*#__PURE__*/React.createElement(Accordion, {
    title: "Upload a workbook",
    icon: IconUpload,
    summary: "Excel importer",
    defaultOpen: !result,
    forceOpen: importerWanted
  }, React.cloneElement(importer, {
    bare: true
  }))));
  if (!result) {
    return withCards( /*#__PURE__*/React.createElement("div", {
      className: "min-w-0 space-y-5"
    }, /*#__PURE__*/React.createElement("div", {
      className: "bg-white rounded-2xl p-12 shadow-sm border border-slate-100 text-center"
    }, /*#__PURE__*/React.createElement(IconCalendar, {
      size: 40,
      className: "mx-auto text-slate-300 mb-4"
    }), /*#__PURE__*/React.createElement("h3", {
      className: "font-semibold text-slate-900 mb-2"
    }, "No schedule generated yet"), department ? /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500"
    }, "A Super Admin generates the timetable for the whole school. The classes of ", department.name, " appear here then.") : canBuild && !canGenerate ?
    /*#__PURE__*/
    // Nothing to schedule yet but the sample a first visit starts with (see canGenerateFrom).
    React.createElement(NeedsWorkbookNote, {
      onOpenSetup: onOpenSetup
    }) : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500 mb-5"
    }, "Run the AI Optimization Engine to generate a conflict-free schedule from your current faculty, subjects, and rooms."), canBuild && /*#__PURE__*/React.createElement("button", {
      onClick: onGenerate,
      disabled: generating,
      className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm px-5 py-2.5 rounded-lg disabled:opacity-60"
    }, generating ? "Generating..." : "Generate Schedule")))));
  }
  const facultyList = seeWhole ? faculty : faculty.filter(f => f.id === myFacultyId);
  const activeFacultyId = !seeWhole ? myFacultyId : selectedFacultyId != null ? selectedFacultyId : facultyList[0]?.id;

  // Build the weekly timetable: grid["Mon"] = every meeting held on Monday. Several sections can meet at the same time in
  // different rooms (or online). Removed and unscheduled classes have no meetings.
  const grid = {};
  E.DAYS.forEach(d => grid[d] = []);
  result.genes.forEach((g, i) => {
    if (!sections[i] || !shownGene(g)) return; // a Faculty Member's grid holds only their own classes
    if (!inView(i)) return; // the chosen course and section (Super Admin, Chair)
    shownMeetings(sections[i], g).forEach(m => grid[m.at.day].push({
      ...m,
      section: sections[i],
      faculty: facultyById[g.facultyId],
      index: i,
      time: m.at.time
    }));
  });
  // Side by side only where meetings overlap (E.lanes); a day with no classes is one empty column.
  const dayLanes = Object.fromEntries(E.DAYS.map(d => {
    const lanes = E.lanes(grid[d]);
    return [d, lanes.length ? lanes : [[]]];
  }));

  // The grid is drawn in 30-minute rows (7:00 AM, 7:30 AM, ...), and each time is written on the line
  // where its row starts; the bottom line is the end of the day (8:30 PM). A meeting's card covers one row per half
  // hour, so it runs from its start line to its end line; a free half hour is an empty cell. Meetings that overlap
  // sit side by side (a busy day is wider; printing stacks them).
  const rows = E.halfHourRows();
  const dayEnd = E.clockLabel(timeSlots.find(t => t.day === E.DAYS[0] && t.period === E.PERIODS).end);
  // Only the line above a cell is drawn (the line below is the next row's), a little darker where a period starts.
  const lineCls = first => " border-x border-t border-x-[#E8ECF2] " + (first ? "border-t-[#D5DCE7]" : "border-t-[#F1F4F8]"); // light, so the classes stand out
  // The thin rows above the first line and below the last one, where half of 7:00 AM and 8:30 PM is written.
  const edgeRow = (height, bottom) => /*#__PURE__*/React.createElement("tr", {
    "aria-hidden": bottom ? undefined : true
  }, /*#__PURE__*/React.createElement("td", {
    className: "relative p-0 " + height + (bottom ? lineCls(true) : " border-x border-x-[#E3E8F0]")
  }, bottom && /*#__PURE__*/React.createElement(GridTimeLabel, {
    label: dayEnd,
    strong: true
  })), E.CALENDAR_DAYS.map(d => /*#__PURE__*/React.createElement("td", {
    key: d,
    colSpan: d === "Sun" ? 1 : dayLanes[d].length,
    className: "p-0 " + (d === "Sun" ? "grid-sun bg-slate-50" : "grid-day") + (bottom ? lineCls(true) : " border-x border-x-[#E3E8F0]")
  })));
  // Classes moved by the last "Update affected classes", or given by Give classes, get an amber outline in the grid.
  const movedLabel = gaveClasses(result) ? "New teacher" : "Moved";
  const movedSet = new Set(result.kind === "update" && result.updateSummary ? result.updateSummary.changes.map(c => c.index) : []);
  const inConflict = new Set(focus ? focus.ids : []); // the classes of the conflict picked on Conflict Detection: a red outline
  // For the printed heading: the semester and school year when every class shown shares them.
  const viewSections = sections.filter((s, i) => inView(i));
  const viewShared = key => {
    const v = Array.from(new Set(viewSections.map(s => s[key] || "")));
    return v.length === 1 ? v[0] : "";
  };
  // The printed grid's heading: the chosen course or section, the Faculty Member's own classes, or everything.
  // The status line (with the buttons) is left off paper, so the details say what matters from it: whether the
  // schedule is approved and, for the people who see the whole timetable, what is still wrong with it.
  const mineName = facultyById[myFacultyId] ? " — " + facultyById[myFacultyId].name : "";
  const printTitle = !seeWhole ? "Class schedule" + mineName : courseView.course === "all" ? department ? department.name + " — Class schedule" : "Class schedule — all courses" : (courseView.section === "all" ? courseView.course : courseView.section) + " — Class schedule";
  const notScheduled = seeWhole ? result.genes.filter((g, i) => g.facultyId === -1 && inView(i)).length : 0;
  const printDetails = [seeWhole && courseView.course !== "all" && (courseView.section === "all" ? "All sections" : courseView.course), semesterText(viewShared("semester")), viewShared("schoolYear") && "School year " + viewShared("schoolYear"), result.approvalStatus || "Pending Review", seeWhole && !result.feasible && "⚠ " + countOf(result.violations.total, "conflict", "conflicts") + " remaining in the schedule", notScheduled > 0 && countOf(notScheduled, "class", "classes") + " not scheduled"].filter(Boolean).join(" · ");
  // The section timetables to print: every section of the chosen course, or the chosen section.
  const printTimetables = printingSections && courseView.course !== "all" ? sectionTimetables(sections, result.genes, courseView.course, facultyById, roomById).filter(t => courseView.section === "all" || t.section === courseView.section) : [];

  // Export CSV: one row per meeting (a lecture's room is "Online"); a class with none has one "Unscheduled" row.
  const exportCsv = () => {
    const rows = result.genes.flatMap((g, i) => {
      const sec = sections[i],
        fac = facultyById[g.facultyId];
      if (!sec) return []; // safety: a gene with no matching subject is skipped
      if (!shownGene(g)) return []; // a Faculty Member exports only their own classes
      if (!inView(i)) return []; // the chosen course and section
      const row = (day, time, type, room) => [day, time, sec.program || "", sec.subjectCode, sec.subjectName, sec.sectionName, yearLabel(sec.yearLevel), type, fac ? fac.name : "", room].concat(codeValues(sec));
      const meetings = shownMeetings(sec, g);
      return meetings.length ? meetings.map(m => row(m.at.day, m.at.label, m.roomId === E.ONLINE_ROOM_ID ? "Online" : "Laboratory", roomLabel(m.roomId, roomById))) : [row("Unscheduled", "", classTypeLabel(sec), "")];
    });
    const name = courseView.course === "all" ? "timetable" : "timetable-" + (courseView.section === "all" ? courseView.course : courseView.section);
    downloadCSV(name.replace(/[^A-Za-z0-9-]+/g, "_") + ".csv", ["Day", "Time", "Program", "Code", "Subject", "Section", "Year Level", "Class Type", "Faculty", "Room"].concat(E.PLATFORMS.map(p => p.header)), rows);
  };
  // The section-timetables choice in Print or download: its name once a course with sections is chosen, else null.
  const courseSections = courseView.course === "all" ? [] : sectionOptions(sections, courseView.course);
  const sectionsLabel = !courseSections.length ? null : courseView.section === "all" ? "Print section timetables (" + courseSections.length + ")" : "Print " + courseView.section + " timetable";
  const moreItems = [onClassCodes && {
    label: "Class codes…",
    icon: IconKey,
    onClick: onClassCodes
  }, history && {
    label: "Schedule history (" + history.length + ")…",
    icon: IconHistory,
    onClick: () => setHistoryOpen(true)
  }].filter(Boolean);
  // The tabs, with the page's buttons on the right (Super Admin, Dean, Program Chair). Above the two columns, so the side
  // cards start level with the Course card (or the Teacher card).
  const tabRow = /*#__PURE__*/React.createElement("div", {
    className: "no-print flex flex-wrap items-center justify-between gap-3"
  }, /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    className: "grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto"
  }, [["grid", IconCalendar, "Weekly Timetable"], ["faculty", IconUsers, secondTabLabel(role)]].map(([key, Ic, label]) => /*#__PURE__*/React.createElement("button", {
    key: key,
    role: "tab",
    "aria-selected": tab === key,
    onClick: () => setTab(key),
    className: "flex items-center justify-center gap-2 text-sm font-medium px-4 py-2 rounded-lg whitespace-nowrap " + (tab === key ? "bg-[#0b1d4a] text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50")
  }, /*#__PURE__*/React.createElement(Ic, {
    size: 15
  }), " ", label))), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setPrintOpen(true),
    "aria-haspopup": "dialog",
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconPrinter, {
    size: 15
  }), " Print or download\u2026"), moreItems.length > 0 && /*#__PURE__*/React.createElement(MenuButton, {
    label: "More",
    items: moreItems
  })));
  return /*#__PURE__*/React.createElement(React.Fragment, null, printingSections && /*#__PURE__*/React.createElement(SectionTimetablesPrint, {
    course: courseView.course,
    timetables: printTimetables,
    codes: printCodes
  }), /*#__PURE__*/React.createElement("div", {
    className: "space-y-5" + (printingSections ? " no-print" : "")
  }, detailsIndex != null && sections[detailsIndex] && result.genes[detailsIndex] && /*#__PURE__*/React.createElement(ClassDetailsModal, {
    section: sections[detailsIndex],
    gene: result.genes[detailsIndex],
    roomById: roomById,
    faculty: facultyById[result.genes[detailsIndex].facultyId],
    isFaculty: role === "faculty",
    canChange: canEditClass,
    onChange: () => {
      const i = detailsIndex;
      setDetailsIndex(null);
      onEditAssignment(i, result.genes[i]);
    },
    onClose: () => setDetailsIndex(null)
  }), historyOpen && history && /*#__PURE__*/React.createElement(HistoryWindow, {
    history: history,
    currentId: result.id,
    lockedWhy: restoreLockedWhy,
    onRestore: h => {
      setHistoryOpen(false);
      onRestoreHistory(h);
    },
    onClose: () => setHistoryOpen(false)
  }), printOpen && /*#__PURE__*/React.createElement(PrintDownloadModal, {
    printLabel: tab === "grid" ? "Print this timetable" : "Print this teacher's classes",
    sectionsLabel: sectionsLabel,
    hasCodes: viewSections.some(s => E.codesOf(s).length > 0),
    printCodes: printCodes,
    onPrintCodes: setPrintCodes,
    onPrint: () => window.print(),
    onPrintSections: tab === "grid" ? () => setPrintingSections(true) : undefined,
    onCsv: exportCsv,
    onClose: () => setPrintOpen(false)
  }), /*#__PURE__*/React.createElement(RegenerationBanner, {
    result: result,
    sections: sections,
    faculty: faculty,
    canEdit: canEdit,
    generating: generating,
    onGenerate: onGenerate,
    canGenerate: canGenerate && canBuild,
    onUpdate: onUpdateSchedule,
    department: department
  }), tab === "grid" && !printingSections && /*#__PURE__*/React.createElement("style", {
    media: "print"
  }, "@page { size: landscape; margin: 10mm; }"), seeWhole && tabRow, withCards( /*#__PURE__*/React.createElement("div", {
    className: "min-w-0 space-y-5"
  }, !seeWhole && /*#__PURE__*/React.createElement(UpdateSummary, {
    result: result,
    sections: sections,
    facultyById: facultyById,
    onlyFacultyId: myFacultyId
  }), !seeWhole && statusCard, !seeWhole && /*#__PURE__*/React.createElement("div", {
    className: "no-print flex items-center justify-between flex-wrap gap-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => setTab("grid"),
    className: "text-sm font-medium px-4 py-2 rounded-lg " + (tab === "grid" ? "bg-slate-900 text-white" : "bg-white text-slate-600 border border-slate-200")
  }, "Weekly Timetable"), /*#__PURE__*/React.createElement("button", {
    onClick: () => setTab("faculty"),
    className: "text-sm font-medium px-4 py-2 rounded-lg " + (tab === "faculty" ? "bg-slate-900 text-white" : "bg-white text-slate-600 border border-slate-200")
  }, secondTabLabel(role))), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center flex-wrap gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: exportCsv,
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconDownload, {
    size: 15
  }), " Export CSV"), /*#__PURE__*/React.createElement("button", {
    onClick: () => window.print(),
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconPrinter, {
    size: 15
  }), " Print / Save PDF"))), !seeWhole && /*#__PURE__*/React.createElement("div", {
    className: "no-print flex items-center flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "class-swatch online"
  }), "Online"), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "class-swatch lab"
  }), "Laboratory"), /*#__PURE__*/React.createElement("span", null, "\xB7 Click a class to see its details")), tab === "grid" && seeWhole && /*#__PURE__*/React.createElement(CourseViewBar, {
    sections: sections,
    courses: courses,
    view: courseView,
    onChange: setView,
    shown: sections.filter((s, i) => inView(i)).length,
    total: sections.length,
    hint: !canEdit ? "Click a class to see its details." : locked ? "Locked: click a class to see its details; classes cannot be changed until the schedule is unlocked." : "Click a class to see its details or change it."
  }), tab === "grid" && focus && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "no-print bg-rose-50 border border-rose-200 rounded-2xl px-4 py-3 text-sm text-rose-900 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
  }, /*#__PURE__*/React.createElement("p", {
    className: "flex items-start gap-2"
  }, /*#__PURE__*/React.createElement(IconAlert, {
    size: 17,
    className: "text-rose-600 shrink-0 mt-0.5"
  }), /*#__PURE__*/React.createElement("span", null, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, focus.text), " ", locked ? "The schedule is approved, so its classes are locked: press Unlock… in Schedule status first, then click a class outlined in red." : "Click a class outlined in red to move it to another time or room.")), /*#__PURE__*/React.createElement("button", {
    onClick: onBackToConflicts,
    className: "shrink-0 font-medium text-rose-800 underline hover:no-underline"
  }, "Back to Conflict Detection")), tab === "grid" && /*#__PURE__*/React.createElement("div", {
    className: "print-only"
  }, /*#__PURE__*/React.createElement("h1", {
    style: {
      fontSize: "18px",
      fontWeight: 700,
      margin: 0
    }
  }, printTitle), /*#__PURE__*/React.createElement("p", {
    style: {
      fontSize: "12px",
      color: "#475569",
      margin: "2px 0 8px"
    }
  }, printDetails)), tab === "grid" && printingGrid && /*#__PURE__*/React.createElement("div", {
    className: "print-only"
  }, /*#__PURE__*/React.createElement(WeeklyGridPrint, {
    grid: grid,
    roomById: roomById,
    movedSet: movedSet,
    movedLabel: movedLabel
  })), tab === "grid" && /*#__PURE__*/React.createElement("div", {
    className: "grid-wrap bg-white rounded-2xl shadow-sm border border-slate-100 overflow-x-auto" + (printingGrid ? " no-print" : "")
  }, /*#__PURE__*/React.createElement("table", {
    className: "grid-table w-full text-xs border-collapse"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    className: "px-2 py-3 border border-[#E8ECF2] border-t-0 border-b-[#D5DCE7] bg-[#F8FAFC] w-24 min-w-[96px] text-xs font-medium text-slate-500"
  }, "Time"), E.CALENDAR_DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d,
    colSpan: d === "Sun" ? 1 : dayLanes[d].length,
    className: "px-2 py-3 border border-[#E8ECF2] border-t-0 border-b-[#D5DCE7] bg-[#F8FAFC] text-[14px] " + (d === "Sun" ? "grid-sun font-medium text-slate-400" : "font-semibold text-[#0B1D4A]")
  }, d)))), /*#__PURE__*/React.createElement("tbody", null, edgeRow("h-2.5", false), rows.map((row, r) => /*#__PURE__*/React.createElement("tr", {
    key: row.minutes
  }, /*#__PURE__*/React.createElement("td", {
    className: "relative h-8 px-2 pt-2.5 pb-0 align-top whitespace-nowrap" + lineCls(row.first)
  }, /*#__PURE__*/React.createElement(GridTimeLabel, {
    label: row.label,
    strong: row.first
  }), row.first && /*#__PURE__*/React.createElement("span", {
    className: "block text-[11px] leading-[13px] font-medium text-slate-400"
  }, "P", row.period)), E.CALENDAR_DAYS.map(d => {
    // Sunday: one tall greyed cell spanning the whole day (no classes on Sunday).
    if (d === "Sun") {
      return r === 0 ? /*#__PURE__*/React.createElement("td", {
        key: d,
        rowSpan: rows.length,
        className: "grid-sun bg-slate-50 text-center text-slate-400 min-w-[70px] align-middle" + lineCls(true)
      }, "No classes") : null;
    }
    return dayLanes[d].map((lane, k) => {
      const cell = lane.find(c => c.start % E.HALVES === r);
      if (!cell) return lane.some(c => c.start % E.HALVES < r && r < c.start % E.HALVES + c.halves) ? null // covered by a card above
      : /*#__PURE__*/React.createElement("td", {
        key: d + k,
        className: "grid-day min-w-[120px]" + lineCls(row.first)
      }); // a free half hour
      return (
        /*#__PURE__*/
        // h-px lets the card use h-full, so it stretches from its start line to its end line (only a pixel
        // above and below).
        React.createElement("td", {
          key: d + k,
          rowSpan: Math.min(cell.halves, rows.length - r),
          className: "grid-day h-px px-1 py-px align-top min-w-[120px]" + lineCls(row.first)
        }, /*#__PURE__*/React.createElement("div", {
          className: "grid-period h-full flex"
        }, /*#__PURE__*/React.createElement("div", {
          "data-conflict": inConflict.has(cell.section.id) || undefined,
          onClick: () => setDetailsIndex(cell.index),
          className: classCardCls(cell.section, movedSet.has(cell.index), cell.roomId === E.ONLINE_ROOM_ID) + (inConflict.has(cell.section.id) ? " conflict" : "") + " grid-class flex-1 min-w-min cursor-pointer hover:brightness-95 transition"
        }, /*#__PURE__*/React.createElement(GridClassLines, {
          cell: cell,
          moved: inConflict.has(cell.section.id) ? "In conflict" : movedSet.has(cell.index) && movedLabel,
          roomById: roomById
        }))))
      );
    });
  }))), edgeRow("h-4", true)))), tab === "faculty" && seeWhole && /*#__PURE__*/React.createElement(FacultyWeek, {
    teacher: facultyById[activeFacultyId],
    facultyList: facultyList,
    department: department,
    onPick: id => setSelectedFacultyId(id),
    onGiveClasses: onGiveClasses,
    onOpen: i => setDetailsIndex(i),
    classes: result.genes.map((g, i) => ({
      index: i,
      section: sections[i],
      gene: g
    })).filter(c => c.section && c.gene.facultyId === activeFacultyId),
    roomById: roomById
  }), tab === "faculty" && !seeWhole && /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 p-6"
  }, onGiveClasses && facultyById[activeFacultyId] && /*#__PURE__*/React.createElement("button", {
    onClick: () => onGiveClasses(activeFacultyId),
    className: "no-print ml-2 inline-flex items-center gap-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg align-top"
  }, /*#__PURE__*/React.createElement(IconCalendarPlus, {
    size: 15
  }), " Give classes\u2026"), facultyById[activeFacultyId] && facultyById[activeFacultyId].shared && /*#__PURE__*/React.createElement("p", {
    className: "mt-3 text-xs text-slate-500"
  }, facultyById[activeFacultyId].name, " also teaches for other departments (", countOf(facultyById[activeFacultyId].unitsElsewhere, "hour"), "). Only the classes of ", department.name, " are shown."), /*#__PURE__*/React.createElement("div", {
    className: "mt-4 space-y-2"
  }, result.genes.map((g, i) => ({
    g,
    i,
    at: sections[i] ? Math.min(...E.meetingsOf(sections[i], g).map(m => m.start)) : Infinity
  })).filter(({
    g
  }) => g.facultyId === activeFacultyId).sort((a, b) => a.at - b.at).map(({
    g,
    i
  }) => {
    const sec = sections[i];
    return /*#__PURE__*/React.createElement("div", {
      key: i,
      onClick: () => setDetailsIndex(i),
      className: "flex items-center justify-between border border-slate-100 rounded-lg px-4 py-2.5 cursor-pointer hover:bg-slate-50 transition-colors"
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      className: "font-medium text-slate-900 text-sm"
    }, sec.subjectCode, " \u2014 ", sec.subjectName), /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-400"
    }, sec.sectionName, " \xB7 ", yearLabel(sec.yearLevel), " \xB7 ", roomLabel(g.roomId, roomById)), /*#__PURE__*/React.createElement(ClassCodes, {
      section: sec
    })), /*#__PURE__*/React.createElement("div", {
      className: "text-sm text-slate-500 text-right"
    }, E.timeText(sec, g) || "—"));
  }), result.genes.filter(g => g.facultyId === activeFacultyId).length === 0 && /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-400 text-center py-6"
  }, "No sections assigned to this faculty member in the current schedule.")))))));
}

// FacultyWeek: Class Schedules' Faculty / My Faculty tab (Super Admin, Dean, Program Chair): a teacher picker, then the
// teacher's week as a strip, Monday to Saturday, in the same cards as a teacher's My week (MyWeek); today is marked.
// Clicking a class opens its Class details (onOpen(index)). classes: [{ index, section, gene }]. A class not placed yet is
// listed under the strip.
function FacultyWeek({
  teacher,
  facultyList,
  department,
  onPick,
  onGiveClasses,
  onOpen,
  classes,
  roomById
}) {
  const today = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];
  const meetings = classes.flatMap(c => shownMeetings(c.section, c.gene).map(m => ({
    ...m,
    c
  })));
  const unplaced = classes.filter(c => !shownMeetings(c.section, c.gene).length);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "no-print bg-white rounded-2xl shadow-sm border border-slate-100 px-4 py-3 flex flex-wrap items-end gap-3"
  }, /*#__PURE__*/React.createElement("label", {
    className: "text-sm text-slate-600"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block text-xs font-medium mb-1"
  }, "Teacher"), /*#__PURE__*/React.createElement("select", {
    value: teacher ? teacher.id : "",
    onChange: e => onPick(Number(e.target.value)),
    className: "border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white min-w-[16rem] focus:outline-none focus:ring-2 focus:ring-amber-400"
  }, facultyList.map(f => /*#__PURE__*/React.createElement("option", {
    key: f.id,
    value: f.id
  }, f.name, f.shared ? " (shared)" : "")))), onGiveClasses && teacher && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onGiveClasses(teacher.id),
    className: "inline-flex items-center gap-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2.5 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconCalendarPlus, {
    size: 15
  }), " Give classes\u2026")), /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 p-4 space-y-3"
  }, teacher && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, teacher.name), " \xB7 ", countOf(classes.length, "class", "classes"), ", ", countOf(meetings.length, "meeting", "meetings"), " a week", teacher.shared && department && /*#__PURE__*/React.createElement("span", {
    className: "block text-xs text-slate-500 mt-1"
  }, teacher.name, " also teaches for other departments (", countOf(teacher.unitsElsewhere, "hour"), "). Only the classes of ", department.name, " are shown.")), classes.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-400 text-center py-8"
  }, "No sections assigned to this faculty member in the current schedule.") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
    className: "my-week grid grid-cols-1 sm:grid-cols-3 2xl:grid-cols-6 gap-2 sm:gap-2.5"
  }, E.DAYS.map(d => {
    const list = meetings.filter(m => m.at.day === d).sort((a, b) => a.start - b.start),
      isToday = d === today;
    return /*#__PURE__*/React.createElement("div", {
      key: d,
      className: "min-w-0 rounded-xl p-2.5 sm:min-h-[132px] " + (isToday ? "bg-[#FFFBEB] ring-1 ring-inset ring-[#F7E3A3]" : "bg-[#F6F8FB]")
    }, /*#__PURE__*/React.createElement("div", {
      className: "flex items-center justify-between gap-1.5 mx-0.5 mb-2 text-sm font-medium text-[#0B1D4A]"
    }, d, isToday && /*#__PURE__*/React.createElement("span", {
      className: "text-xs font-medium text-[#845400] bg-[#FDECB5] px-2 py-px rounded-full"
    }, "Today")), list.length === 0 ? /*#__PURE__*/React.createElement("div", {
      className: "text-[13px] text-slate-400 mx-0.5"
    }, "No classes") : /*#__PURE__*/React.createElement("div", {
      className: "space-y-2"
    }, list.map((m, k) => /*#__PURE__*/React.createElement("button", {
      key: k,
      type: "button",
      onClick: () => onOpen(m.c.index),
      title: "See this class's details",
      className: classCardCls(m.c.section, false, m.roomId === E.ONLINE_ROOM_ID) + " block w-full text-left cursor-pointer"
    }, /*#__PURE__*/React.createElement("div", {
      className: "cc-time"
    }, /*#__PURE__*/React.createElement(ClassTime, {
      time: m.at.time
    })), /*#__PURE__*/React.createElement("div", {
      className: "cc-code"
    }, /*#__PURE__*/React.createElement("span", {
      className: "whitespace-nowrap"
    }, m.c.section.subjectCode), " \xB7 ", /*#__PURE__*/React.createElement("span", {
      className: "whitespace-nowrap"
    }, m.c.section.sectionName)), /*#__PURE__*/React.createElement("div", {
      className: "cc-room"
    }, m.label && m.label + " · ", roomLabel(m.roomId, roomById))))));
  })), unplaced.length > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600"
  }, "Not scheduled yet: ", unplaced.map((c, k) => /*#__PURE__*/React.createElement(React.Fragment, {
    key: c.index
  }, k > 0 && ", ", /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onOpen(c.index),
    className: "font-medium text-[#0B1D4A] underline hover:no-underline"
  }, c.section.subjectCode, " \xB7 ", c.section.sectionName)))), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500"
  }, "Click a class to see its details."))));
}

// PrintDownloadModal ("Print or download…", Class Schedules): the page's printing and export choices, each explained in a
// line. A choice closes the pop-up first and acts a moment later, so the pop-up is never what prints.
// sectionsLabel: the section-timetables choice's name, or null when no course is chosen (then it is greyed).
function PrintDownloadModal({
  printLabel,
  sectionsLabel,
  hasCodes,
  printCodes,
  onPrintCodes,
  onPrint,
  onPrintSections,
  onCsv,
  onClose
}) {
  const act = fn => () => {
    onClose();
    setTimeout(fn, 0);
  };
  const choice = (Ic, title, text, onClick) => /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClick,
    disabled: !onClick,
    className: "w-full text-left flex gap-3 p-4 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-200"
  }, /*#__PURE__*/React.createElement(Ic, {
    size: 20,
    className: "text-[#0b1d4a] mt-0.5 shrink-0"
  }), /*#__PURE__*/React.createElement("span", null, /*#__PURE__*/React.createElement("span", {
    className: "block font-semibold text-slate-900 text-sm"
  }, title), /*#__PURE__*/React.createElement("span", {
    className: "block text-xs text-slate-500 mt-0.5"
  }, text)));
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Print or download",
    onClose: onClose
  }, /*#__PURE__*/React.createElement("div", {
    className: "space-y-3"
  }, choice(IconPrinter, printLabel, "What you see now. The weekly timetable prints on landscape paper; in the print window you can also save it as a PDF.", act(onPrint)), onPrintSections !== undefined && choice(IconPrinter, sectionsLabel || "Print a timetable for each section", sectionsLabel ? "One page per section, to hand to students." : "Choose a course above the timetable first.", sectionsLabel ? act(onPrintSections) : null), sectionsLabel && hasCodes && /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-600 pl-4"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "accent-amber-500",
    checked: printCodes,
    onChange: e => onPrintCodes(e.target.checked)
  }), "Include platform codes on the section timetables"), choice(IconDownload, "Download as a spreadsheet", "A CSV file that opens in Excel: one row per class meeting, for the classes shown.", act(onCsv))));
}

// CourseViewBar: above the Weekly Timetable, in one place, what is shown: the Course and Section choice, how many classes,
// the colour key and how to open a class (hint). Printing the sections' timetables is in Print or download.
function CourseViewBar({
  sections,
  courses,
  view,
  onChange,
  shown,
  total,
  hint
}) {
  const sectionList = view.course === "all" ? [] : sectionOptions(sections, view.course);
  const sel = "border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400";
  return /*#__PURE__*/React.createElement("div", {
    className: "no-print bg-white rounded-2xl shadow-sm border border-slate-100 px-4 py-3 space-y-2"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap items-center gap-3"
  }, courses.length > 0 && /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-600"
  }, "Course", /*#__PURE__*/React.createElement("select", {
    className: sel,
    value: view.course,
    onChange: e => onChange({
      course: e.target.value,
      section: "all"
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: "all"
  }, "All courses"), courses.map(c => /*#__PURE__*/React.createElement("option", {
    key: c,
    value: c
  }, c)))), view.course !== "all" && /*#__PURE__*/React.createElement("label", {
    className: "flex items-center gap-2 text-sm text-slate-600"
  }, "Section", /*#__PURE__*/React.createElement("select", {
    className: sel,
    value: view.section,
    onChange: e => onChange({
      course: view.course,
      section: e.target.value
    })
  }, /*#__PURE__*/React.createElement("option", {
    value: "all"
  }, "All sections"), sectionList.map(s => /*#__PURE__*/React.createElement("option", {
    key: s,
    value: s
  }, s)))), /*#__PURE__*/React.createElement("span", {
    className: "text-xs text-slate-500"
  }, "Showing ", /*#__PURE__*/React.createElement("b", {
    className: "text-slate-700"
  }, shown), " of ", countOf(total, "class", "classes")), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement("span", {
    className: "class-swatch online"
  }), "Online"), /*#__PURE__*/React.createElement("span", {
    className: "flex items-center gap-1.5 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement("span", {
    className: "class-swatch lab"
  }), "Laboratory")), /*#__PURE__*/React.createElement("p", {
    className: "flex items-center gap-2 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement(IconInfo, {
    size: 15,
    className: "text-slate-400 shrink-0"
  }), hint));
}

// HistoryWindow ("Schedule history", the Super Admin's, from Class Schedules; the Schedule History page until 2026-12-03):
// the saved versions (the newest 20, newest first): a pie of how they were made, and the list, to compare them and restore
// one. "Best" = highest fitness, "Current" = the one in use. Restore makes an older one current (not while it is locked).
const historyKind = h => gaveClasses(h) ? "Gave classes" : h.kind === "update" ? "Update" : "Full generation";
function HistoryWindow({
  history,
  currentId,
  onRestore,
  lockedWhy,
  onClose
}) {
  const count = kind => history.filter(h => historyKind(h) === kind).length;
  const best = history.length ? history.reduce((a, b) => b.fitness > a.fitness ? b : a) : null;
  const now = new Date();
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Schedule history",
    onClose: onClose,
    wide: "table"
  }, history.length === 0 ? /*#__PURE__*/React.createElement("div", {
    className: "text-center py-8"
  }, /*#__PURE__*/React.createElement(IconHistory, {
    size: 40,
    className: "mx-auto text-slate-300 mb-4"
  }), /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 mb-2"
  }, "No schedule versions yet"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500"
  }, "Every time you generate or update the schedule, a version is saved here so you can compare and restore earlier ones.")) : /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h4", {
    className: "font-semibold text-slate-900 text-sm mb-1"
  }, "How the saved versions were made"), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mb-3"
  }, "A full generation builds the whole timetable; an update moves only the classes a change is about; giving classes places a new teacher's."), /*#__PURE__*/React.createElement(PieChart, {
    title: "How the saved versions were made",
    slices: [{
      label: "Full generation",
      value: count("Full generation"),
      color: "#1e3a8a"
    }, {
      label: "Update",
      value: count("Update"),
      color: "#b7791f"
    }, {
      label: "Gave classes",
      value: count("Gave classes"),
      color: "#047857"
    }]
  })), /*#__PURE__*/React.createElement(LockedNote, {
    why: lockedWhy
  }), /*#__PURE__*/React.createElement(TableShell, {
    title: "Saved versions (" + history.length + ")",
    onExport: () => downloadCSV("schedule_history.csv", ["Version", "Type", "Generated", "Feasible", "Conflicts", "Fitness", "Generations", "Approval"], history.slice().reverse().map((h, i) => ["v" + (i + 1), gaveClasses(h) ? "Gave classes" : h.kind === "update" ? "Update" : "Full", new Date(h.generatedAt).toLocaleString(), h.feasible ? "Yes" : "No", h.violations.total, h.fitness.toFixed(1), h.convergence.length, h.approvalStatus || "Pending Review"]))
  }, /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-slate-400 text-xs border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("th", {
    className: "pl-6 pr-3 py-3 font-medium"
  }, "Version"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Type"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Generated"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Conflicts"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Fitness"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-3 font-medium"
  }, "Generations"), /*#__PURE__*/React.createElement("th", {
    className: "pl-3 pr-6 py-3 font-medium"
  }))), /*#__PURE__*/React.createElement("tbody", null, history.map((h, idx) => {
    const versionNum = history.length - idx;
    const isCurrent = h.id === currentId;
    return /*#__PURE__*/React.createElement("tr", {
      key: h.id,
      className: "border-b border-slate-50 " + (isCurrent ? "bg-amber-50/70" : "hover:bg-slate-50/50")
    }, /*#__PURE__*/React.createElement("td", {
      className: "pl-6 pr-3 py-3 font-medium text-slate-900 whitespace-nowrap"
    }, "v", versionNum, best && h.id === best.id && /*#__PURE__*/React.createElement("span", {
      className: "ml-2 text-[11px] font-semibold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-full"
    }, "Best"), isCurrent && /*#__PURE__*/React.createElement("span", {
      className: "ml-2 text-[11px] font-semibold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full"
    }, "Current")), /*#__PURE__*/React.createElement("td", {
      className: "px-3 py-3 text-slate-500 whitespace-nowrap"
    }, gaveClasses(h) ? "Gave classes (" + h.updateSummary.moved + ")" : h.kind === "update" ? "Update (" + (h.updateSummary ? h.updateSummary.moved : 0) + " moved)" : "Full"), /*#__PURE__*/React.createElement("td", {
      className: "px-3 py-3 text-slate-500 whitespace-nowrap"
    }, /*#__PURE__*/React.createElement("time", {
      dateTime: h.generatedAt,
      title: new Date(h.generatedAt).toLocaleString()
    }, E.shortWhen(h.generatedAt, now))), /*#__PURE__*/React.createElement("td", {
      className: "px-3 py-3"
    }, /*#__PURE__*/React.createElement("span", {
      className: "text-xs font-semibold px-2 py-1 rounded-full " + (h.violations.total > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")
    }, h.violations.total)), /*#__PURE__*/React.createElement("td", {
      className: "px-3 py-3 text-slate-500 tabular-nums"
    }, h.fitness.toFixed(1)), /*#__PURE__*/React.createElement("td", {
      className: "px-3 py-3 text-slate-500 tabular-nums"
    }, h.convergence.length), /*#__PURE__*/React.createElement("td", {
      className: "pl-3 pr-6 py-3 text-right"
    }, !isCurrent && /*#__PURE__*/React.createElement("button", {
      onClick: () => onRestore(h),
      disabled: !!lockedWhy,
      title: lockedWhy || undefined,
      className: "text-xs font-medium text-blue-800 hover:underline disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
    }, "Restore")));
  })))))));
}

// PieChart: parts of a whole as a pie, with a legend giving each part's number and share. slices: [{ label, value, color }]
// (empty ones are left out). For a screen reader the picture is one image whose label names every part.
// stacked: the pie above its key, whatever the screen width (a narrow card).
function PieChart({
  slices,
  title,
  stacked
}) {
  const parts = slices.filter(x => x.value > 0),
    total = parts.reduce((a, x) => a + x.value, 0),
    r = 60,
    c = 70;
  let angle = -Math.PI / 2;
  const at = a => (c + r * Math.cos(a)).toFixed(2) + " " + (c + r * Math.sin(a)).toFixed(2);
  const shapes = parts.map(x => {
    if (parts.length === 1) return /*#__PURE__*/React.createElement("circle", {
      key: x.label,
      cx: c,
      cy: c,
      r: r,
      fill: x.color
    });
    const from = angle,
      to = angle + 2 * Math.PI * x.value / total;
    angle = to;
    return /*#__PURE__*/React.createElement("path", {
      key: x.label,
      d: "M" + c + " " + c + " L" + at(from) + " A" + r + " " + r + " 0 " + (to - from > Math.PI ? 1 : 0) + " 1 " + at(to) + " Z",
      fill: x.color,
      stroke: "#fff",
      strokeWidth: "2"
    });
  });
  return /*#__PURE__*/React.createElement("div", {
    className: stacked ? "flex flex-col items-center gap-3" : "flex flex-col sm:flex-row items-center gap-5"
  }, /*#__PURE__*/React.createElement("svg", {
    viewBox: "0 0 140 140",
    className: "w-36 h-36 shrink-0",
    role: "img",
    "aria-label": title + ": " + parts.map(x => x.label + ": " + x.value).join(", ")
  }, shapes), /*#__PURE__*/React.createElement("ul", {
    className: "space-y-1.5 text-sm"
  }, parts.map(x => /*#__PURE__*/React.createElement("li", {
    key: x.label,
    className: "flex items-center gap-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "w-3 h-3 rounded-sm shrink-0",
    style: {
      background: x.color
    },
    "aria-hidden": "true"
  }), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-800"
  }, x.label), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-500"
  }, x.value, " (", Math.round(100 * x.value / total), "%)")))));
}

// conflictText(e, t): one conflict of E.listConflicts in plain words: the classes, the teacher, the room and the time.
// t: { sections, facultyById, roomById, timeSlots }. A teacher or room deleted since is "a removed teacher" / "a removed room".
function conflictText(e, t) {
  const sec = t.sections[e.indices[0]],
    cls = E.andList(e.indices.map(i => nameOfClass(t.sections[i])));
  const fac = t.facultyById[e.facultyId],
    who = fac ? fac.name : "a removed teacher";
  const room = (t.roomById[e.roomId] || {
      name: "a removed room"
    }).name,
    at = E.timeOf(e.start || 0, e.halves || 0).label;
  const same = " at the same time (" + at + ").";
  const text = {
    facultyConflicts: () => who + " teaches " + cls + same,
    roomConflicts: () => room + " holds " + cls + same,
    sectionConflicts: () => "Section " + sec.sectionName + " has " + E.andList(e.indices.map(i => t.sections[i].subjectCode)) + same,
    unqualified: () => who + " teaches " + cls + " without the " + sec.requiredSpecialization + " specialization.",
    unavailable: () => e.why === "late" ? cls + " does not fit the day: it would end after 8:30 PM." : e.outside ? who + "'s teaching time is " + describeTeachingTime(fac.teachingTimes) + ", but " + cls + " is at " + at + "." : who + (e.why === "elsewhere" ? " teaches for another department at " : " is unavailable at ") + at + ", but teaches " + cls + " then.",
    roomTypeMismatch: () => E.isOnline(sec) ? cls + " is an online class but is given " + room + "." : cls + " needs a laboratory but " + (e.roomId === E.ONLINE_ROOM_ID ? "has no room (online)." : "is given " + room + "."),
    capacityViol: () => cls + " has " + sec.enrolledStudents + " students, but " + room + " seats " + t.roomById[e.roomId].capacity + ".",
    fixedSlot: () => cls + " is fixed at " + E.timeOf(E.startOfPeriod(sec.fixedSlotId), e.halves).label + " but is scheduled at " + at + ".",
    overloaded: () => who + " is " + countOf(e.hours, "hour") + " over their maximum of " + fac.maxUnits + " a week: " + cls + (e.indices.length === 1 ? " needs" : " need") + " another teacher."
  }[e.rule]();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ConflictsPage: the hard-constraint report from countViolations(), one row per rule, with a plain-language description,
// and for the Super Admin each conflict in words (conflictText), two at a time under each rule (Paged), so a rule with many
// does not make a long list. Clicking one opens the Weekly Timetable with its classes outlined in red, to be moved by hand
// (onShowConflict). There is no update button here on purpose: Class Schedules has it.
// department: a Dean's or Program Chair's, whose classes are the only ones counted. Other departments' classes count as far as they
// hold a teacher or a laboratory one of these needs. They see the counts only.
function ConflictsPage({
  result,
  sections,
  faculty,
  rooms,
  timeSlots,
  onGenerate,
  generating,
  canGenerate,
  onOpenSetup,
  department,
  onShowConflict
}) {
  const [ruleOpen, setRuleOpen] = useState(null); // the rule whose conflicts are open in a pop-up
  if (!result) {
    return /*#__PURE__*/React.createElement("div", {
      className: "bg-white rounded-2xl p-12 shadow-sm border border-slate-100 text-center"
    }, /*#__PURE__*/React.createElement(IconAlert, {
      size: 40,
      className: "mx-auto text-slate-300 mb-4"
    }), /*#__PURE__*/React.createElement("h3", {
      className: "font-semibold text-slate-900 mb-2"
    }, "No schedule to check yet"), department ? /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500"
    }, "A Super Admin generates the timetable for the whole school first.") : canGenerate ? /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500 mb-5"
    }, "Generate a schedule first, then this page will show a full conflict breakdown."), /*#__PURE__*/React.createElement("button", {
      onClick: onGenerate,
      disabled: generating,
      className: "bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-medium text-sm px-5 py-2.5 rounded-lg disabled:opacity-60"
    }, generating ? "Generating..." : "Generate Schedule")) : /*#__PURE__*/React.createElement(NeedsWorkbookNote, {
      onOpenSetup: onOpenSetup
    }));
  }
  const v = result.violations;
  const rows = [["facultyConflicts", "Faculty double-booking", "A faculty member assigned to two classes at the same time"], ["roomConflicts", "Room double-booking", department ? "A room assigned to two classes at the same time, also to one of another department" : "A room assigned to two classes at the same time"], ["sectionConflicts", "Section double-booking", "One section (the same students) given two classes at the same time"], ["unqualified", "Unqualified assignment", "Faculty assigned to a subject outside their specialization"], ["unavailable", "Faculty unavailable", "Faculty scheduled during a declared unavailable time slot, or outside their teaching time" + (department ? ", or while they teach for another department" : "")], ["roomTypeMismatch", "Room type mismatch", "A laboratory class without a lab room, or an online class given a room"], ["fixedSlot", "Fixed time not respected", "A subject with a fixed day/period is scheduled at a different time"], ["capacityViol", "Room capacity exceeded", "Enrolled students exceed the assigned room's capacity"], ["overloaded", "Over the maximum hours", "A teacher given more hours a week than their employment status allows (" + E.EMPLOYMENT_STATUSES.map(x => x + " " + E.MAX_HOURS[x]).join(", ") + ")"], ["unplaceable", "Cannot be scheduled", "No qualified teacher for the subject, no laboratory big enough for the class, or a meeting that does not fit the day, so no schedule can place it"]];
  // Each conflict in words, under its rule (not "Cannot be scheduled": its own box below says what to change).
  const tables = {
    sections,
    facultyById: Object.fromEntries(faculty.map(f => [f.id, f])),
    roomById: Object.fromEntries(rooms.map(r => [r.id, r]))
  };
  const listed = {};
  if (!department) E.listConflicts(faculty, rooms, sections, timeSlots, result.genes.slice(0, sections.length)).forEach(e => {
    if (e.rule !== "unplaceable") (listed[e.rule] = listed[e.rule] || []).push({
      text: conflictText(e, tables),
      ids: e.indices.map(i => sections[i].id)
    });
  });
  // Which subjects cannot be placed, and why, so the user knows what to change.
  const impossible = (sections || []).map((s, i) => ({
    s,
    g: result.genes[i]
  })).filter(({
    s,
    g
  }) => s && (!g || g.facultyId === -1) && !E.canBePlaced(faculty, rooms, s)).map(({
    s
  }) => ({
    s,
    why: E.qualifiedFaculty(faculty, s).length === 0 ? "No teacher has the " + s.requiredSpecialization + " specialization. Add one in Faculty, or change the subject's required specialization." : "No laboratory seats " + s.enrolledStudents + " students. " + (department ? "Ask a Super Admin for a larger lab" : "Add a larger lab in Rooms") + ", split the section, or make it an online class."
  }));
  // Classes waiting because no teacher who could teach them has room for them within their maximum hours (not for a department: its shared
  // teachers' hours elsewhere count too).
  const noRoom = department ? [] : E.noRoomFor(faculty, sections, result.genes.slice(0, sections.length)).map(i => sections[i]);
  const broken = rows.filter(([key]) => (v[key] || 0) > 0).length;
  const open = ruleOpen && listed[ruleOpen] && rows.find(r => r[0] === ruleOpen);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Conflict Detection",
    sub: department ? countOf(sections.length, "class", "classes") + " of " + department.name + ", checked against " + rows.length + " rules." : "The whole schedule, checked against " + rows.length + " rules after " + result.convergence.length + " generations of optimization."
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-3 rounded-2xl px-5 py-4 border " + (result.feasible ? "bg-emerald-50 border-emerald-100" : "bg-rose-50 border-rose-100")
  }, result.feasible ? /*#__PURE__*/React.createElement(IconCheckCircle, {
    size: 22,
    className: "text-emerald-700 shrink-0"
  }) : /*#__PURE__*/React.createElement(IconAlert, {
    size: 22,
    className: "text-rose-700 shrink-0"
  }), /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-700"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-semibold text-slate-900"
  }, result.feasible ? "No conflicts detected." : countOf(v.total, "conflict") + " in " + countOf(broken, "rule") + "."), !result.feasible && !department && " Click a red rule to see its conflicts; each one opens on the Weekly Timetable, where you can move the class.")), impossible.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl p-5 shadow-sm border border-rose-100"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 mb-1"
  }, "Subjects that cannot be scheduled"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mb-3"
  }, "Regenerating or updating cannot fix these. Change the data as suggested, then press ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, "Update affected classes"), E.isLocked(result) || department ? "" : /*#__PURE__*/React.createElement(React.Fragment, null, " or ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, "Full Regenerate")), " on Class Schedules."), /*#__PURE__*/React.createElement("ul", {
    className: "space-y-2"
  }, impossible.map(({
    s,
    why
  }) => /*#__PURE__*/React.createElement("li", {
    key: s.id,
    className: "text-sm bg-rose-50 rounded-lg px-3 py-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, s.subjectCode, " \xB7 ", s.sectionName), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-600"
  }, " \u2014 ", why))))), noRoom.length > 0 && /*#__PURE__*/React.createElement("div", {
    className: "bg-white rounded-2xl p-5 shadow-sm border border-orange-100"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 mb-1"
  }, "Classes waiting for a teacher with room"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mb-3"
  }, "No teacher who can teach these has room for them within their maximum hours a week (", E.EMPLOYMENT_STATUSES.map(x => x + " " + E.MAX_HOURS[x]).join(", "), "). Add a teacher with the subject area, or make a Part-time teacher Full-time, then press ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, "Update affected classes"), " on Class Schedules."), /*#__PURE__*/React.createElement("ul", {
    className: "space-y-2"
  }, noRoom.map(s => /*#__PURE__*/React.createElement("li", {
    key: s.id,
    className: "text-sm bg-orange-50 rounded-lg px-3 py-2"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-900"
  }, s.subjectCode, " \xB7 ", s.sectionName), /*#__PURE__*/React.createElement("span", {
    className: "text-slate-600"
  }, " \u2014 ", s.requiredSpecialization, ", ", countOf(E.hoursOf(s), "hour"), " a week"))))), /*#__PURE__*/React.createElement("section", {
    "aria-label": "Rules",
    className: "bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden divide-y divide-[#EEF1F6]"
  }, rows.map(([key, name, desc]) => {
    const count = v[key] || 0,
      opens = count > 0 && !!listed[key];
    const inner = /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement(IconChip, {
      icon: count > 0 ? IconAlert : IconCheck,
      tone: count > 0 ? "bad" : "ok"
    }), /*#__PURE__*/React.createElement("span", {
      className: "flex-1 min-w-0"
    }, /*#__PURE__*/React.createElement("span", {
      className: "block font-semibold text-[#0B1D4A]"
    }, name), /*#__PURE__*/React.createElement("span", {
      className: "block text-[13px] text-slate-500"
    }, desc)), /*#__PURE__*/React.createElement("span", {
      className: "shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full " + (count > 0 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")
    }, count > 0 ? countOf(count, "conflict") : "None"), opens && /*#__PURE__*/React.createElement(IconChevronDown, {
      size: 16,
      className: "text-slate-400 shrink-0 -rotate-90"
    }));
    return opens ? /*#__PURE__*/React.createElement("button", {
      key: key,
      type: "button",
      onClick: () => setRuleOpen(key),
      "aria-haspopup": "dialog",
      className: "w-full text-left flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
    }, inner) : /*#__PURE__*/React.createElement("div", {
      key: key,
      className: "flex items-center gap-3 px-5 py-3.5"
    }, inner);
  })), open && /*#__PURE__*/React.createElement(Modal, {
    title: open[1] + " (" + listed[open[0]].length + ")",
    wide: true,
    onClose: () => setRuleOpen(null)
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 -mt-2 mb-3"
  }, open[2], ". Press one to see it on the Weekly Timetable and move the class."), /*#__PURE__*/React.createElement(Paged, {
    items: listed[open[0]],
    per: 8,
    label: "Pages of " + open[1].toLowerCase()
  }, shown => /*#__PURE__*/React.createElement("ul", {
    className: "space-y-1.5 text-sm text-slate-800"
  }, shown.map((c, k) => /*#__PURE__*/React.createElement("li", {
    key: k
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => {
      setRuleOpen(null);
      onShowConflict(c);
    },
    className: "w-full text-left bg-rose-50 hover:bg-rose-100 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-rose-500"
  }, c.text, " ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-rose-800 underline whitespace-nowrap"
  }, "Show on the grid"))))))));
}

// ReportCard: a titled card with its own CSV export button (used for each report).
function ReportCard({
  title,
  subtitle,
  onExport,
  children
}) {
  return /*#__PURE__*/React.createElement("div", {
    className: "print-area bg-white rounded-2xl p-6 shadow-sm border border-slate-100"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-start justify-between gap-3 mb-4"
  }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900"
  }, title), subtitle && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-400 mt-0.5"
  }, subtitle)), onExport && /*#__PURE__*/React.createElement("button", {
    onClick: onExport,
    className: "no-print shrink-0 flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium px-2.5 py-1.5 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconDownload, {
    size: 13
  }), " CSV")), children);
}

// roomHalves(sections, genes) -> { "roomId-Mon": half hours used, roomId: half hours used a week }: lab meetings only.
function roomHalves(sections, genes) {
  const used = {};
  genes.forEach((g, i) => (sections[i] ? E.meetingsOf(sections[i], g) : []).forEach(m => {
    if (m.roomId === E.ONLINE_ROOM_ID) return;
    const key = m.roomId + "-" + E.DAYS[Math.floor(m.start / E.HALVES)];
    used[key] = (used[key] || 0) + m.halves;
    used[m.roomId] = (used[m.roomId] || 0) + m.halves;
  }));
  return used;
}

// RoomHeatmap: a room × day grid. Each cell shows the hours that room is used on that day; darker blue = busier.
function RoomHeatmap({
  rooms,
  sections,
  result
}) {
  const usage = roomHalves(sections, result.genes);
  const max = E.HALVES; // counted in half hours, shown as hours
  const shade = n => {
    if (!n) return "#f1f5f9";
    const t = n / max;
    if (t <= 0.25) return "#dbeafe";
    if (t <= 0.5) return "#93c5fd";
    if (t <= 0.75) return "#2563eb";
    return "#1e3a8a";
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "text-xs border-collapse"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", null, /*#__PURE__*/React.createElement("th", {
    className: "p-2 text-left text-slate-400 font-medium"
  }, "Room"), E.DAYS.map(d => /*#__PURE__*/React.createElement("th", {
    key: d,
    className: "p-2 text-slate-400 font-medium"
  }, d)))), /*#__PURE__*/React.createElement("tbody", null, rooms.map(r => /*#__PURE__*/React.createElement("tr", {
    key: r.id
  }, /*#__PURE__*/React.createElement("td", {
    className: "p-2 text-slate-700 font-medium whitespace-nowrap"
  }, r.name), E.DAYS.map(d => {
    const n = usage[r.id + "-" + d] || 0;
    return /*#__PURE__*/React.createElement("td", {
      key: d,
      className: "p-1"
    }, /*#__PURE__*/React.createElement("div", {
      title: n / 2 + " of " + max / 2 + " hours used",
      className: "w-12 h-8 rounded flex items-center justify-center font-semibold",
      style: {
        background: shade(n),
        color: n / max > 0.5 ? "white" : "#334155"
      }
    }, n / 2));
  }))))), /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2 mt-3 text-xs text-slate-500"
  }, /*#__PURE__*/React.createElement("span", null, "Hours used per day (max ", max / 2, "):"), [0, 3, 9, 14, 21].map(n => /*#__PURE__*/React.createElement("span", {
    key: n,
    className: "w-5 h-3 rounded inline-block",
    style: {
      background: shade(n)
    }
  })), /*#__PURE__*/React.createElement("span", null, "low \u2192 high")));
}

// ReportsPage: the four reports named in the thesis (Faculty Teaching Load,
// Room Utilization + heatmap, Department Summary, Conflict Report), each
// exportable to CSV, plus "Print All Reports" for a PDF.
// department: a Dean's or Program Chair's: the reports are of their department only.
const REPORT_TABS = [["load", "Teaching load"], ["rooms", "Room use"], ["areas", "Subject area summary"], ["conflicts", "Conflicts"]];
function ReportsPage({
  faculty,
  rooms,
  sections,
  result,
  department
}) {
  const [tab, setTab] = useState("load");
  if (!result) {
    return /*#__PURE__*/React.createElement("div", {
      className: "bg-white rounded-2xl p-12 shadow-sm border border-slate-100 text-center text-slate-400"
    }, department ? "Reports appear here once a Super Admin has generated the timetable." : "Generate a schedule to see analytics and reports here.");
  }
  const workloadData = faculty.map(f => ({
    label: f.name,
    value: assignedUnits(f, sections, result)
  }));
  const used = roomHalves(sections, result.genes),
    weekHalves = E.DAYS.length * E.HALVES;
  const sessions = id => result.genes.filter((g, i) => g.roomId === id && sections[i] && E.meetingsOf(sections[i], g).some(m => m.roomId === id)).length;
  const roomData = rooms.map(r => ({
    label: r.name,
    value: (used[r.id] || 0) / 2
  }));
  const conflictRows = [["Faculty double-booking", result.violations.facultyConflicts], ["Room double-booking", result.violations.roomConflicts], ["Section double-booking", result.violations.sectionConflicts || 0], ["Unqualified assignment", result.violations.unqualified], ["Faculty unavailable", result.violations.unavailable], ["Room type mismatch", result.violations.roomTypeMismatch], ["Fixed time not respected", result.violations.fixedSlot || 0], ["Room capacity exceeded", result.violations.capacityViol], ["Cannot be scheduled (no qualified teacher, no big-enough lab, or a meeting too long for the day)", result.violations.unplaceable || 0], ["Over the maximum hours (teachers)", result.violations.overloaded || 0], ["Unscheduled (manually removed)", result.violations.unscheduled || 0], ["Waiting to be placed (new subjects, or no teacher with room)", waitingCount(result, sections)]];
  const allSpecs = subjectAreasOf(faculty, sections);
  const deptRows = allSpecs.map(spec => {
    const st = computeDepartmentStats(spec, faculty, sections, result);
    return [spec, st.deptFaculty.length, st.deptSections.length, st.loadPct + "%", st.overloads, st.conflicts];
  });
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: department ? "Reports of " + department.name : "Reports",
    sub: "Every report from the current schedule, one at a time. Printing prints all four."
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => window.print(),
    className: "flex items-center gap-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium px-3 py-2 rounded-lg"
  }, /*#__PURE__*/React.createElement(IconPrinter, {
    size: 15
  }), " Print or save as PDF")), /*#__PURE__*/React.createElement("div", {
    role: "tablist",
    "aria-label": "Reports",
    className: "no-print grid grid-cols-2 sm:flex gap-2"
  }, REPORT_TABS.map(([key, label]) => /*#__PURE__*/React.createElement("button", {
    key: key,
    role: "tab",
    "aria-selected": tab === key,
    onClick: () => setTab(key),
    className: "text-sm font-medium px-4 py-2 rounded-lg whitespace-nowrap " + (tab === key ? "bg-[#0b1d4a] text-white" : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50")
  }, key === "areas" && !department ? "Department summary" : label))), /*#__PURE__*/React.createElement("div", {
    className: tab === "load" ? "" : "hidden print:block"
  }, /*#__PURE__*/React.createElement(ReportCard, {
    title: "Faculty Teaching Load Report",
    subtitle: "Assigned teaching hours a week per faculty member in the current schedule (a Laboratory unit counts 3 hours)" + (department && faculty.some(f => f.shared) ? " (a shared teacher's hours for other departments included)" : ""),
    onExport: () => downloadCSV("faculty_teaching_load_report.csv", ["Faculty", "Employment Status", "Assigned Hours", "Max Hours", "Load %", "Status"], faculty.map(f => {
      const st = loadStatusFor(f, sections, result, faculty);
      return [f.name, f.employmentStatus || "", st.assigned, f.maxUnits, st.pct + "%", st.label];
    }))
  }, /*#__PURE__*/React.createElement(BarChart, {
    data: workloadData,
    colorFn: () => "#1e3a8a"
  }))), /*#__PURE__*/React.createElement("div", {
    className: tab === "rooms" ? "" : "hidden print:block"
  }, /*#__PURE__*/React.createElement(ReportCard, {
    title: "Room Utilization Report",
    subtitle: (department ? "Hours " + department.name + " uses each room a week" : "Hours each room is used a week") + " (out of " + weekHalves / 2 + " hours)",
    onExport: () => downloadCSV("room_utilization_report.csv", ["Room", "Type", "Capacity", "Sessions", "Hours", "Utilization %"], rooms.map(r => [r.name, r.type, r.capacity, sessions(r.id), (used[r.id] || 0) / 2, Math.round((used[r.id] || 0) / weekHalves * 100) + "%"]))
  }, /*#__PURE__*/React.createElement(BarChart, {
    data: roomData,
    colorFn: () => "#b7791f"
  }), /*#__PURE__*/React.createElement("div", {
    className: "mt-5"
  }, /*#__PURE__*/React.createElement("h4", {
    className: "text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2"
  }, "Utilization Heatmap (room \xD7 day)"), /*#__PURE__*/React.createElement(RoomHeatmap, {
    rooms: rooms,
    sections: sections,
    result: result
  })))), /*#__PURE__*/React.createElement("div", {
    className: tab === "areas" ? "" : "hidden print:block"
  }, /*#__PURE__*/React.createElement(ReportCard, {
    title: department ? "Subject Area Summary" : "Department Summary",
    subtitle: "Teaching load, overloads, and conflicts per specialization area",
    onExport: () => downloadCSV("department_summary.csv", ["Specialization", "Faculty", "Sections", "Teaching Load", "Overloads", "Conflicts"], deptRows)
  }, /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto"
  }, /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-slate-400 text-xs border-b border-slate-100"
  }, ["Specialization", "Faculty", "Sections", "Teaching Load", "Overloads", "Conflicts"].map(h => /*#__PURE__*/React.createElement("th", {
    key: h,
    className: "px-3 py-2 font-medium"
  }, h)))), /*#__PURE__*/React.createElement("tbody", null, deptRows.map(r => /*#__PURE__*/React.createElement("tr", {
    key: r[0],
    className: "border-b border-slate-50"
  }, r.map((c, i) => /*#__PURE__*/React.createElement("td", {
    key: i,
    className: "px-3 py-2 " + (i === 0 ? "font-medium text-slate-900" : "text-slate-500")
  }, c))))))))), /*#__PURE__*/React.createElement("div", {
    className: tab === "conflicts" ? "" : "hidden print:block"
  }, /*#__PURE__*/React.createElement(ReportCard, {
    title: "Conflict Report",
    subtitle: "Hard-constraint check across the current schedule" + (department ? " of " + department.name : ""),
    onExport: () => downloadCSV("conflict_report.csv", ["Constraint", "Count"], conflictRows)
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-sm text-slate-600 mb-3"
  }, "Total hard-constraint violations: ", /*#__PURE__*/React.createElement("span", {
    className: "font-semibold " + (result.violations.total ? "text-rose-700" : "text-emerald-700")
  }, result.violations.total), " ", "\xB7 Approval: ", /*#__PURE__*/React.createElement("span", {
    className: "font-semibold"
  }, result.approvalStatus || "Pending Review")), /*#__PURE__*/React.createElement("table", {
    className: "w-full text-sm"
  }, /*#__PURE__*/React.createElement("thead", null, /*#__PURE__*/React.createElement("tr", {
    className: "text-left text-slate-400 text-xs border-b border-slate-100"
  }, /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-2 font-medium"
  }, "Rule"), /*#__PURE__*/React.createElement("th", {
    className: "px-3 py-2 font-medium text-right"
  }, "Count"))), /*#__PURE__*/React.createElement("tbody", null, conflictRows.map(([label, n]) => /*#__PURE__*/React.createElement("tr", {
    key: label,
    className: "border-b border-slate-50"
  }, /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2 " + (n ? "text-slate-900" : "text-slate-400")
  }, label), /*#__PURE__*/React.createElement("td", {
    className: "px-3 py-2 text-right tabular-nums"
  }, n ? /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-semibold px-2 py-0.5 rounded-full text-rose-700 bg-rose-50"
  }, n) : /*#__PURE__*/React.createElement("span", {
    className: "text-slate-400"
  }, "0")))))))));
}

// UploadIssueList: one list of the upload check (errors, warnings or notes), grouped by sheet,
// each item prefixed with "Row N, Column:" so the user can find it in Excel. At most 50 are shown.
const ISSUE_LIMIT = 50;
function UploadIssueList({
  title,
  items,
  tone,
  open
}) {
  if (!items.length) return null;
  const shown = items.slice(0, ISSUE_LIMIT);
  const groups = [];
  shown.forEach(it => {
    const name = it.sheet || "Whole file";
    let g = groups.find(x => x.name === name);
    if (!g) {
      g = {
        name,
        items: []
      };
      groups.push(g);
    }
    g.items.push(it);
  });
  const colors = {
    error: "border-rose-200 bg-rose-50 text-rose-900",
    warning: "border-orange-200 bg-orange-50 text-orange-900",
    note: "border-slate-200 bg-slate-50 text-slate-700"
  };
  const where = it => it.row ? "Row " + it.row + (it.column ? ", " + it.column : "") + ": " : it.column ? it.column + ": " : "";
  return /*#__PURE__*/React.createElement("details", {
    open: open,
    className: "rounded-lg border px-3 py-2 text-sm " + colors[tone]
  }, /*#__PURE__*/React.createElement("summary", {
    className: "cursor-pointer font-medium"
  }, title, " (", items.length, ")"), /*#__PURE__*/React.createElement("div", {
    className: "mt-2 space-y-2"
  }, groups.map(g => /*#__PURE__*/React.createElement("div", {
    key: g.name
  }, /*#__PURE__*/React.createElement("div", {
    className: "text-xs font-semibold uppercase tracking-wide opacity-70"
  }, g.name), /*#__PURE__*/React.createElement("ul", {
    className: "list-disc pl-5 space-y-0.5"
  }, g.items.map((it, i) => /*#__PURE__*/React.createElement("li", {
    key: i
  }, where(it), it.message))))), items.length > ISSUE_LIMIT && /*#__PURE__*/React.createElement("div", {
    className: "text-xs opacity-80"
  }, "+ ", items.length - ISSUE_LIMIT, " more")));
}

// BackupPasswordForm: the password a backup is locked with, typed twice (Settings → Download
// backup, and "Download a backup first" before replacing data). `onDownload(password)` returns
// { ok, message }; a failure is shown here.
function BackupPasswordForm({
  onDownload,
  onCancel
}) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const err = SA.checkPassword(password, "") || (password !== again ? "The two passwords do not match." : "");
    if (err) {
      setError(err);
      return;
    }
    setBusy(true);
    setError("");
    const r = await onDownload(password);
    setBusy(false);
    if (!r.ok) setError(r.message);
  }
  return /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 mb-3 leading-relaxed"
  }, "A backup holds personal information about your teachers, so it is locked with a password. You need the password to restore it.", " ", /*#__PURE__*/React.createElement("strong", null, "It cannot be recovered if forgotten"), ", so keep it somewhere other than the file (not on the same USB drive)."), /*#__PURE__*/React.createElement(Field, {
    label: "Backup password (at least 8 characters)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Type it again"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: again,
    onChange: e => setAgain(e.target.value),
    autoComplete: "new-password"
  })), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onCancel,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
  }, busy ? "Locking…" : "Download protected backup")));
}

// RestorePasswordModal: asks for the password of a password-protected backup before restoring it.
// `onOpen(password)` returns the restore result; { needsPassword } means the password was wrong.
function RestorePasswordModal({
  fileName,
  onOpen,
  onClose
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Type the backup's password.");
      return;
    }
    setBusy(true);
    setError("");
    const r = await onOpen(password);
    setBusy(false);
    if (r && r.needsPassword) {
      setError(r.message || "Wrong password, or the file has been changed. Nothing was changed.");
      setPassword("");
    }
  }
  return /*#__PURE__*/React.createElement(Modal, {
    title: "Open a password-protected backup",
    onClose: onClose
  }, /*#__PURE__*/React.createElement("form", {
    onSubmit: submit,
    noValidate: true
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-600 mb-3"
  }, /*#__PURE__*/React.createElement("span", {
    className: "font-medium break-all"
  }, fileName), " is locked. Type the password that was chosen when it was downloaded."), /*#__PURE__*/React.createElement(Field, {
    label: "Backup password"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    type: "password",
    value: password,
    onChange: e => setPassword(e.target.value),
    autoComplete: "off"
  })), /*#__PURE__*/React.createElement(FormError, {
    message: error
  }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-end gap-2 mt-4"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: onClose,
    className: "text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "text-sm font-medium px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60"
  }, busy ? "Opening…" : "Open backup"))));
}

// SchoolDataCard: the Excel importer (Class Schedules' right column). A workbook dropped on it
// or chosen is checked in a pop-up, then "Replace your data?" asks before anything changes.
// wanted: someone pressed "Upload school data" elsewhere; the card comes into view with the focus, then calls onShown.
// With canMakeAccounts (a role that manages accounts), "Replace your data?" also says what the upload means for the
// teachers' accounts (SA.uploadAccountsPlan, against the current list) and offers to make the missing ones; onApply's
// third argument is { make, follow }: whether to make them, and the changed names whose accounts follow.
// lockedWhy: the schedule is approved and locked, so a file can be checked but not put in place of the data.
// codesLost(subjects): how many classes have platform codes now that the checked file does not have for them.
function SchoolDataCard({
  bare,
  wanted,
  onShown,
  datasetKind,
  datasetInfo,
  faculty,
  canMakeAccounts,
  meId,
  lockedWhy,
  codesLost,
  onDownloadTemplate,
  onDownloadCurrent,
  onApply,
  onDownloadBackup
}) {
  const [plan, setPlan] = useState(null); // for "Replace your data?": null while the accounts are asked for, { error }, or the plan
  const [makeAccounts, setMakeAccounts] = useState(true);
  const [makeChairs, setMakeChairs] = useState(true); // accounts for the Deans and Program Chairs sheet
  const [deleteOld, setDeleteOld] = useState(true); // delete the accounts of the people not in the file (plan.old)
  const [backupForm, setBackupForm] = useState(false); // the backup password form, inside "Replace your data?"
  const [busy, setBusy] = useState(""); // what is happening now, e.g. "Reading the file…"
  const [fileName, setFileName] = useState("");
  const [readError, setReadError] = useState("");
  const [check, setCheck] = useState(null); // the ImportResult of the chosen file
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text } after a download or a backup
  const [over, setOver] = useState(false); // a file is being dragged over the drop area
  const cardRef = useRef(null),
    inputRef = useRef(null);
  const btn = "text-left border border-slate-200 hover:border-amber-400 hover:bg-amber-50 rounded-lg px-3 py-2 text-sm text-slate-800 disabled:opacity-50 disabled:hover:bg-white";
  // "Upload school data" elsewhere (an Overview, the sample-data banner) brings the person here: the card comes
  // into view and its file picker takes the keyboard focus.
  useEffect(() => {
    if (!wanted) return;
    cardRef.current.scrollIntoView({
      block: "nearest"
    });
    inputRef.current.focus({
      preventScroll: true
    });
    onShown();
  }, [wanted]);
  // A file dropped beside the drop area would make the browser open or download it: the page takes no file drop.
  useEffect(() => {
    const stop = e => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) e.preventDefault();
    };
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => {
      window.removeEventListener("dragover", stop);
      window.removeEventListener("drop", stop);
    };
  }, []);
  const loaded = datasetKind === "school" ? "your school's data" + (datasetInfo ? ", uploaded " + new Date(datasetInfo.uploadedAt).toLocaleString() + " from " + datasetInfo.fileName : "") : "sample data (" + (datasetKind === "expanded" ? "expanded multi-program sample" : "standard sample") + ")";
  async function download(what, task) {
    setMessage(null);
    setBusy("Preparing the " + what + "…");
    try {
      await task();
      setMessage({
        ok: true,
        text: "Downloaded the " + what + "."
      });
    } catch (e) {
      setMessage({
        ok: false,
        text: e.message
      });
    }
    setBusy("");
  }
  function onPick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again after fixing it
    readFile(file);
  }
  // A workbook chosen with the picker or dropped on the drop area: read and checked; nothing changes yet.
  async function readFile(file) {
    if (!file) return;
    setFileName(file.name);
    setCheck(null);
    setReadError("");
    setMessage(null);
    if (!/\.xlsx$/i.test(file.name)) {
      setReadError("This is not an Excel workbook (.xlsx). Save it as .xlsx in Excel, then drop or choose it again.");
      return;
    }
    setBusy("Reading and checking " + file.name + "…");
    try {
      const {
        sheets,
        shown,
        dates
      } = await readWorkbookFile(file);
      // What the Chairs sheet is checked against; without it the sheet is checked as far as it can be.
      const now = canMakeAccounts ? await Promise.all([api.get("/api/departments"), api.get("/api/accounts")]).catch(() => null) : null;
      setCheck(SchedImport.parseWorkbook(sheets, {
        shown,
        dates,
        ...(now ? {
          departments: now[0].departments,
          accounts: now[1].accounts
        } : {})
      }));
    } catch (err) {
      setReadError(err.message);
    }
    setBusy("");
  }
  async function askToReplace() {
    setMessage(null);
    setBackupForm(false);
    setPlan(null);
    setMakeAccounts(true);
    setMakeChairs(true);
    setDeleteOld(true);
    setConfirming(true);
    if (!canMakeAccounts) return;
    try {
      const [{
        accounts
      }, {
        departments
      }] = await Promise.all([api.get("/api/accounts"), api.get("/api/departments")]);
      const deans = (check.chairs || []).map(c => c.employeeNo); // the file's Deans and Program Chairs: theirs are kept
      setPlan({
        ...SA.uploadAccountsPlan(faculty, check.data.faculty, accounts, deans, meId),
        deans,
        chairs: DEP.chairPlan(check.chairs, accounts, departments, {
          teachers: check.data.faculty
        })
      });
    } catch (e) {
      setPlan({
        error: e.message
      });
    }
  }
  // A Dean or Program Chair who also teaches gets that account, and no second one.
  const isNewChair = t => makeChairs && plan.chairs.make.some(c => SA.canonicalName(c.name) === SA.canonicalName(t.name));
  const need = plan && plan.need ? plan.need.filter(t => !isNewChair(t)) : [];
  function replace() {
    onApply(check.data, fileName, plan && !plan.error ? {
      make: makeAccounts && need.length > 0,
      follow: plan.follow,
      chairs: makeChairs && plan.chairs.make.length ? check.chairs : null,
      deleteAccounts: deleteOld && plan.old.length ? {
        ids: plan.old.map(a => a.id),
        deans: plan.deans
      } : null
    } : null, check.roster || []);
    setConfirming(false);
    setCheck(null);
    setFileName("");
  }
  const c = check && check.counts;
  // The Deans and Program Chairs sheet in the result line: "1 Dean and 2 Program Chairs" when every row's Position is
  // read; otherwise (a file with errors gives no rows) "3 Deans or Program Chairs".
  const deanRoles = check ? (check.chairs || []).map(r => DEP.positionRole(r.position)) : [];
  const deansText = c && c.chairs > 0 ? deanRoles.length === c.chairs && deanRoles.every(Boolean) ? SA.roleCount(deanRoles) : countOf(c.chairs, DEAN, DEANS) : "";
  const lost = confirming && check && check.data ? codesLost(check.data.sections) : 0;
  return /*#__PURE__*/React.createElement("div", {
    ref: cardRef,
    className: bare ? "space-y-3" : "no-print bg-white rounded-2xl p-5 shadow-sm border border-slate-100 space-y-3"
  }, /*#__PURE__*/React.createElement("div", null, !bare && /*#__PURE__*/React.createElement("h2", {
    className: "font-semibold text-slate-900 flex items-center gap-2"
  }, /*#__PURE__*/React.createElement("span", {
    "aria-hidden": "true",
    className: "inline-grid place-items-center w-5 h-5 rounded bg-[#107c41] text-white text-[11px] font-bold"
  }, "X"), "Excel importer"), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-1"
  }, "Your school's teachers, subjects and rooms, from one Excel workbook."), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-600 mt-2"
  }, "Currently loaded: ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium text-slate-800"
  }, loaded))), /*#__PURE__*/React.createElement("label", {
    onDragOver: e => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOver(false);
    },
    onDrop: e => {
      e.preventDefault();
      setOver(false);
      readFile(e.dataTransfer.files[0]);
    },
    className: "block cursor-pointer rounded-xl border-2 border-dashed px-3 py-4 text-center focus-within:border-amber-400 focus-within:bg-amber-50 " + (over ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-slate-50 hover:border-amber-400") + (busy ? " opacity-50 pointer-events-none" : "")
  }, /*#__PURE__*/React.createElement(IconUpload, {
    size: 18,
    className: "mx-auto mb-1 text-slate-400"
  }), /*#__PURE__*/React.createElement("span", {
    className: "block text-sm font-medium text-slate-800"
  }, "Drop the filled workbook (.xlsx) here"), /*#__PURE__*/React.createElement("span", {
    className: "block text-xs text-slate-500 mt-0.5"
  }, "or click to choose it. It is checked first; nothing changes until you confirm."), /*#__PURE__*/React.createElement("input", {
    ref: inputRef,
    type: "file",
    accept: ".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    onChange: onPick,
    disabled: !!busy,
    className: "sr-only",
    "aria-label": "Choose a filled school data workbook"
  })), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-wrap gap-x-4 gap-y-1"
  }, /*#__PURE__*/React.createElement("button", {
    className: "text-sm font-medium text-blue-800 hover:underline disabled:opacity-50",
    disabled: !!busy,
    title: "An Excel workbook with instructions and example rows.",
    onClick: () => download("blank template", onDownloadTemplate)
  }, "Download blank template"), /*#__PURE__*/React.createElement("button", {
    className: "text-sm font-medium text-blue-800 hover:underline disabled:opacity-50",
    disabled: !!busy,
    title: "Everything now in SchedWiseAI, in the same layout, to edit in Excel.",
    onClick: () => download("current data", onDownloadCurrent)
  }, "Download current data")), busy && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm text-slate-600"
  }, busy), message && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm rounded-lg px-3 py-2 " + (message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, message.text), readError && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    className: "text-sm rounded-lg px-3 py-2 bg-rose-50 text-rose-800"
  }, fileName, ": ", readError), check && /*#__PURE__*/React.createElement(Modal, {
    title: "Check the result: " + fileName,
    wide: true,
    onClose: () => {
      setCheck(null);
      setFileName("");
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "space-y-2"
  }, /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm font-medium " + (check.ok ? "text-emerald-700" : "text-rose-700")
  }, check.ok ? "✓ " : "✗ ", countOf(c.faculty, "teacher"), " \xB7 ", countOf(c.sections, "subject"), " \xB7 ", countOf(c.rooms, "room"), c.chairs > 0 && " · " + deansText, !check.ok && " — fix the errors in the file, save it, and choose it again."), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Errors",
    items: check.errors,
    tone: "error",
    open: true
  }), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Warnings",
    items: check.warnings,
    tone: "warning",
    open: check.ok
  }), /*#__PURE__*/React.createElement(UploadIssueList, {
    title: "Notes",
    items: check.notes,
    tone: "note",
    open: false
  }), /*#__PURE__*/React.createElement(LockedNote, {
    why: lockedWhy && lockedWhy + " Until then this file can be checked, but it cannot replace the data."
  }), /*#__PURE__*/React.createElement("button", {
    disabled: !check.ok || !!lockedWhy,
    onClick: askToReplace,
    className: "w-full bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-semibold text-sm py-2.5 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
  }, "Replace my data with this file")), confirming && /*#__PURE__*/React.createElement(Modal, {
    title: "Replace your data?",
    onClose: () => setConfirming(false)
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-2"
  }, "Your faculty, subjects and rooms will be replaced by the ", countOf(c.faculty, "teacher"), ", ", countOf(c.sections, "subject"), " and ", countOf(c.rooms, "room"), " in ", /*#__PURE__*/React.createElement("span", {
    className: "font-medium"
  }, fileName), "."), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-2"
  }, "The current schedule and its saved versions will be cleared. Notifications and the activity log are kept."), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-700 mb-4"
  }, "This cannot be undone. If you may need the current data later, download a backup first."), lost > 0 && /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mb-4"
  }, countOf(lost, "class has", "classes have"), " platform codes now that are not in this file. \u201CDownload current data\u201D has them, in the last two columns of its Subjects sheet."), canMakeAccounts && /*#__PURE__*/React.createElement(UploadAccounts, {
    plan: plan,
    need: need,
    make: makeAccounts,
    onMake: setMakeAccounts,
    makeChairs: makeChairs,
    onMakeChairs: setMakeChairs,
    deleteOld: deleteOld,
    onDeleteOld: setDeleteOld
  }), message && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "text-sm rounded-lg px-3 py-2 mb-3 " + (message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, message.text), /*#__PURE__*/React.createElement("div", {
    className: "flex flex-col sm:flex-row gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    className: btn + " flex-1 text-center",
    onClick: () => {
      setMessage(null);
      setBackupForm(true);
    }
  }, "Download a backup first"), /*#__PURE__*/React.createElement("button", {
    className: "flex-1 bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-semibold text-sm py-2 rounded-lg disabled:opacity-60",
    disabled: canMakeAccounts && !plan,
    onClick: replace
  }, "Replace my data"), /*#__PURE__*/React.createElement("button", {
    className: btn + " flex-1 text-center",
    onClick: () => setConfirming(false)
  }, "Cancel")), backupForm && /*#__PURE__*/React.createElement("div", {
    className: "mt-4 pt-4 border-t border-slate-100"
  }, /*#__PURE__*/React.createElement(BackupPasswordForm, {
    onCancel: () => setBackupForm(false),
    onDownload: async password => {
      const r = await onDownloadBackup(password);
      if (r.ok) {
        setBackupForm(false);
        setMessage({
          ok: true,
          text: r.message
        });
      }
      return r;
    }
  })))));
}

// UploadAccounts: what an upload means for the teachers' and the Deans' and Program Chairs' accounts, inside "Replace your data?".
// need: the teachers who would get one (not those who get a Dean's or Program Chair's).
function UploadAccounts({
  plan,
  need,
  make,
  onMake,
  makeChairs,
  onMakeChairs,
  deleteOld,
  onDeleteOld
}) {
  const some = (list, n) => list.slice(0, n).join("; ") + (list.length > n ? "; and " + (list.length - n) + " more" : "");
  const box = "border border-slate-200 rounded-lg px-3 py-2.5 mb-4 text-xs text-slate-600 space-y-1";
  if (!plan) return /*#__PURE__*/React.createElement("div", {
    className: box
  }, "Checking which teachers have an account\u2026");
  if (plan.error) return /*#__PURE__*/React.createElement("div", {
    className: box + " text-rose-700"
  }, "The accounts could not be checked (", plan.error, "), so none will be made now. The Accounts page can make them later.");
  const n = need.length,
    k = plan.linked.length,
    o = plan.otherRole.length,
    c = plan.chairs;
  const old = plan.old,
    oldTeachers = old.filter(a => a.role === "faculty").length;
  const oldDeans = SA.roleCount(old.filter(a => a.role !== "faculty").map(a => a.role)); // "1 Dean and 2 Program Chairs"
  const oldWho = [oldTeachers ? countOf(oldTeachers, "teacher") : "", oldDeans].filter(Boolean).join(/ and /.test(oldDeans) ? ", " : " and ");
  const also = plan.need.length - n; // Deans and Program Chairs who also teach
  return /*#__PURE__*/React.createElement("div", {
    className: box
  }, c.make.length > 0 && /*#__PURE__*/React.createElement("label", {
    className: "flex items-start gap-2 text-sm font-medium text-slate-800"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "mt-0.5",
    checked: makeChairs,
    onChange: e => onMakeChairs(e.target.checked)
  }), /*#__PURE__*/React.createElement("span", null, "Make a sign-in account for the ", SA.roleCount(c.make.map(m => m.role)), " who ", c.make.length === 1 ? "has" : "have", " none")), c.kept.length > 0 && /*#__PURE__*/React.createElement("div", null, countOf(c.kept.length, DEAN, DEANS), " already ", c.kept.length === 1 ? "has an account and keeps it as it is." : "have an account and keep it as it is.", c.kept.some(x => x.differs) && /*#__PURE__*/React.createElement("span", {
    className: "text-orange-800"
  }, " The file names another department for ", some(c.kept.filter(x => x.differs).map(x => x.name), 4), ": change it on the Accounts page if that is meant."), c.kept.some(x => x.positionDiffers) && /*#__PURE__*/React.createElement("span", {
    className: "text-orange-800"
  }, " The file names another position for ", some(c.kept.filter(x => x.positionDiffers).map(x => x.name), 4), ": change the role on the Accounts page if that is meant.")), also > 0 && /*#__PURE__*/React.createElement("div", null, countOf(also, "teacher"), " in the file ", also === 1 ? "is a Dean or Program Chair too, and gets only that account." : "are Deans or Program Chairs too, and get only those accounts."), n > 0 ? /*#__PURE__*/React.createElement("label", {
    className: "flex items-start gap-2 text-sm font-medium text-slate-800"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "mt-0.5",
    checked: make,
    onChange: e => onMake(e.target.checked)
  }), /*#__PURE__*/React.createElement("span", null, "Make a sign-in account for the ", countOf(n, "teacher"), " who ", n === 1 ? "has" : "have", " none")) : /*#__PURE__*/React.createElement("div", {
    className: "text-sm font-medium text-slate-800"
  }, "Every teacher in the file already has an account."), k > 0 && /*#__PURE__*/React.createElement("div", null, k, " already ", k === 1 ? "has an account and keeps it, with its password." : "have an account and keep it, with their password."), o > 0 && /*#__PURE__*/React.createElement("div", null, o, " already ", o === 1 ? "signs" : "sign", " in with another role (", some(plan.otherRole.map(x => x.teacher.name + ", " + roleLabelOf(x.role)), 4), ") and ", o === 1 ? "gets" : "get", " no second account."), plan.follow.length > 0 && /*#__PURE__*/React.createElement("div", null, countOf(plan.follow.length, "name"), " changed (same ID number): ", some(plan.follow.map(x => x.from + " → " + x.to), 6), ". ", plan.follow.length === 1 ? "The account follows." : "The accounts follow."), plan.differ.map(x => /*#__PURE__*/React.createElement("div", {
    key: x.idNumber,
    className: "text-rose-700"
  }, "\u26A0 ID number ", x.idNumber, " is ", x.from, "'s now and ", x.to, "'s in this file. The account is not moved to ", x.to, ": check the file if that is a mistake.")).slice(0, 6), plan.differ.length > 6 && /*#__PURE__*/React.createElement("div", {
    className: "text-rose-700"
  }, "\u26A0 and ", plan.differ.length - 6, " more like this. Are the ID numbers in the right rows?"), old.length > 0 && /*#__PURE__*/React.createElement("label", {
    className: "flex items-start gap-2 text-sm font-medium text-slate-800"
  }, /*#__PURE__*/React.createElement("input", {
    type: "checkbox",
    className: "mt-0.5",
    checked: deleteOld,
    onChange: e => onDeleteOld(e.target.checked)
  }), /*#__PURE__*/React.createElement("span", null, "Delete the ", old.length === 1 ? "account" : "accounts", " of the ", oldWho, " who ", old.length === 1 ? "is" : "are", " not in this file", /*#__PURE__*/React.createElement("span", {
    className: "block text-xs font-normal text-slate-500 mt-0.5"
  }, some(old.map(a => a.name), 8), ". ", old.length === 1 ? "That account goes" : "Those accounts go", " for good; everyone in the file keeps theirs. Untick to keep ", old.length === 1 ? "it" : "them", "."))));
}

// PrivacyCard (Settings, every role): the privacy notice, and (Super Admin only, permission
// editPrivacyNotice) the school's Data Protection Officer, whom the notice names.
function PrivacyCard({
  bare,
  privacy,
  canEdit,
  onSave
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(privacy.dpoName);
  const [contact, setContact] = useState(privacy.dpoContact);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  // onSave (the server saves it) -> null when saved, otherwise the reason.
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const n = name.trim().replace(/\s+/g, " "),
      c = contact.trim().replace(/\s+/g, " ");
    if (n.length > 120 || c.length > 200) {
      setMsg({
        ok: false,
        text: "Use at most 120 characters for the name and 200 for the contact."
      });
      return;
    }
    setBusy(true);
    setMsg(null);
    const err = await onSave({
      dpoName: n,
      dpoContact: c
    });
    setBusy(false);
    if (err) {
      setMsg({
        ok: false,
        text: err
      });
      return;
    }
    setName(n);
    setContact(c);
    setMsg({
      ok: true,
      text: n ? "Saved. The privacy notice now names " + n + "." : "Saved. The privacy notice now says no officer has been named yet."
    });
  }
  return /*#__PURE__*/React.createElement("div", {
    className: bare ? "" : "bg-white rounded-2xl p-5 sm:p-8 shadow-sm border border-slate-100"
  }, !bare && /*#__PURE__*/React.createElement("h2", {
    className: "font-semibold text-slate-900"
  }, "Privacy notice"), /*#__PURE__*/React.createElement("p", {
    className: "text-sm text-slate-500 mt-1 leading-relaxed"
  }, "SchedWiseAI follows the Data Privacy Act of 2012 (Republic Act No. 10173). The notice says what personal information it keeps, why, who can see it, and people's rights."), privacy.acceptedBy && /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-400 mt-2"
  }, "Accepted when SchedWiseAI was set up, by ", privacy.acceptedBy, privacy.acceptedAt ? " on " + new Date(privacy.acceptedAt).toLocaleDateString() : "", "."), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setOpen(true),
    className: "mt-3 text-sm px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50"
  }, "Read the privacy notice"), canEdit && /*#__PURE__*/React.createElement("form", {
    onSubmit: save,
    noValidate: true,
    className: "mt-5 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-x-3"
  }, /*#__PURE__*/React.createElement("div", {
    className: "sm:col-span-2 mb-2"
  }, /*#__PURE__*/React.createElement("h3", {
    className: "font-semibold text-slate-900 text-sm"
  }, "The school's Data Protection Officer"), /*#__PURE__*/React.createElement("p", {
    className: "text-xs text-slate-500 mt-0.5"
  }, "The privacy notice tells people to contact this person to use their rights.")), /*#__PURE__*/React.createElement(Field, {
    label: "Data Protection Officer (name)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: name,
    onChange: e => setName(e.target.value)
  })), /*#__PURE__*/React.createElement(Field, {
    label: "Contact (email, phone or office)"
  }, /*#__PURE__*/React.createElement("input", {
    className: inputCls,
    value: contact,
    onChange: e => setContact(e.target.value)
  })), /*#__PURE__*/React.createElement("div", {
    className: "sm:col-span-2"
  }, msg && /*#__PURE__*/React.createElement("div", {
    role: msg.ok ? "status" : "alert",
    className: "text-sm rounded-lg px-3 py-2 mb-2 " + (msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
  }, msg.text), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: busy,
    className: "bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-60"
  }, busy ? "Saving…" : "Save officer details"))), open && /*#__PURE__*/React.createElement(PrivacyNoticeModal, {
    privacy: privacy,
    onClose: () => setOpen(false)
  }));
}

// SettingsPage: "Your account" and "About this prototype", plus what the permission table
// allows: Backup and restore, and Testing tools:
//   • Sample data: load the standard or the expanded multi-program sample.
//   • Create test conflicts (Super Admin): break one rule on purpose (see makeTestConflict),
//     then check Conflict Detection and try "Update affected classes".
function SettingsPage({
  role,
  me,
  onSession,
  onSignedOut,
  hasSchedule,
  datasetKind,
  violationsTotal,
  onLoadDataset,
  onCreateTestConflict,
  onDownloadBackup,
  onRestoreBackup,
  testLog,
  onGoTo,
  onOpenSchoolData,
  privacy,
  onSavePrivacy,
  lockedWhy
}) {
  const canBackup = SA.can(role, "backup"),
    canTest = SA.can(role, "testingTools"),
    canTestConflicts = SA.can(role, "makeTestConflicts");
  const [backupMsg, setBackupMsg] = useState(null); // { ok, message } shown under the backup buttons
  const [downloading, setDownloading] = useState(false); // the backup password form is open
  const [restoring, setRestoring] = useState(null); // { text, fileName } of a protected backup waiting for its password
  const [openKey, setOpenKey] = useState(null); // the section whose pop-up is open
  // Reads the chosen file as text and hands it to the app, which checks and restores it. A
  // password-protected file comes back as { needsPassword }: then its password is asked for.
  function onPickBackup(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again later
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || "");
      const r = await onRestoreBackup(text, file.name);
      if (r.needsPassword) {
        setBackupMsg(null);
        setRestoring({
          text,
          fileName: file.name
        });
        return;
      }
      setBackupMsg(r);
    };
    reader.onerror = () => setBackupMsg({
      ok: false,
      message: "The file could not be read."
    });
    reader.readAsText(file);
  }
  async function download(password) {
    const r = await onDownloadBackup(password);
    if (r.ok) {
      setDownloading(false);
      setBackupMsg(r);
    }
    return r;
  }
  async function openRestoring(password) {
    const r = await onRestoreBackup(restoring.text, restoring.fileName, password);
    if (!r.needsPassword) {
      setRestoring(null);
      setBackupMsg(r);
    }
    return r;
  }
  const btn = "text-left border border-slate-200 hover:border-amber-400 hover:bg-amber-50 rounded-lg px-3 py-2 text-sm text-slate-800 disabled:opacity-50 disabled:hover:bg-white";
  // One tile per section; a tile opens its section in a pop-up (the same contents and buttons as before).
  const accepted = privacy && privacy.acceptedAt ? "Accepted " + new Date(privacy.acceptedAt).toLocaleDateString() + (privacy.acceptedBy ? " by " + privacy.acceptedBy : "") : "What SchedWiseAI keeps about people, and why";
  const sections = [{
    key: "account",
    icon: IconKey,
    tone: "amber",
    title: "Your account",
    line: "Password and two-step sign-in (" + (me.twoStep ? "on" : "off") + ")",
    body: /*#__PURE__*/React.createElement(YourAccountCard, {
      bare: true,
      me: me,
      onSession: onSession,
      onSignedOut: onSignedOut
    })
  }, {
    key: "privacy",
    icon: IconLock,
    tone: "info",
    title: "Privacy notice",
    line: accepted,
    body: /*#__PURE__*/React.createElement(PrivacyCard, {
      bare: true,
      privacy: privacy,
      canEdit: SA.can(role, "editPrivacyNotice"),
      onSave: onSavePrivacy
    })
  }, canBackup && {
    key: "backup",
    icon: IconDownload,
    tone: "ok",
    title: "Backup and restore",
    line: "A password-locked copy of the school's data",
    wide: true,
    body: /*#__PURE__*/React.createElement("div", {
      className: "space-y-4"
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500"
    }, HOSTED ? "The school's data is kept by SchedWiseAI's online server. A backup is a small file you can keep on your computer, or use to move the data to another copy of SchedWiseAI." : "The school's data is kept by the SchedWiseAI server on this computer. A backup is a small file you can keep, or use to move the data to another computer.", " ", "It holds personal information, so it is always locked with a password.")), /*#__PURE__*/React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 gap-2"
    }, /*#__PURE__*/React.createElement("button", {
      className: btn,
      onClick: () => {
        setBackupMsg(null);
        setDownloading(true);
      }
    }, /*#__PURE__*/React.createElement("div", {
      className: "font-medium"
    }, "Download backup"), /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Saves faculty, subjects, rooms, the schedule and history as a .json file, locked with a password you choose.")), /*#__PURE__*/React.createElement("label", {
      className: btn + " cursor-pointer block focus-within:border-amber-400 focus-within:bg-amber-50"
    }, /*#__PURE__*/React.createElement("div", {
      className: "font-medium"
    }, "Restore from backup file\u2026"), /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "Replaces all current data with a backup. The file is checked first; a locked backup asks for its password."), /*#__PURE__*/React.createElement("input", {
      type: "file",
      accept: ".json,application/json",
      onChange: onPickBackup,
      className: "sr-only",
      "aria-label": "Choose a backup file to restore"
    }))), backupMsg && /*#__PURE__*/React.createElement("div", {
      role: "status",
      className: "text-sm rounded-lg px-3 py-2 " + (backupMsg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
    }, backupMsg.message), downloading && /*#__PURE__*/React.createElement(Modal, {
      title: "Download a password-protected backup",
      onClose: () => setDownloading(false)
    }, /*#__PURE__*/React.createElement(BackupPasswordForm, {
      onDownload: download,
      onCancel: () => setDownloading(false)
    })), restoring && /*#__PURE__*/React.createElement(RestorePasswordModal, {
      fileName: restoring.fileName,
      onOpen: openRestoring,
      onClose: () => setRestoring(null)
    }))
  }, canTest && {
    key: "testing",
    icon: IconAlert,
    tone: "warn",
    title: "Testing tools",
    line: "Loaded: " + (datasetKind === "school" ? "your school's data" : datasetKind === "expanded" ? "the expanded sample" : "the standard sample"),
    wide: true,
    body: /*#__PURE__*/React.createElement("div", {
      className: "space-y-6"
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500"
    }, "For testers. These change the school's data in SchedWiseAI, for everyone.")), /*#__PURE__*/React.createElement(LockedNote, {
      why: lockedWhy
    }), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", {
      className: "text-sm font-semibold text-slate-800 mb-1"
    }, "Sample data"), /*#__PURE__*/React.createElement("p", {
      className: "text-xs text-slate-500 mb-2"
    }, "Currently loaded: ", /*#__PURE__*/React.createElement("span", {
      className: "font-medium text-slate-700"
    }, datasetKind === "school" ? "your school's data (not a sample)" : datasetKind === "expanded" ? "expanded multi-program sample" : "standard sample"), ". Loading replaces all data. ", datasetKind === "school" ? "The sidebar's Reset Data loads the standard sample." : "The sidebar's Reset Data reloads whichever sample is current."), /*#__PURE__*/React.createElement("p", {
      className: "text-xs text-slate-500 mb-2"
    }, "To use your school's own teachers, subjects and rooms instead, use", " ", /*#__PURE__*/React.createElement("button", {
      className: "text-blue-800 hover:underline font-medium",
      onClick: onOpenSchoolData
    }, "Set up with your school's data"), " on the Class Schedules page."), /*#__PURE__*/React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 gap-2"
    }, /*#__PURE__*/React.createElement("button", {
      className: btn,
      disabled: !!lockedWhy,
      onClick: () => onLoadDataset("standard")
    }, /*#__PURE__*/React.createElement("div", {
      className: "font-medium"
    }, "Standard sample"), /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "9 faculty \xB7 18 subjects \xB7 6 labs (BSIT). Used by the testing guide.")), /*#__PURE__*/React.createElement("button", {
      className: btn,
      disabled: !!lockedWhy,
      onClick: () => onLoadDataset("expanded")
    }, /*#__PURE__*/React.createElement("div", {
      className: "font-medium"
    }, "Expanded multi-program sample"), /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-500"
    }, "About 22 faculty (6 part-time) \xB7 48 subjects \xB7 10 labs. BSIT, BSCS and BSIS, 1st to 4th year, with GE minors.")))), canTestConflicts && /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("h3", {
      className: "text-sm font-semibold text-slate-800 mb-1"
    }, "Create test conflicts"), /*#__PURE__*/React.createElement("p", {
      className: "text-xs text-slate-500 mb-2"
    }, "Each button breaks one rule in the current schedule on purpose and says exactly what it changed. Then open", /*#__PURE__*/React.createElement("button", {
      className: "text-blue-800 hover:underline mx-1",
      onClick: () => onGoTo("conflicts")
    }, "Conflict Detection"), "to see it counted, or", /*#__PURE__*/React.createElement("button", {
      className: "text-blue-800 hover:underline mx-1",
      onClick: () => onGoTo("schedules")
    }, "Class Schedules"), "and press ", /*#__PURE__*/React.createElement("span", {
      className: "font-medium"
    }, "Update affected classes"), " to watch the AI repair it."), !hasSchedule ? /*#__PURE__*/React.createElement("div", {
      className: "text-sm text-slate-500 bg-slate-50 rounded-lg px-3 py-2"
    }, "Generate a schedule first (Class Schedules \u2192 Generate Schedule).") : /*#__PURE__*/React.createElement(React.Fragment, null, /*#__PURE__*/React.createElement("div", {
      className: "text-xs text-slate-600 mb-2"
    }, "Conflicts in the current schedule: ", /*#__PURE__*/React.createElement("span", {
      className: "font-semibold " + (violationsTotal ? "text-rose-700" : "text-emerald-700")
    }, violationsTotal)), /*#__PURE__*/React.createElement("div", {
      className: "grid grid-cols-1 sm:grid-cols-2 gap-2"
    }, TEST_CONFLICT_KINDS.map(([k, label]) => /*#__PURE__*/React.createElement("button", {
      key: k,
      className: btn,
      disabled: !!lockedWhy,
      onClick: () => onCreateTestConflict(k)
    }, label)), /*#__PURE__*/React.createElement("button", {
      className: "sm:col-span-2 bg-amber-400 hover:bg-amber-300 text-[#0b1d4a] font-semibold text-sm py-2 rounded-lg disabled:opacity-50",
      disabled: !!lockedWhy,
      onClick: () => onCreateTestConflict("all")
    }, "Create all of them"))), testLog.length > 0 && /*#__PURE__*/React.createElement("ul", {
      className: "mt-3 space-y-1 text-xs"
    }, testLog.map((m, i) => /*#__PURE__*/React.createElement("li", {
      key: i,
      className: "rounded-lg px-3 py-1.5 " + (m.ok ? "bg-orange-50 text-orange-800" : "bg-slate-50 text-slate-600")
    }, m.text)))))
  }, {
    key: "about",
    icon: IconBook,
    tone: "info",
    title: "About SchedWiseAI",
    line: "A capstone prototype; the data is kept on this computer",
    body: /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500 leading-relaxed mb-3"
    }, "This is a working prototype of SchedWiseAI built for respondent testing as part of a capstone research study. The AI Optimization Engine (a Genetic Algorithm with constraint checking) runs in your browser.", " ", HOSTED ? "Everything is kept by the SchedWiseAI server, hosted for the school on Railway (a cloud service), in its database, which is locked with a password; browsers reach it only over an encrypted connection (https)." : "Everything is kept by the SchedWiseAI server on this computer, in its database (data\\schedwiseai.db); nothing is sent over the internet, and no other device can reach the server."), /*#__PURE__*/React.createElement("p", {
      className: "text-sm text-slate-500 leading-relaxed"
    }, "Each person signs in with their own account, and the account's role (Super Admin, Dean, Program Chair or Faculty Member) decides what they can see and do; a Dean and a Program Chair can do the same. The server checks every request against that role, so a page cannot be talked into showing or changing more. Super Admins create accounts and reset forgotten passwords on the Accounts page; only a Super Admin can change a Super Admin's account.", " ", HOSTED ? "Anyone who can sign in to the Railway account that hosts it could reach the database and its password: protect that account with a strong password and two-step sign-in." : "Anyone who can open this computer's files could still copy the database file: protect the computer with a password (and Windows BitLocker)."))
  }].filter(Boolean);
  const shown = sections.find(x => x.key === openKey);
  return /*#__PURE__*/React.createElement("div", {
    className: "space-y-5 max-w-4xl"
  }, /*#__PURE__*/React.createElement(PageHead, {
    title: "Settings",
    sub: "Your account, and how SchedWiseAI keeps the school's data."
  }), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
  }, sections.map(x => /*#__PURE__*/React.createElement("button", {
    key: x.key,
    type: "button",
    onClick: () => setOpenKey(x.key),
    "aria-haspopup": "dialog",
    className: "text-left flex items-start gap-3.5 bg-white rounded-2xl border border-slate-100 shadow-sm px-5 py-4 hover:shadow-md hover:border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
  }, /*#__PURE__*/React.createElement(IconChip, {
    icon: x.icon,
    tone: x.tone,
    big: true
  }), /*#__PURE__*/React.createElement("span", {
    className: "min-w-0"
  }, /*#__PURE__*/React.createElement("span", {
    className: "block text-base font-semibold text-[#0B1D4A]"
  }, x.title), /*#__PURE__*/React.createElement("span", {
    className: "block text-[13px] text-slate-500 mt-0.5"
  }, x.line))))), shown && /*#__PURE__*/React.createElement(Modal, {
    title: shown.title,
    wide: shown.wide,
    onClose: () => setOpenKey(null)
  }, shown.body));
}

// AppErrorBoundary: if the app ever fails to draw, React would otherwise show a blank page.
// Instead this says so, with Try again and Sign out. The school's data is safe: the server
// keeps it and checks everything it is sent (datacheck.js), so nothing is deleted here.
// It uses plain inline styles so it still looks right if something else failed.
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      error: null
    };
  }
  static getDerivedStateFromError(error) {
    return {
      error
    };
  }
  componentDidCatch(error, info) {
    console.error("SchedWiseAI could not draw the page:", error, info && info.componentStack);
  }
  signOut() {
    fetch("/api/logout", {
      method: "POST",
      headers: {
        "X-SchedWiseAI": "1",
        "Content-Type": "application/json"
      },
      body: "{}"
    }).catch(() => {/* the session ends after 15 minutes anyway */}).then(() => location.reload());
  }
  render() {
    if (!this.state.error) return this.props.children;
    const btn = {
      padding: "10px 14px",
      borderRadius: 8,
      border: "1px solid #cbd5e1",
      background: "#fff",
      fontSize: 14,
      cursor: "pointer",
      margin: "4px 8px 4px 0"
    };
    return /*#__PURE__*/React.createElement("div", {
      style: {
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#eef1f8",
        padding: 16,
        fontFamily: "system-ui, sans-serif"
      }
    }, /*#__PURE__*/React.createElement("div", {
      role: "alert",
      style: {
        background: "#fff",
        borderRadius: 16,
        padding: 24,
        maxWidth: 480,
        width: "100%",
        boxShadow: "0 1px 3px rgba(0,0,0,.1)",
        color: "#0f172a"
      }
    }, /*#__PURE__*/React.createElement("h1", {
      style: {
        fontSize: 18,
        fontWeight: 600,
        margin: "0 0 8px"
      }
    }, "SchedWiseAI could not show this page"), /*#__PURE__*/React.createElement("p", {
      style: {
        fontSize: 14,
        color: "#475569",
        lineHeight: 1.5,
        margin: "0 0 16px"
      }
    }, "Something went wrong while drawing the page. The school's data is kept by the SchedWiseAI server and has not been changed by this. Try again; if it keeps happening, sign out and back in, or tell whoever supports this system."), /*#__PURE__*/React.createElement("button", {
      style: {
        ...btn,
        background: "#fbbf24",
        borderColor: "#fbbf24",
        fontWeight: 600
      },
      onClick: () => location.reload()
    }, "Try again"), /*#__PURE__*/React.createElement("button", {
      style: btn,
      onClick: () => this.signOut()
    }, "Sign out")));
  }
}

// Start the app: draw <App /> inside the <div id="root"> in index.html.
ReactDOM.createRoot(document.getElementById("root")).render( /*#__PURE__*/React.createElement(AppErrorBoundary, null, /*#__PURE__*/React.createElement(App, null)));
