# Prach

**Proof that what was built is what was sanctioned.** *Prach* = *pramāṇa* (proof) + check.

A bank valuer, building officer or buyer walks around a building with a phone. Prach checks
what was built against the **sanctioned permit** and the **state building rules**, and returns a
memo that cites the exact rule each deviation breaks. A person signs it before it goes anywhere.

> BUILD 2036 (TiE Global Summit × Hack2skill) · Frontier: **The Rise of New India** (civic governance)

## Why

The Comptroller and Auditor General found that Madhya Pradesh's municipal corporations issued
**33,018 building permissions in 2018–21 (13,451 in Indore)** and inspected **none of them after
approval, except two cases in Ujjain**. When auditors physically checked 185 buildings, **95 (51%)
deviated**: missing fire-tender space, basement changes, extra floors.
([CAG Report No. 5 of 2025](https://cag.gov.in/webroot/uploads/download_audit_report/2025/Report-No-05-MP-Town-Planning-English_15-11-2025-signed-(1)-069985b0813fdf7.38091434.pdf))

Since July 2024 Tamil Nadu issues **instant self-certified permits** for small homes **without a
completion certificate**. Nobody checks what gets built.

## How a check works

```
 Permit card ──┐
               ▼
 6 guided photos ──► SHA-256 + GPS + time (sealed on device)
               │
               ├──► Model A  claude-fable-5-2   ─┐  (independent, never sees the permit
               └──► Model B  claude-opus-5-5    ─┤   or the other model's answer)
                                                 ▼
                        Agreement merge (code): a field counts only if both agree
                                                 ▼
 Tape measurements ──► Deterministic rule engine (TS) + rule tables with clause refs
                                                 ▼
                   pass · deviation · needs a person   (tolerance bands, abstain rules)
                                                 ▼
                     Memo + evidence pack (JSON) ──► human signs
```

**The AI never decides a verdict.** Models only *propose observations* (floor count, ground-floor
use, stilt, terrace, basement) with evidence boxes. Code compares them with the sanction and the
rule table, with explicit measurement tolerances, and routes anything uncertain to a person:

| Situation | Result |
|---|---|
| Both models agree, confident | Observation used |
| Models disagree, or confidence < 0.7 | **Needs a person** |
| Value within ± tolerance of a limit | **Needs a person** (re-measure) |
| Clearly beyond limit after tolerance | **Deviation**, with clause cited |

Tolerances: tape ±0.10 m, height estimated from floors ±0.60 m.

## Rule tables

| Pack | Status | Source |
|---|---|---|
| TN Combined Development & Building Rules 2019, Rule 35 | Loaded: height, floors, front/rear/side setbacks, stilt, terrace | [Indian Kanoon copy](https://indiankanoon.org/doc/185853057/) (verify against gazette) |
| TN self-certification limits (Jul 2024) | Loaded | Secondary summary (verify) |
| MP Bhumi Vikas Rules 2012, Rule 42 | **Partial**: checks run against the sanction only | Official PDF not yet extracted |

Every rule carries a verification badge in the app. No value is invented: unreadable tables are
left out and the pack is marked partial.

## Run it

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY for live vision
npm run dev                  # http://localhost:3000
npm test                     # rule-engine tests
```

Without an API key the app runs in **demo mode**: the demo walk-around uses drawn (synthetic)
facades and model answers recorded in the live JSON shape, clearly labelled. Live inspections
without a key still run; vision checks go to a person and tape checks are evaluated.

## Real-time twin and illustrations

- **Street twin (home):** 16 synthetic plots in three.js. Cyan glass is what was sanctioned,
  rose is what was built outside it. Hover any house for its permit card; X-ray and roof-off
  plan views; click the demo plot to inspect it.
- **Building twin (memo):** the inspected house with setback breaches and extra floors as rose
  volumes. Clicking a part opens its rule card, and opening a card flies the camera to it.
- **AI illustrations** (labelled in the app, never used as evidence), made with Google Flow
  (Nano Banana 2.1 images, Veo 3.1 Quality video): a drone fly-in that hands over to the live
  twin, and a permitted-vs-built slider plus a transformation clip in the demo memo. Files live
  in `public/media/`; each one is optional and the app falls back to the live twin.

## Stack

Next.js 16 (App Router, PWA manifest) · React 19 · Tailwind 4 · Motion · three.js · Anthropic
TypeScript SDK (structured outputs via Zod; Claude Fable 5.2 proposes, Claude Opus 5.5 verifies,
Sonnet 5.5 as fallback) · IndexedDB (memos stay on the device) · Vitest.

## Honest limits

- Phone photos cannot measure distances reliably, so setbacks are taped and typed.
- Rule text comes from secondary copies; check against the gazette before enforcement use.
- This is triage evidence for a valuer, officer or buyer, **not an enforcement order**.
- The live two-model path has not yet been benchmarked on real buildings.
