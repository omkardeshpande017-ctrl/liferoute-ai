# LifeRoute architecture

The rebuild preserves the MongoDB records and the public Render URL. The backup branch holds the previous release. The rebuild isolates authentication, incident and fleet coordination, API contracts, and ML behind explicit module boundaries so they can be tested independently.

```mermaid
flowchart LR
  Citizen["Citizen or demo visitor"] --> UI["React, Vite and TypeScript"]
  Staff["Authorized roles"] --> UI
  UI -->|"Same-origin HTTPS and session cookie"| API["Express REST and Socket.IO"]
  API --> Auth["Session and account policy"]
  API --> Ops["Incident, fleet and hospital coordination"]
  Ops --> Atlas["MongoDB Atlas replica set"]
  API -->|"TLS and scoped service bearer token"| ML["FastAPI inference service"]
  ML --> Model["Versioned model and evaluation artifacts"]
```

## Deployment model

One Render Node service serves the React build, API and WebSocket endpoint from the same origin. A separate FastAPI service receives fictional descriptions and candidate attributes. Express uses labelled local rules when FastAPI fails or returns inconsistent output. Express alone authorizes cases, transitions and inventory changes.

## Persistence and access

- Session records store a JWT identifier, user ID and expiration. MongoDB expires records with a TTL index. Signing out deletes the session and disconnects its sockets.
- Incoming synthetic incidents are distinct from clinician-reviewed cases. A dispatcher assigns an available fictional vehicle in a transaction that also creates the linked case. The assigned driver sees the case via scoped operations APIs. Case closure or cancellation returns the vehicle to the pool.
- Hospital offers and inventory remain in the existing collections. Reservation acceptance, release, and audit messages share one MongoDB transaction. Old documents do not require a destructive migration.
- Public simulation uses isolated fictional fixtures. Session and role checks apply to operational data.
- Current GPS and coordinates describe a simulation. Routing providers must never receive real location data without a separately authorized integration.

```mermaid
flowchart TD
  I["Dispatch reviews description and requirements"] --> M["Filter and rank eligible hospitals"]
  M --> O["Offer to a selected hospital"]
  O -->|"Reject or expire"| M
  O -->|"Accept and reserve"| D["Dispatch approves destination"]
  D --> E["Ambulance departs and arrives"]
  E --> H["Receiving hospital confirms handover"]
  H --> C["Dispatch closes the case and records occupancy"]
```
