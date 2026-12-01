#!/usr/bin/env node
/* AHM funnel drops: for each month, WHERE the funnel loses companies, by the
 * console's own /report stage mixes, plus the score slab and employee size of
 * the accounts picked. Same numbers as the console's Worked/Picked stage split
 * and its "Worked accounts by size / score" tables.
 *
 *   node --env-file=.env.local scripts/ahm-funnel.mjs > funnel.md
 *   EXCLUDE_2026_11="Akash Sriram (New),Hammad Alam" (default, see below)
 *
 * Read only. Needs KYLAS_KEY and AIRTABLE_PAT.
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
const EXCLUDE = {
  "2026-11": String(process.env.EXCLUDE_2026_11 ?? "Akash Sriram (New),Hammad Alam").split(",").map((s) => s.trim()).filter(Boolean),
};
const lastDay = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
const NOT_CONN = /CNC|could not connect|yet to be mined|YET_TO_BE_MINED/i;
const RPOC_UP = /right poc|discovery|active requirement|sql|ghosted|no-show|no show|DISCOVERY|ACTIVE_REQUIREMENT|SQL/i;
const add = (into, from) => { for (const [k, v] of Object.entries(from || {})) into[k] = (into[k] || 0) + v; return into; };
const first = (s) => String(s || "").split(" ")[0];

/* The account list, for score and size — exactly what the console's Accounts
   tab holds. */
const all = await routes["/companies"](new URL("http://local/companies?owner=all"));
const cos = Array.isArray(all) ? all : (all.companies || []);
const byId = new Map(cos.map((c) => [String(c.id), c]));
const scoreOf = (c) => { const v = Number(c?.enrich?.pri); return Number.isFinite(v) && v > 0 ? v : null; };
const scored = cos.map(scoreOf).filter((v) => v != null).sort((a, b) => b - a);
const at = (p) => scored[Math.min(scored.length - 1, Math.floor(scored.length * p))];
const A = at(0.10), B = Math.min(at(0.30), A - 1), C = Math.min(at(0.60), B - 1);
const SLABS = [["Top", A, scored[0]], ["High", B, A - 1], ["Mid", C, B - 1], ["Low", scored.at(-1), C - 1]].filter(([, lo, hi]) => hi >= lo);
const slabOf = (c) => { const v = scoreOf(c); if (v == null) return "No score"; const s = SLABS.find(([, lo]) => v >= lo) || SLABS.at(-1); return `${s[0]} · ${s[1]}–${s[2]}`; };
const SIZE_ORDER = ["1-10", "11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001-10000", "10000+"];
const sizeOf = (c) => { const v = c?.enrich?.emp; return v && !/unknown/i.test(v) ? String(v) : "Unknown"; };
const sizeRank = (k) => { const i = SIZE_ORDER.findIndex((s) => k.replace(/\s/g, "").startsWith(s)); return i < 0 ? 99 : i; };

const out = [`# BD funnel drops — where companies are lost (console definitions)`, ``,
  `Generated ${new Date().toISOString().slice(0, 16)}Z. **Worked stages** = the stage each worked company stood at by month end. ` +
  `**Picked stages** = the stage each picked company stood at. Score slabs are cut from the whole book (Top = top 10% of scores, High = next 20%, Mid = next 30%, Low = rest).`, ``];

