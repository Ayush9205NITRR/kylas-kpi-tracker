/* The proxy, as a thing Cloudflare runs. The other half of scripts/proxy.mjs.
 *
 * Same four jobs as the Node shell, answered differently:
 *
 *   configuration    the `env` bindings object, not process.env
 *   durable state    D1, not a file
 *   request -> body  a fetch Request, not a node:http stream
 *   a fatal error    a 500 naming it, because there is no process to exit
 *
 * Every route is in ../scripts/handlers.mjs and is shared verbatim.
 *
 * ── WHAT IS DIFFERENT HERE AND IS NOT A DETAIL ───────────────────────────
 *
 * CORS IS AN ALLOW-LIST, NOT AN ECHO. The Node shell reflects whatever Origin
 * it is sent, which is fine for something bound to 127.0.0.1 that nothing else
 * can reach. This is on the public internet holding a Kylas key and an Airtable
 * token, and echoing the origin there would let any page on any site call it
 * with the browser's credentials. ALLOWED_ORIGIN is the extension, and nothing
 * else is answered.
 *
 * THE LOGIN IS IN FRONT, NOT IN HERE. Cloudflare Access authenticates before a
 * request reaches this code — that is the point of it, and it is why there is
 * no session handling below. Access hands through a signed assertion in
 * Cf-Access-Jwt-Assertion; REQUIRE_ACCESS makes its absence a 403, so that a
 * misconfigured route or a DNS record pointing somewhere unprotected fails
 * closed instead of quietly serving the CRM to the open internet.
 *
 * Verifying that assertion's SIGNATURE is still to do. Until it is, this check
 * is a guard against misconfiguration, not against a determined attacker who
 * can reach the origin directly — so the Worker must not be published on a
 * hostname that bypasses Access.
 *
 * ONE INSTANCE, MANY REQUESTS. Cloudflare keeps an isolate warm and reuses it,
 * so the handlers are built once and cached — which is also what makes the
 * in-process caches inside them worth anything. It is a cache, not a
 * guarantee: an isolate can be discarded at any time, which is exactly why the
 * save journal lives in D1 rather than in memory.
 */
import { createHandlers } from "../scripts/handlers.mjs";
import { d1Store, kvStore } from "../scripts/store.mjs";
import { createGoogleAuth } from "../scripts/google-auth.mjs";
import { createMirror } from "../scripts/mirror.mjs";
import { taggedBody, matches, cacheable } from "../scripts/etag.mjs";
import PRIVACY from "./privacy.mjs";
import { AsyncLocalStorage } from "node:async_hooks";

/* WHO IS ASKING, for the length of one request. "Me" in the console is the
   signed-in Google account, not whoever owns the server's Kylas key — and the
   handlers learn it from here without every function passing it along. */
const REQUEST = new AsyncLocalStorage();

/* Built per isolate, keyed on nothing: one Worker serves one account. The
   promise itself is cached, not the result, so ten requests arriving at a cold
   isolate share one construction instead of racing five. */
let built = null;

function storeFor(env) {
  /* D1 FIRST, AND THE ORDER IS NOT A PREFERENCE. The save journal is what
     stops a lost reply creating a contact twice, and KV can answer "absent"
     for a key written a second ago elsewhere — which produces the exact
     duplicate the journal exists to prevent. KV is accepted only when there is
     no database at all, and says so. */
  if (env.DB) return d1Store(env.DB);
  if (env.KV) return kvStore(env.KV);
  throw new Error("No DB (D1) or KV binding — the save journal has nowhere to live. See wrangler.toml.");
}

function handlers(env, log) {
  /* cache: the same store, for the finished report. Built once from about a
     hundred pages of Airtable and read by every isolate and every associate,
     rather than rebuilt — and abandoned half-way — on each cold one. */
  /* mirror: the D1 copy of the Airtable tables the console reads, so a read
     is a query next door instead of pages of Airtable (scripts/mirror.mjs). */
  return (built ||= createHandlers({ env, store: storeFor(env), cache: storeFor(env), log, db: env.DB || null,
                                     callerOf: () => REQUEST.getStore()?.caller || null,
                                     /* The migration's copy, on a SEPARATE database so it can be
                                        dropped whole without touching the mirror. Absent until a
                                        KPI_DB binding exists, and absent means inert. */
                                     shadowDb: env.KPI_DB || null,
                                     /* The same read copy on either store: on STORE=d1 it is
                                        filled from KPI_DB instead of Airtable (handlers.mjs). */
                                     mirror: env.DB ? createMirror({ db: env.DB, log,
                                       writeBudget: Number(env.MIRROR_WRITE_BUDGET ?? 1500000) }) : null })
    .catch((e) => { built = null; throw e; }));   /* never cache a failed build */
}

