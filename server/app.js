/* =====================================================================
   SchedWiseAI — the server's request handler  (server/app.js)
   ---------------------------------------------------------------------
   createApp({ db, root, now }) returns the function Node's http server
   calls for every request. It does two things:

   1. Serves the app's own files, and nothing else: index.html, app.js,
      app.jsx, loader.js, engine.js, importer.js, accounts.js, departments.js,
      cipher.js, datacheck.js, styles.css and the vendor/, tools/ and tests/
      folders.
      Never data/ (the database), server/, .git/ or test-data/, and never a
      path with ".." in it.
   2. Answers the API under /api/ with JSON. The routes are added by the
      api-*.js files; each checks who is signed in and what their role may
      do (see the design: docs/superpowers/specs/2026-11-29-server-database-design.md).

   Every answer carries X-Content-Type-Options, X-Frame-Options and
   Referrer-Policy. API answers are never cached. Every API change (any
   method but GET) must carry the header "X-SchedWiseAI: 1": another
   website cannot add it to a request, so it cannot make a signed-in
   person's browser change anything here. Bodies are limited in size.
   A request must be addressed to this computer by its own name
   (localhost, 127.0.0.1 or [::1]): a website that points its own name
   at this computer ("DNS rebinding") is refused, so it cannot try
   passwords (locking people out) or set SchedWiseAI up before the school.
   Hosted on the school's server (createApp({ hosted: true }), Railway:
   server.js --hosted), any name is answered, since a public server can be
   reached anyway and Railway sends it only its own addresses; the
   session cookie is also Secure (sent over https only).
   ===================================================================== */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const LIMITS = Object.freeze({ body: 64 * 1024, data: 20 * 1024 * 1024 });
const TOP_FILES = new Set(["index.html", "app.js", "app.jsx", "loader.js", "engine.js", "importer.js", "accounts.js", "departments.js", "cipher.js", "datacheck.js", "styles.css"]);
const OPEN_FOLDERS = ["vendor/", "tools/", "tests/"];
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jsx": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8",
};

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra || null; }
}

// The names this computer answers to (the Host header, without its port).
const OWN_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ownHost = host => OWN_HOSTS.has(String(host || "").toLowerCase().replace(/:\d+$/, ""));

function securityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
}
function sendJson(res, status, body, headers) {
  const text = JSON.stringify(body === undefined ? {} : body);
  res.writeHead(status, Object.assign({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(text) }, headers || {}));
  res.end(text);
}
function sendText(res, status, text) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

// staticFile(root, urlPath) -> the file to send, or null when the path is not one of the app's files.
function staticFile(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch (e) { return null; }
  if (p.includes("\0") || p.includes("\\") || p.split("/").some(seg => seg === ".." || seg === ".")) return null;
  if (p === "/") p = "/index.html";
  const rel = p.replace(/^\/+/, "");
  if (!TOP_FILES.has(rel) && !OPEN_FOLDERS.some(folder => rel.startsWith(folder) && rel.length > folder.length)) return null;
  const base = path.resolve(root), full = path.resolve(base, rel);
  return full.startsWith(base + path.sep) ? full : null;
}
function serveStatic(req, res, root, urlPath) {
  if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Only GET and HEAD are allowed for files.");
  const full = staticFile(root, urlPath);
  if (!full) return sendText(res, 404, "Not found.");
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return sendText(res, 404, "Not found.");
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(full).on("error", () => res.destroy()).pipe(res);
  });
}

// readBody(req, limit): the request's text. Past the limit the rest is read and dropped, so the
// answer (413) still reaches the browser.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0, tooBig = false;
    req.on("data", c => { size += c.length; if (size > limit) tooBig = true; else chunks.push(c); });
    req.on("end", () => (tooBig ? reject(new HttpError(413, "That is too much data to send at once.")) : resolve(Buffer.concat(chunks).toString("utf8"))));
    req.on("error", reject);
  });
}
async function readJson(req, limit) {
  const text = await readBody(req, limit);
  if (!text.trim()) return {};
  try { return JSON.parse(text); } catch (e) { throw new HttpError(400, "The request is not valid JSON."); }
}
// Values are kept as sent, not URL-decoded: the only cookie read is sid (hex), and another localhost app's cookie
// such as progress=50% would make decoding throw on every request.
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || "").split(";").forEach(part => {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  });
  return out;
}

// createApp({ db, root, now }): `now()` gives the time in milliseconds (the tests pass a clock).
function createApp(options) {
  const { db, root } = options;
  const now = options.now || Date.now;
  const routes = [];
  // route(method, path or RegExp, handler, { limit }): handler(ctx) returns { status, body, headers }.
  function route(method, pattern, handler, opts) { routes.push({ method, pattern, handler, limit: (opts && opts.limit) || LIMITS.body }); }
  function findRoute(method, urlPath) {
    let pathKnown = false;
    for (const r of routes) {
      const m = typeof r.pattern === "string" ? (r.pattern === urlPath ? [urlPath] : null) : urlPath.match(r.pattern);
      if (!m) continue;
      pathKnown = true;
      if (r.method === method || (method === "HEAD" && r.method === "GET")) return { route: r, params: m.slice(1).map(decodeURIComponent) };
    }
    return pathKnown ? "method" : null;
  }

  const context = { db, root, now, route, HttpError, LIMITS };
  // The instance (a random id from start.js) tells server/running.js that this is the server named in its marker.
  const health = () => ({ body: Object.assign({ ok: true, app: "SchedWiseAI" }, options.instance ? { instance: options.instance } : {}) });
  route("GET", "/api/health", health);
  route("POST", "/api/health", health);
  (options.apis || []).forEach(api => api.register(context));

  return async function handle(req, res) {
    securityHeaders(res);
    if (!options.hosted && !ownHost(req.headers.host)) return sendText(res, 403, "SchedWiseAI answers only at http://localhost on this computer.");
    const urlPath = String(req.url || "/").split("?")[0];
    if (!urlPath.startsWith("/api/")) return serveStatic(req, res, root, urlPath);
    try {
      if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-schedwiseai"] !== "1") {
        throw new HttpError(403, "Changes must carry the X-SchedWiseAI header, which only the SchedWiseAI app sends.");
      }
      const found = findRoute(req.method, urlPath);
      if (found === "method") throw new HttpError(405, "That method is not allowed here.");
      if (!found) throw new HttpError(404, "There is no such API address.");
      const body = req.method === "GET" || req.method === "HEAD" ? {} : await readJson(req, found.route.limit);
      const out = await found.route.handler({ req, res, body, params: found.params, cookies: parseCookies(req), now: now() });
      if (options.hosted && out && out.headers && out.headers["Set-Cookie"]) out.headers["Set-Cookie"] += "; Secure";
      if (!res.headersSent) sendJson(res, (out && out.status) || 200, out ? out.body : {}, out && out.headers);
    } catch (e) {
      if (res.headersSent) return res.destroy();
      if (e instanceof HttpError) return sendJson(res, e.status, Object.assign({ error: e.message }, e.extra || {}));
      console.error("SchedWiseAI server error:", e);
      sendJson(res, 500, { error: "Something went wrong on the server. Nothing was changed." });
    }
  };
}

module.exports = { createApp, HttpError, LIMITS, staticFile, parseCookies };
