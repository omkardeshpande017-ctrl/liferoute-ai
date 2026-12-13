# LifeRoute AI

**Right Hospital. Right Resources. Right Time.** LifeRoute AI is a full-stack emergency coordination simulation for HACKNOVA. Dispatchers, drivers and hospital teams use it to verify capacity before routing a fictional patient. Use only synthetic cases, locations, donor profiles and availability.

## Demo and source

- [Public simulator and role workspaces](https://liferoute-ai.onrender.com/)
- [Private project source](https://github.com/omkardeshpande017-ctrl/liferoute-ai)
- [REST API documentation](https://liferoute-ai.onrender.com/api-docs)
- [Architecture and persistence](docs/architecture.md)
- [Database schema](DATABASE_SCHEMA.md)
- [Model training and evaluation](docs/model.md)
- [Hackathon walkthrough](docs/demo.md)
- [Test results and feature checklist](TEST_REPORT.md)

## Working flows

Dispatch can open a case directly or assign a vehicle to a consented citizen simulation request. A classifier suggests a category and capability tags from the optional fictional description. The dispatcher reviews the suggestion and selects severity and care requirements. Missing vitals remain blank.

Matching excludes hospitals with missing capabilities, stale or insufficient stock, an unavailable emergency department, or an invalid ETA. Dispatch can compare up to three eligible hospitals and read the reason each alternative was excluded. A receiving hospital accepts or rejects its own offer. Acceptance reserves inventory atomically. Authorized fallback revalidates the next hospital after an unsuccessful offer or expired pre-departure hold.

Dispatch explicitly approves the destination before the route opens. The assigned ambulance marks departure and arrival. The receiving hospital records handover before dispatch completes the case. Completion records occupancy and releases the vehicle. Hospital staff can update their own inventory. Administrators can provision, deactivate and recover staff accounts. Patient and family views expose only linked cases. The existing blood coordination, synthetic forecasts and incident clusters are available in their own workspaces.

## Stack and deployment

React, Vite, TypeScript, Tailwind, Motion, React Router, Axios, React Query, Lucide, Recharts and Leaflet run in the browser. Node, Express, Mongoose and Socket.IO serve the app from the same HTTPS origin. The API uses TypeScript modules with Zod validation alongside existing JavaScript modules. MongoDB Atlas persists the records. A separate Python FastAPI service runs the NLP classifier, ranking and synthetic forecasts.

Render serves the frontend and API together. Configure the separate FastAPI service using [render.yaml](render.yaml) or the dashboard. Provide `MONGO_URI`, `JWT_SECRET` and demo seed settings through Render. Put the Python HTTPS origin in the web service's `ML_SERVICE_URL` and set the same private `ML_SERVICE_TOKEN` on both services. Use `/healthz` for both checks. Render Free services may require a cold start. The app uses labelled local rules when FastAPI is unavailable.

## Local development

Use Node 22.18+ and Python 3.13. Start a dedicated replica set such as `docker compose up -d`, then create `.env` from `.env.example`. Set a strong JWT secret, a private fictional demo password and `SEED_DEMO=true` for the dedicated demo database. The app never overwrites existing account passwords or inventory during seeding.

```sh
npm ci
npm run dev
npm run build
npm start
```

```sh
cd ai-ml-service
python -m pip install -r requirements.txt
python training.py
python intelligence.py
python -m unittest -v test_service.py
uvicorn main:app --host 127.0.0.1 --port 8100
```

Set `ML_SERVICE_URL=http://127.0.0.1:8100` for the local bridge. Export the same development `ML_SERVICE_TOKEN` in both processes. See `.env.example` for configurable ranking weights, freshness and offer timeout. Configure `APP_ORIGIN` when the browser origin is known. Production requires HTTPS. Sessions use Secure, HttpOnly, SameSite=Strict cookies backed by revocable database records.

### Security and testing

The Render service owner can retrieve the private `DEMO_PASSWORD` from Environment. Demo usernames are listed on the demo sign-in page. Citizen and donor signup grants only those roles. Self-registered accounts receive a one-time recovery key. Admins can issue expiring staff recovery keys. Session revocation closes authenticated Socket.IO connections.

Run `npm test` for unit and Socket.IO checks and `npm run build` for the release bundle. Set `TEST_MONGO_URI` to a **fresh local** database named `liferoute_*` on a replica set, then run `npm run test:integration`. Use a fresh database for each run. It tests SOS, fleet assignment, offer alerts, simultaneous last-bed requests, role isolation, full handoff, fallback, hold expiry and account recovery. CI runs Node and Python checks.

### Known limits

Routes and fleet locations are schematic. The feature checklist records the outstanding routing-provider, analytics, detailed inventory and demo-reset requirements. The system is for fictional emergency coordination and has no clinical validation.