/* ── WHO IS ALLOWED TO CALL THIS ─────────────────────────────────────────
   AUTH says how a caller proves who they are, and there is no default. A
   server holding a Kylas key and an Airtable token must never be one
   forgotten environment variable away from being open, and "safe unless
   misconfigured" is the shape of every breach — so an unset AUTH refuses to
   start rather than quietly serving everyone.

     google   the extension signs in with Google and sends the ID token.
              Verified here against Google's published keys — see
              scripts/google-auth.mjs, and the suite beside it.
     access   Cloudflare Access is in front and has already authenticated the
              caller. This only checks the assertion is PRESENT, which catches
              a DNS record pointing past the login; it does not verify the
              signature, so it is only sound while nothing can reach the
              origin directly.
     none     no check at all. For a local `wrangler dev` and nothing else.
              It says so in the log on every single request, because the one
              way this ends badly is somebody setting it "just to test" and
              leaving it. */
let auth = null;
function googleAuth(env, log) {
  return (auth ||= createGoogleAuth({
    clientId: env.GOOGLE_CLIENT_ID,
    allowedDomain: env.ALLOWED_EMAIL_DOMAIN || "",
    allowedEmails: String(env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim()).filter(Boolean),
    log,
  }));
}

/* Returns the caller's identity, or throws something with a status. */
async function authenticate(request, env, log) {
  const mode = String(env.AUTH || "").toLowerCase();

  if (mode === "google") {
    const header = request.headers.get("Authorization") || "";
    const token = /^Bearer\s+(.+)$/i.exec(header)?.[1] || "";
    if (!token) throw Object.assign(new Error("not signed in"), { status: 401 });
    /* The REASON is logged and the CALLER is told only that it failed: which
       check a token tripped is useful to whoever is debugging and is a hint to
       whoever is probing. */
    try {
      return await googleAuth(env, log).verify(token);
    } catch (e) {
      log(`! auth refused: ${e.message}`);
      throw Object.assign(new Error("not signed in"), { status: 401 });
    }
  }

  if (mode === "access") {
    if (!request.headers.get("Cf-Access-Jwt-Assertion"))
      throw Object.assign(new Error("not authenticated"), { status: 403 });
    return { email: request.headers.get("Cf-Access-Authenticated-User-Email") || "", via: "access" };
  }

  if (mode === "none") {
    log("! AUTH=none — this request was NOT authenticated");
    return { email: "", via: "none" };
  }

  throw Object.assign(
    new Error("AUTH is not set — refusing to serve. Set it to google, access, or none in wrangler.toml."),
    { status: 500 });
}

/* AUTHORIZATION HAS TO BE IN Allow-Headers. Sending that header is what makes
   a request non-simple, so the browser sends a preflight first and refuses to
   send the real one unless the preflight names every header it is about to
   use. Leaving it out does not produce a 401 or a CORS message in the
   response — the request never leaves the browser at all, and `fetch` rejects
   with the maximally unhelpful "Failed to fetch". Which is exactly how this
   shipped. */
const cors = (origin) => (origin ? {
  "Access-Control-Allow-Origin": origin,
  /* If-None-Match has to be allowed through or the browser strips it and every
     reply is a fresh 200 — the cache would look implemented and do nothing. */
  "Access-Control-Allow-Headers": "content-type, authorization, if-none-match",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Credentials": "true",
  /* ...and ETag has to be EXPOSED, or script on another origin cannot read it
     back off the response to send next time. */
  "Access-Control-Expose-Headers": "etag",
  Vary: "Origin",
} : {});

const json = (body, status, origin, request) => {
  const { text, etag } = taggedBody(body);
  const base = { "content-type": "application/json", ...cors(origin) };
  /* THE SAME ANSWER, NOT SENT AGAIN. The console holds the last reply and its
     tag; when nothing has changed this is a few hundred bytes instead of a few
     hundred kilobytes, and the browser skips parsing what it already has. */
  if (cacheable(request?.method, status)) {
    if (matches(request?.headers?.get("if-none-match"), etag))
      return new Response(null, { status: 304, headers: { ETag: etag, ...cors(origin) } });
    return new Response(text, { status, headers: { ...base, ETag: etag } });
  }
  return new Response(text, { status, headers: base });
};

