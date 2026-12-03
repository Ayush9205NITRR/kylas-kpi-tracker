#!/usr/bin/env node
/* SEND CALL-BACK INVITES NOW, FOR NAMED BDs ONLY.
 *
 * Ayush, 2026-12-03: Akash, Hammad and Snowveena got no invites (the old Apps
 * Script's owner list lacked them). This runs the Worker's own invite code
 * (call-invites.mjs) from the laptop, limited to those owners, for every
 * call-back from today on.
 *
 *   node --env-file=.env.local scripts/invite-now.mjs --emails sriram.akash@enout.in,hammad.alam@enout.in,snowveena@enout.in
 *        dry run: lists what would be sent
 *   ... --apply     sends them
 *
 * Needs KYLAS_KEY, MAIL_SMTP_USER and MAIL_SMTP_PASS (the automations@enout.in
 * app password) in .env.local. Looks back --days (default 60) for changed
 * contacts; past call-backs are skipped. Does not touch the Worker's store.
 */
import tls from "node:tls";
import { Duplex } from "node:stream";
import { createClient } from "./kylas.mjs";
import { run } from "./call-invites.mjs";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : d; };
const APPLY = argv.includes("--apply");
const EMAILS = String(arg("emails", "")).toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
const DAYS = Number(arg("days", "60"));
if (!EMAILS.length) { console.error("--emails a@enout.in,b@enout.in"); process.exit(1); }
if (!process.env.KYLAS_KEY) { console.error("Set KYLAS_KEY (run with --env-file=.env.local)."); process.exit(1); }
if (APPLY && (!process.env.MAIL_SMTP_USER || !process.env.MAIL_SMTP_PASS)) {
  console.error("Sending needs MAIL_SMTP_USER and MAIL_SMTP_PASS in .env.local (the automations@enout.in app password)."); process.exit(1);
}

const kylas = createClient(process.env.KYLAS_KEY, { log: () => {}, base: process.env.KYLAS_BASE || "https://api.kylas.io" });
const users = (await kylas.users([])).users || [];
const ids = [];
for (const e of EMAILS) {
  const u = users.find((x) => String(x.email || "").toLowerCase() === e);
  if (!u) { console.error(`No Kylas user with email ${e}. Nothing sent.`); process.exit(1); }
  console.log(`Owner: ${u.name} · ${u.email} · user ${u.id}`);
  ids.push(String(u.id));
}

/* The SMTP client speaks web streams (it was written for cloudflare:sockets). */
const connect = (host, port) => new Promise((res, rej) => {
  const s = tls.connect({ host, port, servername: host }, () => {
    const { readable, writable } = Duplex.toWeb(s);
    res({ readable, writable, opened: Promise.resolve(), close: async () => s.end() });
  });
  s.once("error", rej);
});
const mem = new Map();
const store = { get: async (k) => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); } };

const out = await run({
  env: { ...process.env, CALENDAR_INVITES: "1", CALL_INVITE_CC: process.env.CALL_INVITE_CC || "ayush@enout.in" },
  log: console.log, store, kylas, apply: APPLY, connect, max: 500, onlyOwners: ids,
  since: new Date(Date.now() - DAYS * 86400e3).toISOString(),
});
console.log(`\n${APPLY ? "Sent" : "Would send"}: ${out.sent} · past call-backs skipped: ${out.past} · failed: ${out.failed || 0}`);
for (const e of out.examples || []) console.log(`  ${e}`);
if (!APPLY) console.log("\nDry run — nothing sent. Add --apply to send.");
