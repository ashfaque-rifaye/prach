<div align="center">

<img src="docs/img/logo.png" width="88" alt="Prach logo" />

# Prach

### From an address to a building permit, and proof it was built that way.

An architect or home owner in India types an address and gets a plan that passes the state building rules, a filed application and an officer's desk to approve it. After construction, a phone walk-around checks the building against that permit.

Built for **BUILD 2036** (TiE Global Summit × Hack2skill) · Frontier: **The Rise of New India** (civic governance) · Madhya Pradesh (Indore) first, Tamil Nadu second

![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-0.187-000?logo=threedotjs)
![CesiumJS](https://img.shields.io/badge/CesiumJS-1.147-6caddf)
![Claude](https://img.shields.io/badge/Claude-Haiku%205.5%20·%20Sonnet%205.5-d97757)
![Gemini](https://img.shields.io/badge/Gemini-2.5%20Flash-4285f4?logo=googlegemini&logoColor=white)
![Google Maps Platform](https://img.shields.io/badge/Google%20Maps%20Platform-34a853?logo=googlemaps&logoColor=white)
![Vitest](https://img.shields.io/badge/tests-74%20passing-6e9f18?logo=vitest&logoColor=white)

</div>

<p align="center">
  <a href="https://youtu.be/z8kOnoe92p8"><img src="docs/img/demo-thumbnail.jpg" width="880" alt="A frame from the Prach demo film: the homepage, with the caption for the narration" /></a><br/>
  <sub>▶ <a href="https://youtu.be/z8kOnoe92p8">Watch the 2:59 demo on YouTube</a> (4K, a real capture of the app, English subtitles)</sub>
</p>

Prach walks one house from a street address to a signed permit. It pins the plot on the satellite photo, has Gemini check that the frame sits on the right plot, reads 100 m of the real street from OpenStreetMap, and drafts floor plans you can change by asking in plain words. Then it shows the house in 3D on its street and checks every Madhya Pradesh or Tamil Nadu rule with the clause it comes from. It reads the ownership papers and files with the right authority. The building officer opens the same file and signs the permit. **The AI proposes; the rule engine decides; a person signs.**

> **Fastest way to try it:** clone, `npm install`, `npm run dev`, open `http://localhost:3000/project?place=indore`. It runs with **zero API keys** on the three sample plots. See [Run it in 60 seconds](#run-it-in-60-seconds). A deployed copy with AI switched off is at [prach-swart.vercel.app](https://prach-swart.vercel.app).

**Contents:** [Problem](#the-problem) · [What it does](#what-it-does) · [Results](#results) · [How it works](#how-it-works) · [Product reference](#product-reference) · [Safety and limits](#safety-and-limits) · [AI, cost and monitoring](#ai-cost-and-monitoring) · [Visit analytics](#visit-analytics) · [Run it](#run-it-in-60-seconds) · [Configuration](#configuration) · [API](#api) · [Layout](#project-layout) · [Demo film](#how-the-demo-was-made) · [Notes](#notes)

---

## The problem

India's audit office checked building permissions in Madhya Pradesh. Its municipal corporations issued **33,018 building permissions in 2018–21, 13,451 of them in Indore**. **None was inspected after approval, except two cases in Ujjain.** When auditors and officials jointly checked 185 buildings, **95 (51%) had deviated**: missing fire-tender access, changed basements, extra floors. ([CAG Report No. 5 of 2025](https://cag.gov.in/webroot/uploads/download_audit_report/2025/Report-No-05-MP-Town-Planning-English_15-11-2025-signed-(1)-069985b0813fdf7.38091434.pdf))

The front of the process is just as hard. A family with a 1,500 sq ft plot has to learn setbacks, FAR, ground coverage and height limits, find the right office and route, and gather a deed, a khasra extract and an affidavit before an architect can file. Since July 2024 Tamil Nadu issues **instant self-certified permits** for small homes without a completion certificate. That is faster, but nobody checks what then gets built.

## What it does

The main journey is `/project`: seven steps, the same for Indore and Chennai. Every image below is a frame from the recorded demo session of the running app (Indore sample, 29 Nov 2026) or a screenshot of the running app.

### 1. Pin the address

<img src="docs/img/1-pin.jpg" width="880" alt="Step 1: address search with the Vijay Nagar, Indore sample project suggested" />

Type an address (Google Places, proxied server-side), use GPS, or tap the satellite map. Typing an area that matches a sample, such as "Vijay Nagar, Indore", offers it first with a **Sample project** badge.

### 2. Frame the plot, checked by AI

<img src="docs/img/2-frame-check.jpg" width="880" alt="Step 2: the plot frame on the satellite photo with the AI frame check asking for a nudge" />

Four draggable corners on the satellite photo. Side lengths and area update live (sq ft, sq m, grounds, cents). **Gemini 2.5 Flash** looks at the satellite photo with the frame drawn on it and says whether it sits on one real plot. If it doesn't, it says how far to move it, and one tap applies the nudge; advice under a metre is shown as a close fit with an optional fine-tune. The sample plots are traced from the satellite photo, so their frames sit on a real plot. OpenStreetMap outlines are not drawn over the photo because they are often metres off Google's imagery. Owner, survey or khasra number go in once and travel with the file.

| You do | You see | Checked by |
|---|---|---|
| Drag a corner | Sides and area update | Code (geometry) |
| "Check again" | "Needs a nudge · 90%" with the reasons | Gemini 2.5 Flash on the satellite photo |
| "Apply the AI's nudge" | Frame moves and rotates by the suggested metres and degrees | Code |

### 3. Read 100 m around

<img src="docs/img/3-site.jpg" width="880" alt="Step 3: the clay 3D street around the plot with what the rules allow" />

Roads (with widths), neighbouring buildings, parks and trees from OpenStreetMap become a clay 3D street. Where OpenStreetMap is too coarse (the Indore sample), the street is drawn from the plot pattern measured on the satellite photo (row plots, a facing row and back-to-back rows) and labelled as such, with typical rather than surveyed neighbour heights. A green box shows the envelope the rules allow. With a Maps key, the panel adds air quality, weather, rooftop solar potential, the Street View frontage photo and an **Around the plot** gallery: up to six Street View photos from the panoramas within about 100 m, each looking towards the plot (Google panoramas only, each paid for once and cached). It also names the likely approval route.

### 4. Plan with the agent

<img src="docs/img/4-plan-agent.jpg" width="880" alt="Step 4: Ask Prach answers a plain request and redraws the plan" />

Prach draws 2–3 floor plans that fit the footprint. You can also trace your architect's drawing (image, PDF or DXF; Gemini reads the room boxes for you to correct). Ask in plain words and **Ask Prach (Claude Haiku 5.5)** answers from the project's own rule checks and returns actions the app carries out.

| Say this | You see | Checks |
|---|---|---|
| "Parents' 2BHK on the ground floor, our son's 2BHK above, add a pooja room" | The brief changes and the plan is redrawn with a pooja room | Room sizes, light and ventilation re-run |
| "Fix every rule" | Every safe fix is applied | Full rule check re-runs |
| "Show me the first floor" | The 3D view changes | None |

When the brief or layout changes, the previous plan stays on screen as a **Before** card next to the redrawn one. Walls can be dragged in place (neighbouring rooms follow), and rooms renamed, split or merged. Plans export to DXF.

### 5. 3D twin

<img src="docs/img/5-twin.jpg" width="880" alt="Step 5: the roof-off 3D twin with furnished rooms" />

The house stands on its real street in three.js, roof off, floor by floor, with furniture and room sizes. You can fly in, take front, side, top or 3/4 views, see winter sun and shadows, and play a month-by-month build sequence. **On the street** shows the design from four sides (eye level from across the road, front, back and from above), rendered live from the model whenever the plan changes; tap one to fly there. For the Indore sample, a **Photoreal** toggle shows the street, front and from-above views as photos made once from the model's own depth and edges with open models on a local GPU (Stable Diffusion 1.5 with Realistic Vision and ControlNet), labelled as AI illustrations. The model exports to glTF (.glb, metres) for Revit, Blender or SketchUp.

### 6. Rule check

<img src="docs/img/6-rules.jpg" width="880" alt="Step 6: rule check pinned on the 3D model with Fix all" />

Each rule is pinned on the model as "You cannot", "Check first" or "You can". Each one shows its clause and source link and a "Do this instead". **Fix all** applies the smallest set of safe fixes and repeats until nothing changes.

### 7. Documents, sign and file

<img src="docs/img/7-doc-check.jpg" width="880" alt="Step 7: Gemini reads the sale deed, khasra extract and affidavit and cross-checks them" />

Prach picks the authority and route from the address and fills the form. For Indore that is IMC through ABPAS (fast-track for small residential plots); in Tamil Nadu it is the self-certified instant permit, GCC or CMDA. **Gemini** reads the attached papers, deed and khasra first, and cross-checks owner, plot and area against the project. Fees are estimated, the owner signs, and the application lands in a tracker that shows the authority's stages.

### The officer's desk

<img src="docs/img/officer-desk.jpg" width="880" alt="The IMC officer's desk with auto-scrutiny at 90% and the approve button" />

`/authority` is the building officer's side. Each application filed in step 7 arrives here, synced live across browser tabs. It shows the pre-check score, drawings, the 3D model with issue pins, auto-scrutiny with clause links, the documents and a site-inspection checklist. The officer can raise a query, approve and sign, or reject. The applicant's tracker updates at once. An approval issues the permit with a QR code that opens the as-built walk-around.

### After construction: the as-built check

<img src="docs/img/inspect.jpg" width="880" alt="The as-built check: the sanctioned permit step with the TN CDBR 2019 limits" />

`/inspect` is the phone walk-around from the permit's QR code. It captures six guided photos, each sealed with SHA-256, GPS and time, plus tape measurements. **Claude Sonnet 5.5** and **Gemini 2.5 Flash** look at the photos independently. A field counts only if both agree, and the rule engine compares it with the permit. Anything uncertain goes to a person.

### Also in Tamil Nadu

<img src="docs/img/chennai-rules.jpg" width="880" alt="Chennai sample: rule check with 88% of checks passing" />

The same engine knows TN CDBR 2019. The Velachery sample qualifies for the self-certified instant permit: pre-check 88%, 35 of 40 checks pass, 5 to confirm.

### All screens

<img src="docs/img/screens-grid.jpg" width="880" alt="Grid of Prach screens: home, pin, frame check, site, plan, 3D, rules, documents, officer desk, Chennai, Studio, rule tables" />

<sub>Home · Pin · Frame check · Site · Plan agent · 3D twin · Rules · Document check · Officer desk · Chennai rules · Studio (photoreal 3D city) · Rule tables</sub>

## Results

**What happened in the recorded demo session.** Indore sample, 29 Nov 2026, dev server with AI on, captured frame by frame for the film:

| Step | What happened | Value |
|---|---|---|
| Frame | Plot framed from the sample survey | 1,497 sq ft · 7.60 × 18.30 m |
| Frame check | Gemini flagged the frame, the nudge was applied | "Needs a nudge · 90%" |
| Plan | Plain request sent to Ask Prach (Haiku) | Plan redrawn with a pooja room |
| Documents | Sale deed, khasra extract and affidavit read by Gemini | 3 of 3 match owner R. Sharma, Khasra 000/0, area within 5% of 1,497 sq ft |
| Fees | Known fees estimated | About ₹32,893 |
| Filing | Filed on the simulated IMC fast-track | `ABPAS/IMC/2026/928989` |
| Officer | IMC desk auto-scrutiny, then approved and signed | 90%, 3 items to confirm |
| Chennai | Velachery sample, TN self-certified route | 88% · 35 of 40 checks pass |

Names, khasra numbers and documents are fictional specimens; the application number is generated by the app. See [Safety and limits](#safety-and-limits).

**Measured quality.** From the metering log `.ai-usage/usage.jsonl`: 313 real calls between 28 and 29 Nov 2026 during development and the demo capture. Latency counts successful calls only.

| Job | Model / API | Calls (ok) | p50 | p90 | Cost per call | Total |
|---|---|---|---|---|---|---|
| Ask Prach | Claude Haiku 5.5 | 32 (32) | 1.5 s | 2.6 s | $0.0003 | $0.0095 |
| Frame check | Gemini 2.5 Flash (Vertex) | 55 (54) | 7.9 s | 9.5 s | $0.0026 | $0.145 |
| Satellite photo for frame check | Maps Static | 22 (21) | 0.29 s | 0.40 s | $0.002 | $0.042 |
| Document check | Gemini 2.5 Flash (Vertex) | 9 (9) | 2.8 s | 4.0 s | $0.0013 | $0.012 |
| Plan drawing read | Gemini 2.5 Flash (Vertex) | 12 (12) | 3.4 s | 6.5 s | $0.0026 | $0.031 |
| As-built photo survey | Claude Sonnet 5.5 + Gemini re-check | 1 + 1 | 4.9 s / 4.1 s | — | $0.011 | $0.011 |
| Guide voice | Chirp 3 HD | 147 (147) | 1.2 s | 3.3 s | $0.0047 | $0.69 |
| Site panel | Air Quality, Weather, Solar, Street View | 22 (22) | 0.3–1.6 s | 1.7 s | — | $0.075 |
| **All jobs** | | **313 (306)** | | | | **$1.03** (the cap is now $4.00) |

The 7 failures were Gemini 2.5 Flash retired on AI Studio for new keys (three 404s, after which AI Studio moved to 3.1 Flash-Lite), one AI Studio overload (503), one Vertex rate limit (429), one Static Maps refusal (403) and one malformed speech request (400). Failed calls still cost nothing and are logged.

**Tests:** `npm test` runs 74 unit tests in 7 files (rule tolerances, TN tables, the Indore development-plan table, planner, DXF round-trip, route and tracker, OSM site read). All pass.

**Not measured yet:** accuracy of the frame check, document check and as-built survey against a labelled set. There is no eval set in the repo; the numbers above are cost and latency only.

## How it works

<img src="docs/img/architecture.jpg" width="880" alt="Architecture: Claude Haiku agent, Gemini 2.5 Flash vision, Google Maps Platform and Chirp 3 HD around a rule engine that decides" />

```
 address ──► Google Places (server) ──► pin ──► plot frame (code)
                                                  │
                     satellite photo (Maps Static, or Esri) ──► Gemini 2.5 Flash: "is this one plot?" ──► nudge
                                                  │
 OpenStreetMap (Overpass, mirrors, cache) ──► roads · neighbours · trees ──► clay 3D street (three.js)
 Google Air Quality · Weather · Solar · Street View ──► "living here" panel
                                                  │
 plain request ──► Claude Haiku 5.5 (Ask Prach) ──► actions ──► planner (code) ──► plan + 3D twin
 architect's drawing ──► Gemini 2.5 Flash ──► room boxes ──► trace editor (person corrects)
                                                  │
                         rule engine (TypeScript, clause refs, tolerances)  ◄── decides
                                                  │
 deed · khasra · affidavit ──► Gemini 2.5 Flash ──► match / mismatch per field
                                                  │
                   sign ──► filing (simulated portal) ──► officer desk (/authority) ──► permit + QR
                                                  │
 6 sealed photos + tape ──► Claude Sonnet 5.5 ┐
                        └─► Gemini 2.5 Flash  ┴─► agreement merge (code) ──► rule engine ──► memo ──► person signs
```

1. **Input.** An address, a tap or a sample project. Google Places resolves it server-side, so the key never reaches the browser.
2. **Understand.** OpenStreetMap gives the street and neighbours. Gemini checks the plot frame on the satellite photo and reads drawings and ownership papers. Claude Haiku turns plain requests into app actions.
3. **Decide.** A deterministic TypeScript rule engine ([`src/lib/rules/engine.ts`](src/lib/rules/engine.ts), [`src/lib/project/rules.ts`](src/lib/project/rules.ts)) compares the design with the rule tables. It uses explicit tolerances and cites a clause on every result. Models never return a verdict.
4. **Act.** The planner redraws, Fix all applies the smallest safe changes, and the form, fees and documents are prepared for the route the address implies.
5. **Sync.** The filed application is stored in the browser (localStorage) and synced live to the officer's desk in other tabs. The officer's decision flows back to the applicant's tracker, and the permit's QR code opens the as-built check.

## Product reference

**Screens**

| Route | Who | Inputs | What you get |
|---|---|---|---|
| `/` | Everyone | Scroll, "Start a project", "Watch the demo" | Film hero, the story, a live 3D street, the CAG data |
| `/?demo=1` | Judges | None (Esc stops it) | A self-running, captioned tour of the whole product |
| `/project` | Owner, architect | Address, frame, owner and survey no., brief, plain requests, documents, signature | Plan, 3D twin, rule check, filled form, filing, tracker |
| `/project?place=indore` | Anyone | Sample: `indore`, `velachery`, `annanagar`; optional `&step=site\|plan\|3d\|rules\|approval` | That sample at that step |
| `/authority` | Building officer | Query, approve and sign, reject | Inbox, scrutiny, documents, inspection checklist, permit |
| `/studio` | Planner | Any address in India, design sliders | Photoreal 3D city (Google 3D Tiles in CesiumJS), feasibility, sanction, as-built overlay |
| `/inspect` | Valuer, officer, buyer | Permit, 6 guided photos, tape measurements | Memo with deviations and clauses, signed by a person |
| `/memos`, `/memo/[id]` | Inspector | None | Memos stored only on this device (IndexedDB) |
| `/rules` | Anyone | None | Every rule table, its clause, source and verification status |
| `/analytics` | The team | Range, environment; passcode in production | Read-only visit report (see [Visit analytics](#visit-analytics)) |

**Sample projects** ([`src/lib/project/places.ts`](src/lib/project/places.ts))

| Id | Place | Brief | Route |
|---|---|---|---|
| `indore` | Vijay Nagar, Indore | 1,500 sq ft row-house plot, 2BHK on each of two floors | IMC ABPAS fast-track |
| `velachery` | Velachery, Chennai | 2,400 sq ft plot, 2BHK on each floor, one to rent | TN self-certified, instant |
| `annanagar` | Anna Nagar, Chennai | Six 2BHK flats on stilt parking, up to the 12 m cap | CMDA special building |

**Rule packs** ([`src/lib/rules/packs.ts`](src/lib/rules/packs.ts))

| Pack | Status | Source |
|---|---|---|
| TN Combined Development & Building Rules 2019, Rule 35 (height, floors, setbacks, stilt, terrace, FSI, 35(1)(b)) | Loaded | [Indian Kanoon copy](https://indiankanoon.org/doc/185853057/); check against the gazette |
| TN self-certification limits (July 2024) | Loaded | Secondary summary |
| Indore development-plan limits (FAR, coverage, height, setbacks) for `/project` | Loaded "as summarised" | Secondary summaries that disagree in places; IMC must confirm |
| MP Bhumi Vikas Rules 2012, Rule 42 tables | **Partial**: as-built checks run against the sanction only | Official PDF not yet extracted |
| AAI height NOC, CRZ 2019 | Flags only | AAI colour-coded zoning maps (NOCAS); CRZ Notification 2019 |

## Safety and limits

- **The AI never decides.** Models only propose observations or edits. The rule engine decides with explicit tolerances (tape ±0.10 m, height from floors ±0.60 m). Disagreement or confidence below 0.7 goes to **a person**.
- **Filing is a rehearsal.** Government portals (ABPAS, TN Single Window) do not accept filings from other apps. The tracker, query, fee demand, application number and officer desk are simulated. Each route links to the real portal.
- **Fictional data.** Sample owners (R. Sharma), khasra and survey numbers, plots and documents are fictional. The specimen papers in [`public/docs/samples/`](public/docs/samples) are watermarked "Specimen · Not a legal document". Real uploads stay on the user's device; only these specimens are sent to Gemini.
- **AI-generated media, labelled in the app.** The Indore photoreal street views (open models, generated locally once and shipped as images), the homepage film hero, room photos, photoreal "3D render → photo" views, the as-built morph, the icon set and the logo were made with Google Flow (Nano Banana 2.1 images, Veo 3.1 video). None is used as evidence.
- **Mapped vs estimated.** Footprints and roads come from OpenStreetMap. Neighbour heights marked "estimate" are guesses from footprint size. Plot frames are not a survey.
- **Rule text** comes from secondary copies. Check it against the gazette before any enforcement use.
- **Not advice and not an order.** Prach is a pre-check and triage tool, not legal advice, a sanction or an enforcement order.
- **Abuse limits.** `/api/analyze` is capped at 6 requests per IP per 10 minutes and 80 per server per day. `/api/osm` and `/api/track` are rate-limited per IP. Dev-only routes return 404 in production.
- **Visit analytics** stores no IP addresses and nothing a visitor types. See [Visit analytics](#visit-analytics).

## AI, cost and monitoring

| Job | Model | Fallback | Off (no keys) |
|---|---|---|---|
| Ask Prach (agent, actions) | Claude Haiku 5.5 | Gemini 2.5 Flash-Lite on Vertex AI, then Gemini 3.1 Flash-Lite on AI Studio (text only, same actions); `PRACH_ASSIST=gemini` puts Gemini first | Answers from the rule engine |
| Frame check | Gemini 2.5 Flash on Vertex AI | Gemini 3.1 Flash-Lite on AI Studio | Panel says AI is off |
| Plan drawing read | Gemini 2.5 Flash on Vertex AI | Gemini 3.1 Flash-Lite on AI Studio | Trace by hand |
| Document check | Gemini 2.5 Flash on Vertex AI | Gemini 3.1 Flash-Lite on AI Studio | Skipped; the officer checks the originals |
| As-built survey | Claude Sonnet 5.5 proposes, Gemini 2.5 Flash verifies | Claude Haiku 5.5 re-checks | Vision checks go to a person; tape checks still run |
| Guide voice in and out | Chirp 3 HD (TTS) and Chirp 3 (STT), en-IN, Tamil, Hindi | — | Captions only |

- **One switch.** No model is called unless `PRACH_AI=on` ([`src/lib/ai/meter.ts`](src/lib/ai/meter.ts)).
- **Allow-list.** Only the models above may be called; anything else throws before the request.
- **Hard budget.** Every call is priced at list price and appended to `.ai-usage/usage.jsonl` (git-ignored). Calls stop once spend reaches `PRACH_AI_BUDGET_USD` (default $2.00). Paid Google Maps calls count against the same budget.
- **Bounded output.** Gemini runs with thinking off or low and a token cap. Spoken lines are cached on disk, so a repeat costs nothing.

Inspect usage while the dev server runs:

```bash
curl http://localhost:3000/api/ai/usage          # spend, budget, calls and tokens per model, last 10 calls
curl "http://localhost:3000/api/ai/ping?via=vertex"   # one tiny metered call (dev only): vertex | studio | claude
tail -n 5 .ai-usage/usage.jsonl                  # raw rows: provider, endpoint, model, feature, tokens, $, ms, status
```

Each call is also logged to the server console as `[ai] provider model feature ok in=… out=… $… ms endpoint`.

### Visit analytics

Every page view and every step in the flow is stored in a Turso (libSQL) table, `prach_events`. `/analytics` shows the report and never writes.

| What is recorded | How |
|---|---|
| Page views, entry page, time on page (visible tab only) | `src/components/Analytics.tsx`, sent with `navigator.sendBeacon` to `POST /api/track` |
| How far each visit got in `/project` (pin → submit), and on which sample or region | `track("step")` in [`Project.tsx`](src/app/project/Project.tsx) |
| Outcomes: AI frame check (aligned or nudge), AI document check (problems found), Ask Prach questions (AI or rule engine), filings, officer decisions | `track()` calls in [`src/lib/analytics/track.ts`](src/lib/analytics/track.ts) |
| Country, region, city | Vercel's geo headers, on the deployed site only |
| Device, browser, OS, screen size, language, referring site | User agent and browser; the referrer is the site name only |

The report has headline numbers (visitors, new visitors, visits, page views, time per visit, filings, questions), visitors per day, the step funnel, AI outcomes, top pages, referrers, places, devices, and the last 40 visits with what each one did. You can filter by range (24 h to all time) and by environment (live site, local dev, preview).

**Not stored:** IP addresses, addresses typed into the search, questions typed to Ask Prach, or document contents. A visitor is a random id in their own browser. Bots and automated browsers (`navigator.webdriver`) are skipped. "Don't count this browser" on `/analytics` opts your own browser out. In production, `/analytics` needs the `ANALYTICS_KEY` passcode; in local dev it is open.

## Run it in 60 seconds

**Prerequisites:** Node.js 20.9 or newer (built with Node 22) and npm. Keys are optional.

```bash
git clone https://github.com/ashfaque-rifaye/prach.git
cd prach
npm install
npm run dev
```

Open:

- `http://localhost:3000`: the homepage. Add `?demo=1` for the self-running tour.
- `http://localhost:3000/project?place=indore`: the Indore project, step by step.
- `http://localhost:3000/authority`: the officer's desk. Click **Sample files**, or file from the project in another tab.

You should see the sample plot, its clay 3D street (from bundled OpenStreetMap data in [`public/osm/`](public/osm)), plans, the 3D twin, the rule check and the filing flow. With no keys, the satellite map, address search and Studio's photoreal city ask for a Google Maps key, and AI panels say AI is off.

**Turn on AI and Maps** (optional):

```bash
cp .env.example .env.local      # then fill in what you have; see Configuration
gcloud auth application-default login   # only for Vertex AI Gemini and Chirp voice
npm run dev
```

**Tests and checks:**

```bash
npm test          # 74 unit tests (Vitest)
npx tsc --noEmit  # typecheck
npm run lint
```

**On a phone:** run `npm run dev -- -H 0.0.0.0`, then open `http://<your-computer's-LAN-IP>:3000/inspect?demo=1` on a phone on the same network. Camera and GPS need HTTPS outside localhost, so use the deployed copy for a live walk-around.

**Package for production:**

```bash
npm run build     # copies the Cesium runtime, then builds
npm start         # serves on http://localhost:3000
```

It deploys to Vercel as a standard Next.js app; set the same variables in the project settings. Vertex AI and Chirp get their token from the local gcloud CLI, so on a host without it, use `GEMINI_API_KEY` (AI Studio) for Gemini; voice stays off. The metering log is written only where the filesystem is writable; on Vercel it is kept in memory per instance.

## Configuration

All variables are optional. Copy [`.env.example`](.env.example) to `.env.local`.

| Variable | Lights up | Notes |
|---|---|---|
| `PRACH_AI` | Every AI feature | Must be `on`; anything else keeps AI off |
| `PRACH_AI_BUDGET_USD` | Spend cap | Default `2`; counts AI and paid Maps calls |
| `ANTHROPIC_API_KEY` | Ask Prach (Haiku), as-built survey (Sonnet) | |
| `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION` | Gemini on Vertex AI (primary), Chirp voice | Uses gcloud Application Default Credentials; location defaults to `global` |
| `GEMINI_API_KEY` | Gemini on AI Studio (fallback) | Runs Gemini 3.1 Flash-Lite |
| `CHIRP_VOICE` | Guide voice name | Default `Aoede` |
| `PRACH_ASSIST` | Ask Prach engine order | `gemini` tries Gemini Flash-Lite before Claude Haiku |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Satellite map, Photorealistic 3D Tiles in Studio | Sent to the browser: restrict by HTTP referrer |
| `GOOGLE_MAPS_KEY` | Address search (Places New), Static Maps for the frame check, Street View, Air Quality, Weather, Solar | Server-side only. Without Static Maps the frame check uses Esri World Imagery |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Visit analytics: recording and the `/analytics` report | The table `prach_events` is created on first use |
| `ANALYTICS_KEY` | Passcode for `/analytics` in production | Without it, the report is closed in production |

## API

All routes are under `src/app/api/`. None returns secrets.

| Method | Path | What |
|---|---|---|
| GET | `/api/places?q=…` · `?id=…` | Address autocomplete (India) and place location, Places API (New) |
| GET | `/api/osm?lat=…&lng=…` | Buildings, streets, parks and trees around a point (Overpass mirrors, cache, bundled samples) |
| GET | `/api/site/env?lat=…&lng=…` | Air quality, weather, rooftop solar, Street View availability |
| GET | `/api/site/streetview?lat&lng&plat&plng` | Street View photo from a panorama towards the plot (cached) |
| GET | `/api/site/around?lat=…&lng=…` | Up to six Street View panoramas around the plot (free metadata lookups, cached) |
| POST | `/api/ai/frame-check` | Gemini checks the plot frame on the satellite photo |
| GET · POST | `/api/ai/plan` | Readiness · Gemini reads a plan drawing into room boxes |
| POST | `/api/ai/doc-check` | Gemini cross-checks ownership papers against the project |
| GET · POST | `/api/assist` | Readiness · Ask Prach (Claude Haiku) answers and returns actions |
| GET · POST | `/api/analyze` | Readiness · two-model as-built photo survey |
| GET · POST | `/api/voice` (`?op=tts` · `?op=stt`) | Readiness · Chirp 3 HD speech and Chirp 3 transcription |
| GET | `/api/ai/usage` | Spend, budget, calls and tokens per model |
| POST | `/api/track` | Visit beacon: one page view, time on page or flow event (always 204) |
| GET | `/api/analytics?days=30&env=production` | Read-only visit report; header `x-analytics-key` in production |
| GET | `/api/ai/ping?via=vertex\|studio\|claude` | Dev only: one tiny metered call per endpoint |
| GET · POST | `/api/dev/plate`, POST `/api/dev/save` | Dev only: save exported 3D frames and generated media |

## Project layout

| Path | What |
|---|---|
| [`src/app/home/`](src/app/home) | Homepage: film hero, story reel, data story, live 3D street |
| [`src/app/project/`](src/app/project) | The seven-step project flow, panels per step, map, 3D twin, trace editor, Ask Prach, guide |
| [`src/app/authority/`](src/app/authority) | Building officer's desk |
| [`src/app/studio/`](src/app/studio) | Photoreal 3D city studio (CesiumJS) |
| [`src/app/inspect/`](src/app/inspect), [`src/app/memo/`](src/app/memo) | As-built phone walk-around and memos |
| [`src/app/api/`](src/app/api) | Server routes (see [API](#api)) |
| [`src/lib/rules/`](src/lib/rules) | Rule engine, rule packs with clause references, tests |
| [`src/lib/project/`](src/lib/project) | Plot frame, planner, Indore and TN rules, approval routes, filings, DXF, sun, samples, tests |
| [`src/lib/site/`](src/lib/site) | OSM read, geo helpers, feasibility, tests |
| [`src/lib/ai/`](src/lib/ai) | Claude, Gemini and Chirp clients, all through the meter |
| [`src/lib/analytics/`](src/lib/analytics), [`src/app/analytics/`](src/app/analytics) | Visit tracking (browser and Turso store) and the read-only report |
| [`src/lib/vision/`](src/lib/vision) | Two-model as-built photo survey |
| [`src/lib/twin/`](src/lib/twin) | three.js street and building twin |
| [`src/components/`](src/components) | Shared UI: twins, demo director, compare slider, tab bar |
| [`public/osm/`](public/osm) | Bundled OpenStreetMap data for the sample plots (ODbL) |
| [`public/docs/samples/`](public/docs/samples) | Watermarked specimen documents for the document check |
| [`public/media/`](public/media) | AI illustrations and films; each is optional ([list](src/lib/media.ts)) |
| [`docs/img/`](docs/img) | README images (real captures) |
| [`scripts/copy-cesium.mjs`](scripts/copy-cesium.mjs) | Copies the Cesium runtime and pdf.js worker into `public/` before dev and build |

## How the demo was made

<a id="demo-video"></a>**Demo video:** [youtu.be/z8kOnoe92p8](https://youtu.be/z8kOnoe92p8) (2:59, 4K, English subtitles). The video files are kept out of this repository on purpose: generated media does not go into git.

The film is a real capture of the app, not a screen recording:

1. **Capture without stutter.** A Playwright script drives the dev server (AI on) through the whole Indore flow in one take: typing, clicks, frame check, plan request, 3D, rules, documents, filing and the officer's approval. An init script replaces the page clock (timers, `requestAnimationFrame`, `performance.now`, CSS and Web animations) with virtual time. Each frame is stepped 1/30 s and grabbed with Chrome DevTools `Page.captureScreenshot` at 2560×1440, so every frame is complete however slow the page is.
2. **Narration.** Lines are spoken by the app's own `/api/voice` (Chirp 3 HD, en-IN), a synthetic voice, and metered like any other call.
3. **Edit.** Remotion 4 assembles the take. It adds click ripples with labels ("Click · Start a project") and key hints (↓, Home, Enter, typing), a short step chip, and one-line burned-in captions plus a one-line `.srt` track. The camera zooms only where there is something small to read. A gentle grade (slightly darker, more contrast, soft vignette) keeps the cream UI from glaring. Cuts land on the beat of the score, which ducks under the voice.
4. **Added material.** Title, data and architecture scenes are code-drawn canvas animations. Two short b-roll clips (the family, the approved home) were generated with Google Flow (Veo 3.1). The music was generated with Flow Music. All of it is AI-generated, and none is shown as the product.
5. **4K render.** Remotion renders every frame at 3840×2160. Captured takes are read frame-exactly, and where a take is sped up by a non-whole factor the two nearest frames are blended, so motion stays smooth instead of stepping. The 1080p title and data scenes are upscaled locally with Lanczos before the render. Output is H.264, loudness normalised to −14 LUFS.

## Notes

- **When.** Built 27–29 Nov 2026 for BUILD 2036. The repository starts from Create Next App (commit `89ec1bb`); everything after it was written for this hackathon.
- **Credits and data.** Map data © OpenStreetMap contributors (ODbL). Satellite imagery and Photorealistic 3D Tiles © Google; frame-check fallback imagery © Esri World Imagery. Audit figures from the Comptroller and Auditor General of India. CesiumJS, three.js, pdf.js and dxf-parser under their own licences. Photoreal street views made with Realistic Vision V6 (CreativeML OpenRAIL-M), ControlNet v1.1 depth and canny, and the sd-vae-ft-mse VAE.
- **Not done yet.** MP Bhumi Vikas Rules Rule 42 tables are not extracted. There is no accuracy benchmark for the AI checks on real plots or buildings. The two-model as-built survey has not been benchmarked on real buildings. Filing to real portals is not possible.
- **Feature requests.** Open an issue with the city, the rule or the screen.
- **License.** None chosen yet: all rights reserved until the team picks one.
