# LifeRoute AI — HACKNOVA 2027
MERN simulation, not a real emergency system. Use synthetic information only. Node 22+, npm, MongoDB Atlas or a replica set required (transactions do not work on standalone MongoDB).

## Start
1. `npm install`
2. Copy `.env.example` to `.env` (`cp .env.example .env` on Linux/macOS or `Copy-Item .env.example .env` in PowerShell). Set MONGO_URI to your Atlas connection string and a random JWT secret of at least 32 characters. Set a private demo password before first start.
3. `npm run dev` and open http://localhost:5173. For production build: `npm run build` then `npm start` (port 4000). Use HTTPS and private access; do not expose demo accounts publicly.
4. `npm test` runs dependency-free engine tests.

Accounts: dispatcher, paramedic, admin, citycare, lifeline, general. All use DEMO_PASSWORD from first initialization. Seed only inserts missing records. Changing the environment password does not rotate existing passwords. Use a new demo database for a clean rehearsal.

## Demo
Open separate browser tabs and sign in as dispatcher and hospital staff. In hospital directory verify current counts for CityCare and Lifeline (five-minute freshness). Create cardiac case with 1 ICU bed and 1 ventilator. Rank: General excluded. Send CityCare offer, reject from CityCare, rerank and send Lifeline offer. Accept from Lifeline, observe reservation and schematic route. Mark EN_ROUTE, ARRIVED, CLOSED. Closure consumes allocated capacity; staff can later update free counts. Cancel before departure releases capacity. Offers expire after 90 seconds and are reconciled on polling. No automatic rerouting.

## Architecture and scope
React/Vite → Express/JWT → MongoDB/Mongoose. Case documents embed offers, timeline and reservation requirements; hospital documents embed capacities and capabilities. MongoDB transactions coordinate hospital and case updates and audit. Ranking follows 40/30/20/10 weights; mandatory capability is binary, resource score is capped relative to requested count, readiness is seeded. Static ETA and schematic map only, no external map integration. Polling instead of WebSockets. Admin can update capacity and read audit, not create accounts or hospitals through UI. Paramedic sees own cases; dispatcher sees all simulated cases. Blood inventory is an added synthetic resource, not donor matching or blood compatibility. No clinical diagnosis or triage model.

AI lab: multinomial naive Bayes trained on 15 embedded synthetic administrative phrases; regex quantity extraction; ordinary least squares on seven synthetic daily counts. No clinical validation or accuracy claim. AI never controls routing or reservations. No external AI API needed.

## Verification limits
Engine unit tests included. Full database integration, concurrent acceptance, browser and deployment tests must be run against your configured MongoDB replica set. The schematic map does not provide road directions. No real hospital feeds, clinical use, donor registry, or production security certification. Future work: scoped hospital case projections, account management, actual map adapter, automated integration tests, CSRF/security review, deployment monitoring.

## Hardening release
Explicitly set SEED_DEMO=true only on a private synthetic database for initial provisioning; disable after provisioning. Existing accounts are unchanged. Rotate shared demo credentials before any wider access. TRUST_PROXY=1 only behind exactly one trusted reverse proxy. Health endpoint: /healthz. Use HTTPS. Capacity PATCH now requires expectedRevision (integer, default 0 for old records); the bundled frontend sends it and rejects stale edits. Reload counts before retrying. Reservation changes increment revision without refreshing the manual verification timestamp. Hospital responses filter other hospitals' offers and destinations. CSP permits inline styles for existing chart rendering. Polling is sequential within each polling loop. Existing UI and algorithms are preserved.

## Release gates (not yet executed)
- Install dependencies, generate and commit package-lock.json, run npm audit and resolve findings; then use npm ci in CI.
- Run npm run build and npm start against a dedicated replica-set database; verify /healthz.
- Execute the demo workflow above, including two simultaneous accepts for the last bed (only one succeeds), repeated accept (no duplicate reservation), expired offer, cancellation and closure.
- In two hospital sessions load the same counts, save one, then save the other: expect 409. Verify stale capacity remains stale after reservation changes.
- Check hospital A cannot read hospital B's offers or route; paramedic cannot read another owner's case; anonymous API returns 401.
- Verify login, logout, mobile layout, NLP and ML tabs, audit, polling and browser console/CSP. Check reverse proxy, backups, restore and monitoring before deployment.
- Remaining limitations: shared demo credentials, no account management or revocation, no clinical validation, no live routing, no automated database/browser integration tests, no donor matching. This is a hardened simulation candidate, not a certified production system.

