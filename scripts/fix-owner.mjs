#!/usr/bin/env node
/* WHY A BD'S CONTACTS SHOW "(unassigned)" IN KYLAS, AND THE FIX.
 *
 * Ayush, 2026-12-03: Akash Sriram gets no call-back invites. The invites go to
 * the contact's OWNER IN KYLAS, and his contacts read "Owner - (unassigned)",
 * while the console says "Akash Sriram (New)". The console's owner is the name
 * saved in Airtable; Kylas' owner is a separate field this console never sets
 * on a save. This script shows who Kylas actually has on those contacts, and
 * moves them to the right user.
 *
 *   node --env-file=.env.local scripts/fix-owner.mjs --email sriram.akash@enout.in --name "Akash Sriram (New)"
 *        dry run: who owns them in Kylas today, grouped — nothing written
 *   ... --apply --limit 1      move one contact, then look at it in Kylas
 *   ... --apply                move the rest
 *
 * WHICH CONTACTS: every Airtable contact whose Owner is --name (the console's
 * owner). WHO TO: the ACTIVE Kylas user whose email is --email; refused if
 * there is none or it is inactive. HOW: PUT /v1/contacts/{id}/owner {ownerId}
 * (the one-field endpoint, never a whole-record PUT), each read back.
 * A contact Kylas already has on that user is skipped. Ids only in the log.
 */
import { createClient, toUser } from "./kylas.mjs";

const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : d; };
const EMAIL = String(arg("email", "")).toLowerCase().trim();
const NAME = String(arg("name", "")).trim();
const APPLY = argv.includes("--apply");
const LIMIT = Number(arg("limit", "0")) || Infinity;
for (const k of ["KYLAS_KEY", "AIRTABLE_PAT"]) if (!process.env[k]) { console.error(`Set ${k} (run with --env-file=.env.local).`); process.exit(1); }
if (!EMAIL || !NAME) { console.error('--email <kylas user email> --name "<owner name as the console shows it>"'); process.exit(1); }

const kylas = createClient(process.env.KYLAS_KEY, { log: () => {}, base: process.env.KYLAS_BASE || "https://api.kylas.io" });
const call = kylas.raw;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idOf = (v) => (v && typeof v === "object" ? v.id : v) ?? null;

/* ── the target user ─────────────────────────────────────────────── */
const dir = (await kylas.users([]).catch(() => ({ users: [] }))).users || [];
const hits = dir.filter((u) => String(u.email || "").toLowerCase() === EMAIL);
if (hits.length !== 1) { console.error(`Kylas has ${hits.length} user(s) with email ${EMAIL}. Check Settings → Users. Nothing written.`); process.exit(1); }
const target = hits[0];
if (target.active === false) { console.error(`${EMAIL} (user ${target.id}) is INACTIVE in Kylas — activate it first. Nothing written.`); process.exit(1); }
console.log(`Target: user ${target.id} · ${target.name} · ${target.email} · active=${target.active}`);

/* ── the contacts the console says are theirs ────────────────────── */
const AT = (process.env.AIRTABLE_API || "https://api.airtable.com").replace(/\/$/, "");
const BASE = process.env.AIRTABLE_BASE_ID || "appEwJu0bleHh9b8t";
const ids = new Set();
let offset = "";
do {
  const q = new URLSearchParams({ pageSize: "100", filterByFormula: `{Owner}=${JSON.stringify(NAME)}` });
  q.append("fields[]", "Kylas Contact ID");
  if (offset) q.set("offset", offset);
  let r;
  for (let i = 0; i < 6; i++) {
    r = await fetch(`${AT}/v0/${BASE}/Contacts?${q}`, { headers: { authorization: `Bearer ${process.env.AIRTABLE_PAT}` } });
    if (r.status !== 429) break;
    await sleep(1000 * 2 ** i);
  }
  if (!r.ok) { console.error(`Airtable refused: ${r.status}`); process.exit(1); }
  const page = await r.json();
  for (const rec of page.records || []) { const k = String(rec.fields?.["Kylas Contact ID"] ?? "").trim(); if (/^\d+$/.test(k)) ids.add(k); }
  offset = page.offset || "";
  await sleep(220);
} while (offset);
console.log(`Contacts the console has on "${NAME}": ${ids.size}`);

/* ── who Kylas has on them (the "why") ───────────────────────────── */
const users = new Map(dir.map((u) => [String(u.id), u]));
async function userOf(id) {
  if (!id) return null;
  if (!users.has(id)) { let u = null; try { u = toUser(await call("GET", `/v1/users/${id}`)); } catch { /* unknown */ } users.set(id, u); }
  return users.get(id);
}
const rows = [];
for (const id of ids) {
  let rec = null;
  try { rec = await call("GET", `/v1/contacts/${id}`); } catch (e) { rows.push({ id, owner: "?", err: String(e.message).slice(0, 80) }); continue; }
  rows.push({ id, owner: String(idOf(rec?.ownerId) ?? idOf(rec?.ownedBy) ?? "") });
  await sleep(120);
}
const byOwner = new Map();
for (const r of rows) byOwner.set(r.owner, (byOwner.get(r.owner) || 0) + 1);
console.log(`\nWho Kylas has as the owner today:`);
for (const [o, n] of [...byOwner].sort((a, b) => b[1] - a[1])) {
  const u = o && o !== "?" ? await userOf(o) : null;
  const who = o === "" ? "(no owner)" : o === "?" ? "(could not read)" : u ? `${u.name} <${u.email}> · ${u.active === false ? "INACTIVE" : "active"}` : `user ${o} (not in the directory)`;
  console.log(`  ${String(n).padStart(4)}  ${o === target.id ? "✓ already right · " : ""}${who}`);
}
const todo = rows.filter((r) => r.owner !== target.id && r.owner !== "?");
console.log(`\nTo move to ${target.name}: ${todo.length}`);
if (!APPLY) { console.log("Dry run — nothing written. Add --apply --limit 1 to move one."); process.exit(0); }

/* ── move ────────────────────────────────────────────────────────── */
let moved = 0; const stuck = [];
for (const r of todo.slice(0, LIMIT)) {
  try {
    await call("PUT", `/v1/contacts/${r.id}/owner`, { ownerId: Number(target.id) });
    const back = await call("GET", `/v1/contacts/${r.id}`);
    if (String(idOf(back?.ownerId) ?? idOf(back?.ownedBy) ?? "") === target.id) moved++;
    else stuck.push(`${r.id} (reads back ${idOf(back?.ownerId) ?? "?"})`);
  } catch (e) { stuck.push(`${r.id} (${String(e.message).slice(0, 90)})`); }
  await sleep(250);
}
console.log(`Moved ${moved}. ${stuck.length ? `Not moved: ${stuck.join(", ")}` : "None stuck."}`);
if (moved && LIMIT !== Infinity) console.log(`Check contact ${todo[0].id} in Kylas, then run again with --apply (no --limit).`);