/* ── the nightly jobs ────────────────────────────────────────────────────
   The whole point of moving off a laptop: these used to need a machine that
   was awake at 2am, so the sync depended on somebody not shutting their lid.

   ONE CRON PER JOB, told apart by the schedule that fired it. Cloudflare gives
   the cron expression and nothing else, so it is the only thing to switch on —
   which means the strings here and in wrangler.toml have to match exactly, and
   a mismatch is a job that silently never runs. Hence the log line naming what
   was matched, and the complaint when nothing was.

   IMPORTED LAZILY. A scheduled Worker and a fetch Worker are the same bundle,
   so a top-level import of the sync would be parsed on the path of every save
   an associate makes. */
/* The sync and the rollup rewrite tables behind this server's back — and the
   sync can change company rollups a delta cannot see — so each is followed by a
   rebuild of the copies it touched. */
/* THE CALENDAR BLOCKS (scripts/call-invites.mjs), after every contacts sync:
   the invite for each call-back set or moved since the last run. Replaced the
   "Kylas Sync" Apps Script, which stopped on 31 Oct. Its own failure never
   fails the sync it rides on. */
const calendar = async (env, log) => {
  try { return await (await import("../scripts/call-invites.mjs")).run({ env, log, store: storeFor(env) }); }
  catch (e) { log(`! call invites: ${String(e.message).slice(0, 160)}`); return { error: String(e.message).slice(0, 160) }; }
};
const JOBS = {
  sync: async (env, log) => {
    /* The invites never wait on the sync's fate (2026-12-08: with the base
       full, every sync threw at its first Airtable write and the calendar
       step after it never ran — nobody got a call-back invite). */
    let out;
    try { out = await (await import("../scripts/sync-kylas.mjs")).run({ env, log, apply: true }); }
    catch (e) { return { error: String(e.message).slice(0, 200), calendar: await calendar(env, log) }; }
    return { ...out, after: await (await handlers(env, log)).maintain({ rebuild: true }), calendar: await calendar(env, log) };
  },
  /* HOURLY, AND CONTACTS ONLY. A stage changed straight in Kylas becomes a
     Stage Transition only when the sync sees it, and with one sync a day the
     ladder could be fifteen hours behind the work — an associate's morning
     showed up tomorrow. Contacts are incremental, so this is a couple of
     requests in a quiet hour; the company crawl is not, and stays nightly. */
  syncFast: async (env, log) => {
    let out;
    try { out = await (await import("../scripts/sync-kylas.mjs")).run({ env, log, apply: true, only: "contacts" }); }
    catch (e) { return { error: String(e.message).slice(0, 200), calendar: await calendar(env, log) }; }
    /* NOT a rebuild (2026-11-03): marking Contacts stale every hour rewrote all
       ~37k rows into D1 every hour — ~100M rows written a month, $51 on the
       October invoice. The contacts the sync changed reach the copy through
       the mirror's delta; the nightly sync still rebuilds. */
    return { ...out, after: await (await handlers(env, log)).maintain(), calendar: await calendar(env, log) };
  },
  rollup: async (env, log) => {
    const out = await (await import("../scripts/rollup-calls.mjs")).run({
      env, log, apply: true, retainDays: Number(env.CALL_RETAIN_DAYS || 30) });
    /* And the push log, to its 30 days — Airtable's 50,000-record cap. */
    const { createAirtable } = await import("../scripts/airtable.mjs");
    out.pushLog = await (await import("../scripts/push-log.mjs")).trimPushLog(
      createAirtable(env.AIRTABLE_PAT, env.AIRTABLE_BASE, { log: () => {} }),
      { days: Number(env.PUSH_LOG_RETAIN_DAYS || 30), log });
    /* Focus History: written, never read — 30 days (compact-history.mjs). */
    out.focusHistory = await (await import("../scripts/push-log.mjs")).trimOld(
      createAirtable(env.AIRTABLE_PAT, env.AIRTABLE_BASE, { log: () => {} }), "Focus History", "Changed At",
      { days: Number(env.FOCUS_HISTORY_RETAIN_DAYS || 30), log });
    return { ...out, after: await (await handlers(env, log)).maintain({
      rebuild: true, only: ["Call Log", "Call Rollup"] }) };
  },
  /* THE OTHER DIRECTION, once a night, after the sync. The call-back and the
     offsite quarter the console derived, pushed onto the Kylas contact — for
     the contacts saved before 1.29 wrote them, and for any whose quarter has
     since moved. Two fields and no more: Kylas owns the stage, the name and
     the phone, and a nightly job overwriting those from a copy is how a CRM
     loses an edit made in the CRM. A contact that already agrees is not
     written, so this is expensive once and nearly free afterwards. */
  /* DRY UNTIL SOMEBODY SAYS OTHERWISE. PUSH_APPLY is not a style preference:
     this job writes to every contact in the base, its first run is the one
     nobody is watching, and a PUT on this API replaces the record. So the
     schedule starts by REPORTING what it would change — the run shows up in
     `wrangler tail` with its counts and a dozen examples — and writes only
     once wrangler.toml says PUSH_APPLY = "1".
     PUSH_LIMIT caps the first real pass, so a mistake is a hundred contacts
     and not nine thousand. */
  push: async (env, log) => (await import("../scripts/push-kylas.mjs")).run({
    env, log,
    apply: String(env.PUSH_APPLY || "") === "1",
    limit: Number(env.PUSH_LIMIT || 0) || Infinity,
    reads: Number(env.PUSH_READS || 0) || Infinity,
  }),
  /* HOURLY, AND IT HAS TO BE. The Kylas dialler app is the only place a real
     call length exists, and `GET /v1/call-logs?size=N` is the only read that
     serves more than the latest ten — no paging, no sort, no date filter. So
     a run can only ever see the newest N logs, and anything that arrived
     beyond that window between two runs is lost for ever. Hourly at 300-600
     calls a day keeps the windows overlapping with a wide margin; the import
     says so loudly if one ever does not (see the gap check in the script).
     Idempotent on the Kylas log id, so an overlap costs nothing. */
  dialler: async (env, log) => {
    const out = await (await import("../scripts/import-dialler-calls.mjs")).run({
      env, log, apply: true, size: Number(env.DIALLER_SIZE || 1000) });
    /* Hourly, so the delta brings the new calls in, not a rebuild (see syncFast). */
    return { ...out, after: await (await handlers(env, log)).maintain() };
  },
  /* Every few minutes. Idle, it asks nothing of Airtable or Kylas. */
  maintain: async (env, log) => (await handlers(env, log)).maintain(),
  snapshot: async (env, log) =>
    (await import("../scripts/snapshot.mjs")).run({ env, log }),
};

