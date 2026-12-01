#!/usr/bin/env node
/* AHM compile: October + November, team and per rep, by the CONSOLE's own
 * definitions — it calls the same /report route the ladder reads, so every
 * number here equals the console's.
 *
 *   node --env-file=.env.local scripts/ahm-compile.mjs > ahm.md
 *   MONTHS=2026-10,2026-11 node --env-file=.env.local scripts/ahm-compile.mjs
 *
 * Read only. Needs KYLAS_KEY and AIRTABLE_PAT (from .env.local).
 */
import { readFileSync } from "node:fs";
import { createHandlers } from "./handlers.mjs";
import { memoryStore } from "./store.mjs";

const vars = {};
let inVars = false;
for (const line of readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8").split(/\r?\n/)) {
  if (/^\[/.test(line)) { inVars = /^\[vars\]/.test(line); continue; }
  const m = inVars && line.match(/^([A-Z_]+)\s*=\s*"(.*)"\s*$/);
  if (m) vars[m[1]] = m[2];
}
const env = { ...vars, ...process.env, AUTH: "none" };
for (const k of ["KYLAS_KEY", "AIRTABLE_PAT"]) if (!env[k]) { console.error(`Set ${k} (run with --env-file=.env.local).`); process.exit(1); }
const { routes } = await createHandlers({ env, store: memoryStore(), log: () => {} });

const MONTHS = String(process.env.MONTHS || "2026-10,2026-11").split(",");
const lastDay = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
const per = (a, b) => (b ? Math.round(a / b) : "—");
const hm = (s) => `${Math.floor((s || 0) / 3600)}h${String(Math.round(((s || 0) % 3600) / 60)).padStart(2, "0")}m`;
const median = (xs) => { const v = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!v.length) return "—";
  const i = v.length >> 1; return v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2); };

const HEAD = "| Rep | Calls | Connected | Connect % | Talk | Worked | Picked | Picked % | Right POC | Calls/RPOC | RPOC % of worked | Discovery | SQL Booked | SQL Done | SQL |\n" +
             "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|";
const row = (name, r) => `| ${name} | ${r.calls} | ${r.connects} | ${pct(r.connects, r.calls)} | ${hm(r.talkSeconds)} | ${r.worked} | ${r.picked} | ` +
  `${pct(r.picked, r.worked)} | ${r.right} | ${per(r.calls, r.right)} | ${pct(r.right, r.worked)} | ${r.discovery} | ${r.booked} | ${r.done} | ${r.sql} |`;

const out = [`# BD KPI — compiled view (console definitions)`, ``,
  `Generated ${new Date().toISOString().slice(0, 16)}Z from the console's /report route. Team = everyone ticked In Funnel.`, ``];
const summary = [];
for (const ym of MONTHS) {
  const r = await routes["/report"](new URL(`http://local/report?period=month&owner=all&from=${ym}-01&to=${lastDay(ym)}`));
  if (r.error) { out.push(`## ${ym}\n\n**Error:** ${r.error}\n`); continue; }
  const t = r.totals, reps = r.byOwner || [];
  summary.push([ym, t]);
  out.push(`## ${ym}`, ``, HEAD);
  for (const o of reps) out.push(row(o.owner || o.name, o));
  out.push(row("**Team**", t));
  const med = (k) => median(reps.map((o) => o[k]));
  out.push(`| *Team median* | ${med("calls")} | ${med("connects")} | | | ${med("worked")} | ${med("picked")} | | ${med("right")} | ` +
           `${median(reps.map((o) => (o.right ? o.calls / o.right : NaN)).map(Math.round))} | | ${med("discovery")} | ${med("booked")} | ${med("done")} | ${med("sql")} |`, ``);
  const avgConn = t.calls ? t.connects / t.calls : 0, avgCpr = t.right ? t.calls / t.right : Infinity;
  const below = reps.filter((o) => o.calls >= 50).map((o) => {
    const g = [];
    if (o.calls && o.connects / o.calls < avgConn - 0.05) g.push(`connect ${pct(o.connects, o.calls)} vs ${pct(t.connects, t.calls)}`);
    if (!o.right) g.push(`0 Right POC`); else if (o.calls / o.right > avgCpr * 1.2) g.push(`${per(o.calls, o.right)} calls/RPOC vs ${per(t.calls, t.right)}`);
    return g.length ? `- **${o.owner || o.name}**: ${g.join("; ")}` : null;
  }).filter(Boolean);
  if (below.length) out.push(`Below team average:`, ...below, ``);
  if (r.excluded?.length) out.push(`Not counted (not In Funnel): ${r.excluded.join(", ")}`, ``);
}
if (summary.length > 1) {
  out.push(`## Month on month (team)`, ``, `| Metric | ${summary.map(([m]) => m).join(" | ")} |`, `|---|${summary.map(() => "---:").join("|")}|`);
  for (const k of ["calls", "connects", "worked", "picked", "right", "discovery", "booked", "done", "sql"])
    out.push(`| ${k} | ${summary.map(([, t]) => t[k]).join(" | ")} |`);
  out.push(`| calls / Right POC | ${summary.map(([, t]) => per(t.calls, t.right)).join(" | ")} |`);
  const q = summary.reduce((a, [, t]) => { for (const k in t) if (typeof t[k] === "number") a[k] = (a[k] || 0) + t[k]; return a; }, {});
  out.push(``, `**Q4 to date:** ${q.calls} calls, ${q.right} Right POC, ${q.booked} SQL meetings booked, ${q.done} done, ${q.sql} SQL. ` +
           `(Worked/Picked are per-period and are not summed across months.)`);
}
console.log(out.join("\n"));
process.exit(0);
