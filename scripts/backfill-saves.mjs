#!/usr/bin/env node
/* PUT BACK THE AIRTABLE HALF OF SAVES THE BASE REFUSED.
 *
 * Ayush, 2026-12-03: the base hit its 50,000-record cap at 17:46 IST. Every
 * save after that reached Kylas but not Airtable (TOO_MANY_RECORDS), and a
 * save whose Kylas write landed is "done", so nothing retried the Airtable
 * half. The hourly sync brings the STAGES back from Kylas; the Call Log rows
 * (calls dialled, connected) only a save writes, so they stayed missing.
 *
 * The Worker's save queue (D1 table save_jobs) keeps every save's full body
 * for 7 days. This reads the ones whose result says Airtable failed and runs
 * the same Airtable write the save runs (syncContact), with the same
 * normalisation (checkContact). Call Log upserts on its idempotency Key, so a
 * re-run, or a save that did land, is never counted twice.
 *
 *   node --env-file=.env.local scripts/backfill-saves.mjs --since "2026-12-03T17:40"     dry run
 *   ... --apply                                                                          write
 *
 * --since is IST. Reads D1 through `npx wrangler d1 execute --remote` (your
 * wrangler login), writes Airtable with AIRTABLE_PAT. Needs free room in the
 * base: run rollup-calls first.
 */
import { execFileSync } from "node:child_process";
import { createAirtable, syncContact } from "./airtable.mjs";
import { checkContact } from "./fields.mjs";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : d; };
const APPLY = argv.includes("--apply");
const SINCE = arg("since", "");
const DB = arg("db", "enout-bd");
if (!SINCE) { console.error('--since "YYYY-MM-DDTHH:MM" (IST)'); process.exit(1); }
if (!process.env.AIRTABLE_PAT) { console.error("Set AIRTABLE_PAT (run with --env-file=.env.local)."); process.exit(1); }
const sinceMs = Date.parse(`${SINCE}:00+05:30`);
if (!Number.isFinite(sinceMs)) { console.error(`--since ${SINCE} is not a date`); process.exit(1); }

const sql = `SELECT id, body, result, created_at FROM save_jobs WHERE state = 'done' AND created_at >= ${sinceMs} ` +
            `AND result LIKE '%airtableError%' ORDER BY seq`;
const raw = execFileSync("npx", ["wrangler", "d1", "execute", DB, "--remote", "--json", "--command", sql],
  { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "inherit"] });
const rows = (JSON.parse(raw)?.[0]?.results) || [];
console.log(`${rows.length} save(s) since ${SINCE} IST whose Airtable write failed`);

const byOwner = new Map();
const jobs = [];
for (const r of rows) {
  const body = JSON.parse(r.body || "{}"), result = JSON.parse(r.result || "{}");
  const gate = checkContact(body.contact || {}, { allowNoPhone: true });
  const c = { ...(gate.contact || body.contact), kid: result.kid || body.contact?.kid };
  if (!c.kid) continue;
  const call = body.call ? { ...body.call, createdHere: result.created } : body.call;
  jobs.push({ id: r.id, c, call, why: String(result.airtableError || "").slice(0, 60) });
  byOwner.set(c.owner || "(no owner)", (byOwner.get(c.owner || "(no owner)") || 0) + 1);
}
for (const [o, n] of [...byOwner].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${o}`);
if (!APPLY) { console.log("\nDry run — nothing written. Add --apply."); process.exit(0); }

const at = createAirtable(process.env.AIRTABLE_PAT, process.env.AIRTABLE_BASE || "appEwJu0bleHh9b8t", { log: () => {} });
let ok = 0; const failed = [];
for (const j of jobs) {
  try { await syncContact(at, j.c, j.call, { log: () => {} }); ok++; }
  catch (e) {
    failed.push(`${j.id} (${String(e.message).slice(0, 80)})`);
    if (/TOO_MANY_RECORDS/.test(String(e.message))) { console.log("Base is full again — stopping. Free room, then re-run (it is safe)."); break; }
  }
}
console.log(`\nWritten: ${ok} · failed: ${failed.length}${failed.length ? `\n  ${failed.slice(0, 10).join("\n  ")}` : ""}`);
console.log("Then press Sync now in the console: it reads a copy of the base, and this wrote to Airtable directly.");