for (const ym of MONTHS) {
  const r = await routes["/report"](new URL(`http://local/report?period=month&owner=all&from=${ym}-01&to=${lastDay(ym)}`));
  if (r.error || !r.current) { out.push(`## ${ym}\n\n**Error:** ${r.error || "no period"}\n`); continue; }
  const ex = new Set(EXCLUDE[ym] || []);
  const people = (r.currentByOwner || []).filter((p) => !ex.has(p.owner) && (p.worked || p.calls));
  const T = { worked: 0, picked: 0, right: 0, workedStages: {}, pickedStages: {}, cos: [] };
  for (const p of people) {
    T.worked += p.worked; T.picked += p.picked; T.right += p.right;
    add(T.workedStages, p.workedStages); add(T.pickedStages, p.pickedStages); T.cos.push(...(p.cos || []));
  }
  out.push(`## ${ym}${ex.size ? ` (excluding ${[...ex].join(", ")})` : ""}`, ``,
    `| Step | Companies | Conversion | Lost here |`, `|---|---:|---:|---:|`,
    `| Worked | ${T.worked} | | |`,
    `| Picked | ${T.picked} | ${pct(T.picked, T.worked)} of worked | ${T.worked - T.picked} |`,
    `| Right POC | ${T.right} | ${pct(T.right, T.picked)} of picked | ${T.picked - T.right} |`, ``);

  /* Worked → Picked: the worked companies that never connected, by the stage
     they are stuck on. */
  const notConn = Object.entries(T.workedStages).filter(([s]) => NOT_CONN.test(s)).sort((a, b) => b[1] - a[1]);
  const ncTot = notConn.reduce((s, [, n]) => s + n, 0);
  out.push(`### Drop 1 · Worked → Picked: where unconnected companies sit`, ``, `| Stage | Companies | % of the drop |`, `|---|---:|---:|`,
    ...notConn.map(([s, n]) => `| ${s} | ${n} | ${pct(n, ncTot)} |`), ``);

  /* Picked → Right POC: picked companies by stage, excluding those at Right
     POC or above. */
  const stall = Object.entries(T.pickedStages).filter(([s]) => !RPOC_UP.test(s) && !NOT_CONN.test(s)).sort((a, b) => b[1] - a[1]);
  const stTot = stall.reduce((s, [, n]) => s + n, 0);
  out.push(`### Drop 2 · Picked → Right POC: where picked-but-not-qualified companies sit`, ``, `| Stage | Companies | % of the drop |`, `|---|---:|---:|`,
    ...stall.map(([s, n]) => `| ${s} | ${n} | ${pct(n, stTot)} |`), ``,
    `**Biggest single stall:** ${stall[0] ? `${stall[0][0]} (${stall[0][1]}, ${pct(stall[0][1], stTot)})` : "—"}`, ``);

  /* Per rep: their top Drop-1 and Drop-2 stage. */
  out.push(`### By rep`, ``, `| Rep | Worked | Picked | W→P | Right POC | P→RPOC | Biggest Drop-1 stage | Biggest Drop-2 stage |`,
    `|---|---:|---:|---:|---:|---:|---|---|`);
  for (const p of people.sort((a, b) => b.worked - a.worked)) {
    const d1 = Object.entries(p.workedStages || {}).filter(([s]) => NOT_CONN.test(s)).sort((a, b) => b[1] - a[1])[0];
    const d2 = Object.entries(p.pickedStages || {}).filter(([s]) => !RPOC_UP.test(s) && !NOT_CONN.test(s)).sort((a, b) => b[1] - a[1])[0];
    out.push(`| ${p.owner} | ${p.worked} | ${p.picked} | ${pct(p.picked, p.worked)} | ${p.right} | ${pct(p.right, p.picked)} | ` +
      `${d1 ? `${d1[0]} (${d1[1]})` : "—"} | ${d2 ? `${d2[0]} (${d2[1]})` : "—"} |`);
  }
  out.push(``);

  /* What was picked: score slab and size of worked accounts, and how each
     bucket converted. */
  const bucket = (fn, title, order) => {
    const m = {};
    for (const id of T.cos) {
      const c = byId.get(String(id)); const k = fn(c);
      m[k] ||= { worked: 0, picked: 0, right: 0 };
      m[k].worked++; if (c?.kpi?.picked ?? c?.picked) m[k].picked++; if (c?.kpi?.right ?? c?.right) m[k].right++;
    }
    const keys = Object.keys(m).sort(order);
    const tw = T.cos.length, tp = keys.reduce((s, k) => s + m[k].picked, 0);
    out.push(`### ${title}`, ``, `| Bucket | Worked | Picked | % of all picked | Picked % | Right POC | RPOC % of picked |`, `|---|---:|---:|---:|---:|---:|---:|`,
      ...keys.map((k) => `| ${k} | ${m[k].worked} | ${m[k].picked} | ${pct(m[k].picked, tp)} | ${pct(m[k].picked, m[k].worked)} | ${m[k].right} | ${pct(m[k].right, m[k].picked)} |`),
      `| **All** | ${tw} | ${tp} | 100% | ${pct(tp, tw)} | ${keys.reduce((s, k) => s + m[k].right, 0)} | |`, ``);
    /* Per rep share of picked accounts by bucket. */
    out.push(`| Rep | ${keys.join(" | ")} |`, `|---|${keys.map(() => "---:").join("|")}|`);
    for (const p of people) {
      const pm = {}; let n = 0;
      for (const id of p.cos || []) { const c = byId.get(String(id)); if (!(c?.kpi?.picked ?? c?.picked)) continue; const k = fn(c); pm[k] = (pm[k] || 0) + 1; n++; }
      out.push(`| ${first(p.owner)} (${n} picked) | ${keys.map((k) => (pm[k] ? `${pm[k]} · ${pct(pm[k], n)}` : "—")).join(" | ")} |`);
    }
    out.push(``);
  };
  const slabRank = (k) => ["Top", "High", "Mid", "Low", "No score"].findIndex((s) => k.startsWith(s));
  bucket(slabOf, "Picked accounts by Company Score slab", (a, b) => slabRank(a) - slabRank(b));
  bucket(sizeOf, "Picked accounts by employee size", (a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b));
}
out.push(`*Picked / Right POC on the bucket tables are each account's flags (ever), so they can differ slightly from the per-month ladder counts above.*`);
console.log(out.join("\n"));
process.exit(0);