export default {
  async scheduled(event, env, ctx) {
    const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
    const byCron = new Map([
      [String(env.CRON_SYNC || ""), "sync"],
      [String(env.CRON_SYNC_FAST || ""), "syncFast"],
      [String(env.CRON_DIALLER || ""), "dialler"],
      [String(env.CRON_ROLLUP || ""), "rollup"],
      [String(env.CRON_SNAPSHOT || ""), "snapshot"],
      [String(env.CRON_PUSH || ""), "push"],
      [String(env.CRON_MAINTAIN || ""), "maintain"],
    ].filter(([cron]) => cron));
    const which = byCron.get(event.cron) || "";

    if (!which || !JOBS[which]) {
      /* Naming both sides, because the failure this guards against is a
         schedule edited in one place and not the other, and its symptom is a
         job that simply never happens. */
      log(`! cron "${event.cron}" matches no job. wrangler.toml has ` +
          `CRON_SYNC=${env.CRON_SYNC || "(unset)"} CRON_ROLLUP=${env.CRON_ROLLUP || "(unset)"} ` +
          `CRON_SNAPSHOT=${env.CRON_SNAPSHOT || "(unset)"} CRON_PUSH=${env.CRON_PUSH || "(unset)"} ` +
          `CRON_SYNC_FAST=${env.CRON_SYNC_FAST || "(unset)"} ` +
          `CRON_DIALLER=${env.CRON_DIALLER || "(unset)"} ` +
          `CRON_MAINTAIN=${env.CRON_MAINTAIN || "(unset)"}`);
      return;
    }

    const started = Date.now();
    log(`cron ${event.cron} -> ${which}`);
    /* waitUntil, so the run is not cut short when this function returns. The
       jobs are mostly SLEEPING — both APIs are rate limited and every request
       waits its turn — and wall time is not CPU time. */
    ctx.waitUntil((async () => {
      try {
        const out = await JOBS[which](env, log);
        log(`${which} finished in ${((Date.now() - started) / 1000).toFixed(1)}s ` +
            `${JSON.stringify(out || {}).slice(0, 200)}`);
      } catch (e) {
        /* Rethrown after logging: Cloudflare counts a thrown scheduled event
           as a failed run, and a failed run is visible in the dashboard.
           Swallowing it here would make a broken sync look like a healthy one
           that found nothing to do. */
        log(`! ${which} FAILED after ${((Date.now() - started) / 1000).toFixed(1)}s: ${e.message}`);
        throw e;
      }
    })());
  },

  async fetch(request, env, ctx) {
    /* Cloudflare's log is the console, and a line without a timestamp is
       useless in a tail. Matching the Node shell's format so the two are
       readable the same way. */
    const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
    const url = new URL(request.url);

    /* Answered only for the origin we expect. An unexpected origin gets no
       CORS headers at all, so the browser refuses it — which is the correct
       outcome and not something to spend a friendly error on. */
    const from = request.headers.get("Origin") || "";
    const allowed = String(env.ALLOWED_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
    const origin = allowed.includes(from) ? from : "";

    if (request.method === "OPTIONS")
      return new Response(null, { status: origin ? 204 : 403, headers: origin ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "content-type, authorization",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      } : undefined });

    /* THE PRIVACY POLICY, public. The Chrome Web Store needs a URL anyone can
       open, and it holds nothing but PRIVACY.md — so it is answered before
       sign-in, and it is the only thing that is. */
    if (url.pathname === "/privacy" && request.method === "GET")
      return new Response(privacyPage(PRIVACY), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" } });

    /* BEFORE ANYTHING ELSE. Not after the route lookup, and not inside the
       handlers: an unauthenticated request must not reach code that holds a
       Kylas key, even code that would only have 404ed. */
    let caller;
    try {
      caller = await authenticate(request, env, log);
    } catch (e) {
      return json({ error: e.message }, e.status || 401, origin);
    }

    let routes, building;
    try {
      ({ routes, building } = await handlers(env, log));
    } catch (e) {
      log(`! could not start: ${e.message}`);
      return json({ error: e.message }, 500, origin);
    }

    const handler = routes[url.pathname];
    if (!handler) return json({ error: "not found", routes: Object.keys(routes) }, 404, origin);

    try {
      let parsed = {};
      if (request.method !== "GET") {
        const raw = await request.text();
        if (raw) {
          try { parsed = JSON.parse(raw); }
          catch { throw Object.assign(new Error("the request body is not valid JSON"), { status: 400 }); }
        }
      }
      /* A request whose client stopped waiting is cancelled by Cloudflare,
         and the report build inside it with it. Registered here, the work
         runs on (Cloudflare allows it a further thirty seconds) and a finished
         report is kept for the next request instead of thrown away. */
      const pending = REQUEST.run({ caller }, () => handler(url, parsed));
      ctx?.waitUntil?.(pending.catch(() => {}));
      /* EVERYTHING LEFT RUNNING, UNTIL THERE IS NOTHING LEFT — including work
         that other background work starts later (a queued save starts its
         Airtable writes, which start the read-back of two records). Work not
         covered here is cancelled when the request ends, and on this runtime a
         cancelled request's half-finished fetch is never settled: anything
         queued behind it on the same client waits for ever. That jammed the
         whole instance's Airtable access the first time it happened. */
      ctx?.waitUntil?.((async () => {
        await pending.catch(() => {});
        for (let i = 0; i < 20; i++) {
          const left = building?.() || [];
          if (!left.length) break;
          await Promise.allSettled(left);
        }
      })());
      return json(await pending, 200, origin, request);
    } catch (e) {
      const status = e.status || 502;
      log(`! ${url.pathname} ${status} ${e.message}`);
      return json({ error: e.message, problems: e.problems, ...(e.building ? { building: true } : {}) }, status, origin);
    }
  },
};

/* Just enough Markdown for PRIVACY.md: headings, lists, paragraphs, bold,
   italics, code. Escaped first, so nothing in the file is taken as HTML. */
function privacyPage(md) {
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/(^|\W)_(.+?)_(?=\W|$)/g, "$1<i>$2</i>");
  const out = [];
  let para = [], list = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`);
    para = []; list = [];
  };
  for (const line of md.split("\n")) {
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) { flush(); out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (li) { if (para.length) { const p = para; para = []; out.push(`<p>${inline(p.join(" "))}</p>`); } list.push(li[1]); continue; }
    if (!line.trim()) { flush(); continue; }
    if (list.length) flush();
    para.push(line.trim());
  }
  flush();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Privacy policy — Enout BD Call Console</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;color:#1C1B2E;background:#fff}
h1{font-size:28px}h2{font-size:20px;margin-top:32px}code{background:#F5F5F8;padding:1px 4px;border-radius:4px}
@media(prefers-color-scheme:dark){body{background:#12111B;color:#ECEBF5}code{background:#211F2F}}</style>
</head><body>${out.join("\n")}</body></html>`;
}
