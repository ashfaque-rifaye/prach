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

## From address to permit (`/project`)

The main journey, for a client who wants something built:

1. **Pin the address**: Google Places search, GPS, or a tap on Google satellite. The map opens on the plot, not the globe.
2. **Frame the plot**: four draggable corners on the satellite photo; side lengths and area (sq ft, sq m, grounds, cents) update live. Survey / patta numbers, then the customer confirms.
3. **Read 100 m around**: OpenStreetMap streets (with widths), buildings, parks and trees as a clay 3D model with map layers (model, heights, figure-ground). A green box shows what the rules allow; the likely approval route is named.
4. **Plan**: 2–3 generated floor plans that fit the footprint (banded, courtyard, open, or compact for short plots; flats two to a floor around a lift core), or the architect's own plan: trace an image or PDF over a calibrated scale, or import a DXF (rooms as closed polylines). Plans export back to DXF.
5. **3D twin**: the roof-off building on its plot, floor by floor, with furniture; hover a room for size and rule status, click to walk in; lower the walls; winter sun and shadows; a 4D build sequence; "3D render → photo" comparison.
6. **Rule check**: TN CDBR 2019 or MP Bhumi Vikas Rules 2012 site rules plus room sizes, light and ventilation, pinned on the model as "You cannot / Check first / You can", with "Do this instead" and one-click fixes.
7. **Submit**: authority and route from the address (TN self-certified instant permit, GCC regular, CMDA special building, Indore IMC via ABPAS fast-track or standard), the authority's form auto-filled, documents, fees, e-sign, then a simulated tracker (queries, fee demand) to a permit whose QR opens the as-built walk-around.

Also in the flow:

- **Edit the plan in place**: drag any interior wall (neighbouring rooms follow), rename, retype, split or merge rooms, undo; rule checks update while you drag.
- **Open in other 3D tools**: the 3D twin exports glTF (.glb, metres) for Autodesk Viewer / Revit / 3ds Max, Blender, SketchUp and Windows 3D Viewer; plans export as DXF.
- **3D render to photo**: AI photoreal views made in Google Flow from the project's own 3D frames, plus a fly-in film; room types have AI photos (all labelled as illustrations).
- **Guided tour and Ask Prach**: a 2-minute auto tour, and an assistant that answers from the project's rule checks. Setting `ANTHROPIC_API_KEY` and `PRACH_ASSIST_AI=on` lets Claude answer open questions with the same facts as context.

## Building Permission Desk (`/authority`)

The officer's side. Every application filed in step 7 lands in the desk's inbox (shared live across browser tabs): overview with the pre-check score, generated drawings, the 3D model with issue pins, automated scrutiny with clause links, document verification, a site-inspection checklist with measured road width, and a timeline. The officer raises a query, approves and signs, or rejects; the applicant's tracker updates instantly, and an approval issues the permit with its QR hand-off to the as-built walk-around. "Sample files" loads the three prototype applications.

Sample projects: `/project?place=velachery`, `annanagar` or `indore`, optionally `&step=site|plan|3d|rules|approval`.

Filing is a rehearsal: government portals do not accept filings from other apps, so each route links to the real portal. Indore rule values come from secondary summaries that disagree in places and are labelled "as summarised". Room photos and photoreal views are AI illustrations (Google Flow), marked as such.

## Prach Studio (`/studio`)

One full-screen canvas for the whole life of a building permit:

1. **Locate**: search any address in India (Google Places, proxied server-side), use GPS, tap a plot, or pick a hero plot. The camera flies in from orbit over Google Photorealistic 3D Tiles, rendered with CesiumJS.
2. **Site scan**: street level comes from Google's terrain. Footprints and streets come from OpenStreetMap (Overpass, with mirror fallback and a cache; hero plots are cached in `public/osm/`). Prach finds the footprint you tapped, the street it fronts, the road width (OSM width, then lanes, then a class default) and neighbour heights (OSM height, then levels, then an estimate, always labelled). It then raises the neighbourhood in 3D.
3. **Design**: floors, stilt, use, units, rooftop and setbacks. The building, the legal envelope and the setback strips update live, and broken rules turn rose. "Make it compliant" applies the smallest set of fixes.
4. **Feasibility**: a deterministic TN CDBR 2019 check (height, floors, front/rear/side setbacks, FSI 2.0, the 35(1)(b) band and its 9 m road, the self-certified route), plus airport (AAI height NOC zone) and CRZ flags. Every row cites its clause.
5. **Sanction**: the permit is issued with a SHA-256 fingerprint and a QR code that opens the phone walk-around with that permit loaded.
6. **As-built**: the walk-around result is drawn over a cyan ghost of the sanctioned building, with deviation tags and four matched AI views to compare.

Extras: a sun and shadow study (21 Dec, any hour), orbit, aerial, front, side, rear, plan and street views, and "site cleared" (the existing ground is clipped out of the plot).

**What is real and what is not.** Google's photoreal tiles have no building heights in India; they are imagery on terrain. So footprints and roads are mapped facts, and heights marked "estimate" are guesses from footprint size. Plot boundaries are inferred from the footprint, not from a survey. All permits, owners and as-built results in the studio are samples.

Environment: `NEXT_PUBLIC_GOOGLE_MAPS_KEY` (Map Tiles API, used in the browser: restrict it by HTTP referrer) and `GOOGLE_MAPS_KEY` (Places API (New), server-side).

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

CesiumJS 1.147 (Google Photorealistic 3D Tiles), OpenStreetMap via Overpass, Google Places API (New).

Next.js 16 (App Router, PWA manifest) · React 19 · Tailwind 4 · Motion · three.js · Anthropic
TypeScript SDK (structured outputs via Zod; Claude Fable 5.2 proposes, Claude Opus 5.5 verifies,
Sonnet 5.5 as fallback) · IndexedDB (memos stay on the device) · Vitest.

## Honest limits

- Phone photos cannot measure distances reliably, so setbacks are taped and typed.
- Rule text comes from secondary copies; check against the gazette before enforcement use.
- This is triage evidence for a valuer, officer or buyer, **not an enforcement order**.
- The live two-model path has not yet been benchmarked on real buildings.