Local verification: Node 22 syntax check and 11 engine tests passed. Dependency installation unavailable in offline environment; frontend build, dependency audit and MongoDB tests not verified.

## Role portals and hybrid capacity

The landing page offers separate Dispatch, Ambulance, Hospital, Doctor, and Patient portals. Use the configured demo password with the account selected in each portal. Fictional patient accounts are read-only. Dispatch can link one to a new simulation case. Doctors and hospital staff can see incoming offers and edit inventory for their own hospital. Ambulance accounts can access their own cases.

Demo seeding provisions five fictional hospitals. Seed counts initialize a synthetic baseline. Hospital and doctor updates verify the current free counts and record the source, timestamp, actor, and revision. Matching excludes stale data, inactive hospitals, missing capability, and insufficient required inventory. The workspace lists up to three eligible options plus exclusion reasons. An optional per-case fallback authorizes offering the next eligible hospital after rejection or timeout. Offer expiry is evaluated by the existing case polling loop. Acceptance is still required before capacity is reserved or a destination is confirmed.

### API

| Endpoint | Role and purpose |
| --- | --- |
| POST /api/auth/login | Authenticate a demo account |
| GET /api/dispatch/patients | Dispatcher or ambulance lists fictional patient IDs |
| GET /api/patient/cases | Patient views only linked cases and public milestones |
| GET /api/hospitals | Operations and administrative accounts read capacity within their role |
| PATCH /api/hospitals/:id/resources | Hospital staff or admin verifies free inventory with the expected revision |
| POST /api/emergencies | Dispatcher or ambulance opens a case and can opt into fallback |
| POST /api/matching/:id | Case operator ranks eligible hospitals |
| POST /api/cases/:id/offers | Case operator sends an offer |
| POST /api/offers/:id/response | Receiving hospital staff accepts or rejects |
| GET /api/emergencies/:id/route | Authorized operator or receiving staff reads the schematic route |

### Architecture

```mermaid
flowchart LR
  Browser["React role portals"] -->|"HTTPS and JWT"| API["Express API on Render"]
  Browser <-->|"Socket.IO alerts and simulated GPS"| API
  API --> Match["Eligibility and weighted rank"]
  API -->|"Transactional reservations and audit"| Atlas["MongoDB Atlas"]
```

### Data relationships

```mermaid
erDiagram
  USER ||--o{ CASE : operates
  USER o|--o{ CASE : tracks_as_patient
  HOSPITAL ||--o{ USER : employs
  CASE ||--o{ OFFER : embeds
  HOSPITAL ||--o{ OFFER : receives
  HOSPITAL ||--o{ CASE : hosts_confirmed
  CASE ||--o{ AUDIT : references
```

### Dispatch workflow

```mermaid
flowchart LR
  Open["Open synthetic case"] --> Rank["Filter and rank by verified capacity"]
  Rank --> Offer["Offer to hospital"]
  Offer -->|"Accepted"| Reserved["Reserve required resources"]
  Offer -->|"Rejected or timed out"| Fallback["Next eligible hospital if authorized"]
  Fallback --> Offer
  Reserved --> Journey["Simulated ambulance route"]
  Journey --> Close["Arrival and closure"]
```

### Hospital capacity intelligence

Readiness and AI Lab compare current verified counts with next-day advisory demand from deterministic fictional hospital histories. The forecast compares regularized seasonal regression with a seven-day baseline on a calibration window, then evaluates the selected method on a separate rolling holdout. The report includes mean absolute error and a range based on the largest holdout error. Forecast outputs never enter the routing eligibility calculation or reserve resources. The ranking card shows the required units next to the hospital's free units for each requested resource.

## PulseForge hackathon workflow

The presentation-led workflow adds a clinician-specified specialist slot, a five-minute pre-departure resource hold, a separately linked family portal, and simulated Blood SOS. A bank operator can acknowledge a request by reserving recorded stock or alerting available exact-group fictional donor accounts with explicit consent. Donors can request a screening window, which only the assigned bank can schedule. Screening is a simulated appointment step and does not indicate clinical eligibility or compatibility. Stock is not added when screening is scheduled.

Dispatch and ambulance operators can save up to ten fictional intake drafts locally within the open browser tab during a network interruption. Drafts exclude patient and family links and require manual review and submission after reconnection.
