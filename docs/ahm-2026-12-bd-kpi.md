# BD Team KPI & December Game Plan — AHM, 2 Dec 2026

All numbers come from the console's own report (`scripts/ahm-compile.mjs`, run 1 Dec 2026), so they match the console's ladder exactly. There are no estimates.

**Definitions**
- **Team** = everyone ticked In Funnel.
- **Worked** = companies touched in the month, per period.
- **Picked** = companies that connected in the month, per period.
- **Right POC, Discovery, SQL Booked, SQL Done, SQL** = counted once per company, in the month it first reached that rung.

## 1 · Month on month (team)

| Metric | Oct | Nov | Δ |
|---|---:|---:|---:|
| Calls | 4,381 | 4,147 | −5% |
| Connected | 2,452 (56%) | 2,046 (49%) | −7 pts |
| Talk time (timed calls only) | 14h27m | 31h07m | +115% |
| Companies worked | 894 | 1,220 | +36% |
| Picked | 747 (84%) | 910 (75%) | −9 pts |
| Right POC | 88 | 82 | −7% |
| Calls / Right POC | 50 | 51 | flat |
| Discovery | 39 | 18 | **−54%** |
| SQL meeting booked | 35 | 27 | −23% |
| SQL meeting done | 33 | 14 | **−58%** |
| SQL | 23 | 7 | **−70%** |

**Q4 to date:** 8,528 calls · 170 Right POC · 62 SQL meetings booked · 47 done · 30 SQL.

**The headline:** November worked 36% more companies and reached about the same number of Right POCs. Then it lost them further down the funnel: Discovery halved, meetings held more than halved, and SQL fell from 23 to 7.

## 2 · Stage-wise bottleneck

These are stage moves logged in each month, from the Stage Transitions table. They are complete for both months.

| To stage | Oct | Nov | Rung group |
|---|---:|---:|---|
| CNC 1 / 2 / 3 + Followup-CNC | 1,425 | 1,578 | Not connected |
| Connect Later | 320 | 270 | Connected |
| Follow-up 1 / 2 / 3 | 386 | 212 | Follow-up |
| Not Interested | 238 | 204 | Exit |
| NDM + Wrong POC + Org changed | 451 | 377 | Wrong person |
| Invalid contact | 126 | 122 | Exit |
| Activation | 79 | 92 | Connected |
| MQL | 88 | 92 | MQL |
| Discovery booked / done | 13 | 5 | Discovery |
| Active Req. call booked / done / no-show | 20 | 32 | SQL meeting |
| SQL | 27 | 9 | SQL |

**Where companies were sitting at the end of November** (companies whose last call was 14–30 Nov): 307, or 34%, were parked in Follow-up (1/2/3) or Followup-CNC.

**The critical bottleneck is between Right POC and Discovery, and on to the meeting being held.**
- Right POC was flat (88 → 82), but Discovery halved (39 → 18).
- SQL meetings held fell from 33 to 14, while 27 were booked.
- Mayra alone booked 14 and held 5.

## 3 · Rep scorecard — November

| Rep | Calls | Connect % | Worked | Picked % | Right POC | Calls/RPOC | RPOC % | Disc. | SQL booked | SQL done | SQL | Talk |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Gurnoor | 722 | **29%** | 207 | 59% | **0** | — | 0% | 0 | 0 | 0 | 0 | 2h07m |
| Arshdeep | 599 | 62% | 147 | 82% | 4 | **150** | 3% | 3 | 2 | 2 | 2 | — |
| Akash | 553 | 52% | 124 | 72% | 9 | 61 | 7% | 2 | 2 | 2 | 1 | 7h27m |
| Sejal | 552 | 62% | 173 | 86% | 19 | 29 | 11% | 2 | 4 | 3 | 2 | 9h43m |
| Anjali | 438 | 53% | 113 | 90% | 10 | 44 | 9% | 3 | 1 | 1 | 1 | 2h17m |
| Aditi | 423 | 48% | 145 | 67% | 11 | 38 | 8% | 2 | 4 | 1 | 1 | 2h12m |
| Mayra | 410 | 53% | 175 | 75% | **27** | **15** | 15% | 6 | **14** | 5 | 0 | 2h55m |
| Muskan | 313 | 40% | 100 | 69% | 2 | **157** | 2% | 0 | 0 | 0 | 0 | 2h35m |
| Hammad | 130 | 49% | 51 | 75% | 0 | — | 0% | 0 | 0 | 0 | 0 | — |
| **Team** | **4,147** | **49%** | **1,220** | **75%** | **82** | **51** | **7%** | **18** | **27** | **14** | **7** | **31h07m** |
| Median | 417 | | 119 | | 3 | 44 | | 1 | 1 | 1 | 0 | |

## 4 · Rep scorecard — October

