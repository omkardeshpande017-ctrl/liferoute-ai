# LifeRoute AI

LifeRoute AI is a full-stack emergency coordination **simulation** for HACKNOVA. It demonstrates how dispatchers, drivers and hospital teams can avoid sending a fictional patient to a hospital that lacks requested resources. Real emergencies in India should be directed to [112](https://www.mha.gov.in/emergency-response-support-system-erss). Use only synthetic cases, locations, donor profiles and availability.

## Demo and source

- [Public simulator and role workspaces](https://liferoute-ai.onrender.com/)
- [Private project source](https://github.com/omkardeshpande017-ctrl/liferoute-ai)
- [REST API documentation](https://liferoute-ai.onrender.com/api-docs)
- [Architecture and persistence](docs/architecture.md)
- [Model training and evaluation](docs/model.md)
- [Hackathon walkthrough](docs/demo.md)

## Working flows

Citizens can register and send a simulated SOS with permission to share a fictional pickup zone. Dispatch reviews requirements, ranks available ambulances by geospatial distance and required equipment, and atomically creates a case and assigns a vehicle. The assigned ambulance driver receives the case. Mandatory facility, inventory and freshness checks precede hospital ranking. A hospital or doctor confirms the offer to reserve resources. Other sites cannot accept the offer. Drivers view the confirmed schematic route and progress the timeline to handoff. Case closure releases the vehicle, records the journey and consumes allocated inventory pending a hospital refresh.

Hospital staff update revisioned resource counts. Authorized automatic fallback can offer the next eligible hospital when a previous offer fails or a pre-departure hold expires. Patient and family views expose only explicitly linked cases. Blood SOS lets fictional banks coordinate stock, opted-in donor alerts and screening appointments. Forecasts and synthetic incident clusters are advisory.

## Stack and deployment

React, Vite, TypeScript for new frontend modules, Tailwind, Motion, React Router, React Query, Recharts and Leaflet run in the browser. Node, Express, Mongoose and Socket.IO serve the app from the same HTTPS origin. New backend modules use TypeScript and Zod. MongoDB Atlas persists the records. A separate Python FastAPI service uses NumPy, Pandas, scikit-learn and Joblib for reproducible synthetic forecasts. Older validated components remain JavaScript.

Render serves React and Express together so secure same-origin cookies and Socket.IO work without sharing credentials across origins. Configure the separate Python service using [render.yaml](render.yaml). Set MongoDB and application credentials in Render, never Git. Setup and scope details are in [the architecture notes](docs/architecture.md). Render Free services may sleep, causing a cold start. The app uses a labelled local advisory when the FastAPI service is unavailable.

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
python -m unittest -v test_service.py
uvicorn main:app --host 127.0.0.1 --port 8100
```

Set `ML_SERVICE_URL=http://127.0.0.1:8100` for the local bridge. Set `APP_ORIGIN` only when the browser origin is known. Production requires HTTPS, and auth uses a Secure, HttpOnly, SameSite=Strict cookie backed by a revocable database session.

### Security and testing

Use the existing private Render demo password for seeded staff accounts. Register new citizen or donor accounts without staff privileges. Registered accounts receive a one-time recovery key. Save it securely. Session revocation closes authenticated Socket.IO connections. The database user is scoped to the LifeRoute database. Do not place real patient information, real locations or credentials in demo forms, logs or files.

Run `npm test` for unit and Socket.IO checks and `npm run build` for the release bundle. Set `TEST_MONGO_URI` to a **fresh local** database named `liferoute_*` on a replica set, then run `npm run test:integration`. Use a fresh database for each run. It tests SOS, fleet assignment, offer alerts, simultaneous last-bed requests, role isolation, full handoff, fallback, hold expiry and account recovery. CI runs Node and Python checks.

### Known limits

The current route map and fleet location are schematic simulation data. There is no government dispatch, real traffic, live hospital feed, Google OAuth, SMS or email provider connected. The existing multilingual resource intake does not translate the entire application. Staff demo provisioning is configuration-based. Real-world verification, a data retention policy for any future clinical data, and professional validation would be required before operational use.
