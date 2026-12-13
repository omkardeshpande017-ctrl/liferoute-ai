# LifeRoute AI database schema

The MongoDB replica set is the source of truth. Hospitals, cases and users retain their existing document IDs and collections. New cases opt into dispatch destination approval and hospital handover with `coordinationV2`.

| Mongoose model | Document contents and relationships |
| --- | --- |
| User | Role, optional hospital ID, normalized login, bcrypt hash, disabled flag and optional recovery hash and expiry |
| AuthSession | Session ID, user ID and expiration with a TTL index |
| Hospital | Location, capability tags, operational status and available, reserved and occupied counts. A revision prevents stale edits. Update time, source and actor identify the last verification. |
| Ambulance | Capacity, equipment, availability and a GeoJSON location with a geospatial index. An assignment references a case. |
| EmergencyIncident | Consented fictional pickup zone, owner and optional case and ambulance assignment |
| Case | Owner, assigned team, requirements, optional intake, state, timeline, embedded offers, reservation destination and hold expiry. New records also record destination approval and handover time. |
| Audit | Actor, event, entity and time |
| Notice | Audience scope, entity, title, read state and creation time |
| BloodBank, BloodRequest, BloodSos, SimulationDonor | Fictional bank inventory, requests, scoped outreach and opted-in donor profiles |

Capabilities and counts are embedded in the hospital record. Offers and hold state are embedded in the case record. Recommendation output and prediction results are computed on demand. The model service has no database credentials or write access.

```mermaid
erDiagram
    USER ||--o{ AUTH_SESSION : opens
    HOSPITAL o|--o{ USER : staffs
    USER ||--o{ CASE : creates
    USER ||--o{ EMERGENCY_INCIDENT : raises
    EMERGENCY_INCIDENT o|--o| CASE : produces
    AMBULANCE o|--o{ CASE : transports
    CASE ||--o{ OFFER : contains
    HOSPITAL ||--o{ OFFER : receives
    HOSPITAL o|--o{ CASE : receives
```

Acceptance rechecks the current offer, department status, verified freshness and available quantities. The inventory change, case update and audit commit together. A competing transaction must revalidate against the new state. Cancellation and pre-departure expiry release inventory. An en-route reservation stays in place until the workflow handles it. Completion converts the held quantity to occupied inventory. Seeding preserves existing credentials and counts.