| Rep | Calls | Connect % | Worked | Picked % | Right POC | Calls/RPOC | RPOC % | Disc. | SQL booked | SQL done | SQL |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Arshdeep | 935 | 57% | 137 | 95% | 8 | **117** | 6% | 5 | 2 | 3 | 3 |
| Muskan | 775 | 46% | 128 | 86% | 8 | **97** | 6% | 2 | 3 | 4 | 3 |
| Aditi | 738 | 64% | 130 | 91% | 14 | 53 | 11% | 4 | 5 | 2 | 1 |
| Mayra | 589 | **42%** | 192 | 69% | 16 | 37 | 8% | 5 | 4 | 4 | 2 |
| Gurnoor | 540 | 56% | 145 | 81% | 9 | 60 | 6% | 5 | 7 | 7 | 4 |
| Sejal | 396 | 69% | 122 | 81% | 14 | 28 | 11% | 1 | 5 | 4 | 2 |
| Anjali | 383 | 66% | 79 | 90% | 14 | **27** | 18% | **12** | 7 | 7 | **6** |
| Bhaumik | 13 | 85% | 7 | 86% | 5 | 3 | 71% | 5 | 2 | 2 | 2 |
| **Team** | **4,381** | **56%** | **894** | **84%** | **88** | **50** | **10%** | **39** | **35** | **33** | **23** |
| Median | 390 | | 101 | | 8 | 45 | | 3 | 3 | 3 | 2 |

## 5 · Below average, and the gap (November)

| Rep | Gap | Oct → Nov |
|---|---|---|
| **Gurnoor** | Connect 29% vs 49% (−20 pts); 0 Right POC on 722 calls | Was 56% connect and 4 SQL in October. **Sharpest fall on the team.** Check her list and number source first |
| **Muskan** | 157 calls/RPOC vs 51; connect 40% | Calls fell 775 → 313; 0 SQL |
| **Arshdeep** | 150 calls/RPOC vs 51 | Was 117. Top connect rate (62%), but conversations don't qualify |
| **Akash** | 61 calls/RPOC; Picked 72% | First month |
| **Hammad** | 0 Right POC on 130 calls | Joined mid-month |

**Top performers:**
- **Mayra:** 27 Right POC at 15 calls each, the team's best, and 14 SQL meetings booked. But 0 SQL yet.
- **Sejal:** 19 Right POC, and the most talk time.

**Not available:** % high-score / target-size accounts. Company Score and size live in the Company Database base, which the console report does not join.

## 6 · Gap to target & December model

**Q4 targets are not in the system.** Fill these in:

| Metric | Q4 target | Oct + Nov actual | Gap |
|---|---|---:|---|
| Right POC | ___ | 170 | ___ |
| SQL meetings booked | ___ | 62 | ___ |
| SQL | ___ | 30 | ___ |

**December baseline, 1–20 Dec.** That is 14 working days, against November's 21.
- November's pace was 197 calls a day, so about 2,760 calls.
- At 51 calls per Right POC, that is about 54 Right POC.
- At November's rate of 7 SQL per 82 Right POC, that is about 5 SQL.

**Levers.** Each is computed alone from November's ratios:

| Lever | Change | Gain (Dec 1–20) |
|---|---|---:|
| 1 · **Hold the booked meetings.** Mayra's 9 booked-not-held, plus the team's 13 | Hold rate back to October's (33 held of 35 booked) | **+6 to +9 SQL** at October's held→SQL rate of 70% |
| 2 · Fix Gurnoor's connect | 29% → 49% on her about 480 December calls | +96 connects → **+4 Right POC** |
| 3 · Lift Arshdeep and Muskan to the team's 51 calls/RPOC | Their about 610 December calls | **+8 Right POC** |
| 4 · Front-load volume | 230 calls a day instead of 197 | **+9 Right POC** |

**With all four:** about 75 Right POC and 11–14 SQL by 20 Dec, against a baseline of 54 and 5.

---

## A · Quarterly targets & December game plan

- **Q4 targets:** blank in the system. Fill in the table in §6.
- **December 1–20 target, proposed from the data:**
  - 3,200 calls (230 a day)
  - 75 Right POC
  - 30 SQL meetings booked, **25 held**
  - 12 SQL
- **The plan:**
  - Week 1: hold every booked meeting, and clear the Follow-up backlog.
  - Weeks 2–3: fresh volume.

## B · Qualitative progress

- **Adoption:** 9 BDs in the funnel used the console in November. Timed talk time doubled (14h → 31h), but most calls are still untimed (1,445 of 4,147 timed).
- **Disposition hygiene:**
  - The Outcome field is blank on every call row. Connect % is derived from the stage set.
  - The Daily Snapshot's Dials figure undercounts.
  - 9 owners outside the funnel logged calls and are excluded. They are listed in the console.
- **ICP targeting:** not measurable yet, since the score join is missing.

## C · December priorities

- **The one critical bottleneck: Right POC is not turning into Discovery or a held meeting.**
  - Discovery: 39 → 18.
  - Held meetings: 33 → 14.
  - SQL: 23 → 7.
- **Action plan:**
  1. Every booked SQL or Discovery meeting gets a confirmation call the day before, and a same-day reschedule if it slips.
  2. Every Right POC gets a Discovery slot proposed on the same call.
  3. Gurnoor's list is audited for number quality before she dials further.

**Rep ownership:**

| Owner | December focus |
|---|---|
| Mayra | Convert her 14 booked meetings to held, then to SQL |
| Sejal | Right POC → Discovery (19 RPOC, 2 Discovery) |
| Anjali | Return to October form (12 Discovery, 6 SQL) |
| Aditi | 4 booked → held |
| Arshdeep | Qualify on the call; target 60 calls per Right POC |
| Muskan | Volume back to 30+ a day; target 60 calls per Right POC |
| Gurnoor | List audit, then connect back above 45% |
| Akash, Hammad | Ramp: 10 and 5 Right POC respectively by 20 Dec |
