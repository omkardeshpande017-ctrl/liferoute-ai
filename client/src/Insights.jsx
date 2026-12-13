import React from 'react';

const resources = [['icu_bed', 'ICU beds'], ['general_bed','General beds'], ['oxygen_unit','Oxygen units'], ['specialist_slot','Specialist slots'], ['ventilator', 'Ventilators'], ['blood_unit', 'Blood units']];
const closedStates = new Set(['CANCELLED', 'CLOSED', 'ESCALATED']);
const factors = [['C', 'Capability', 40], ['R', 'Resource fit', 30], ['T', 'Simulated ETA', 20], ['H', 'Readiness', 10]];

export function isActiveCase(item) {
  return !closedStates.has(item.status);
}

export function isFreshHospital(hospital, now, freshnessMs=hospital.freshnessMs??300000) {
  if (hospital.updatedAt == null) return false;
  const age = now - new Date(hospital.updatedAt).getTime();
  return age >= 0 && age <= freshnessMs;
}

export function QueueControls({ query, status, onQuery, onStatus, shown, total }) {
  return <div className="queue-controls">
    <label>Search cases<input type="search" value={query} placeholder="Case ID, pickup or capability" onChange={event => onQuery(event.target.value)} /></label>
    <label>Status<select value={status} onChange={event => onStatus(event.target.value)}>
      <option value="all">All cases</option><option value="active">Active</option><option value="pending">Awaiting response</option><option value="resolved">Resolved</option>
    </select></label>
    <small aria-live="polite">{shown} of {total} cases</small>
  </div>;
}

export function ScoreBreakdown({ values, weights }) {
  return <dl className="score-breakdown">{factors.map(([key, name, weight]) => <div key={key}>
    <dt>{name} <small>{weights ? Math.round(weights[key]*100) : weight}% weight</small></dt>
    <dd><meter min="0" max="100" value={values[key]} aria-label={name} /> <span>{Math.round(values[key])}</span></dd>
  </div>)}</dl>;
}

export function Readiness({ hospitals, now }) {
  const verified = hospitals.filter(hospital => hospital.active && isFreshHospital(hospital, now));
  return <>
    <div className="readiness-summary panel">
      <h2>Verified capacity</h2>
      <p>{verified.length} of {hospitals.length} visible hospitals have active, verified counts. Stale counts require staff verification.</p>
      <div className="readiness-totals">{resources.map(([key, name]) => <div key={key}><strong>{verified.reduce((total, hospital) => total + (hospital.available?.[key] ?? 0), 0)}</strong><span>{name} available</span></div>)}</div>
    </div>
    <section className="panel">
      <h2>Hospital readiness</h2>
      {hospitals.length === 0 ? <p>No hospital records available.</p> : <div className="readiness-table" tabIndex="0" role="region" aria-label="Hospital readiness table"><table>
        <thead><tr><th scope="col">Hospital</th><th scope="col">Capacity status</th>{resources.map(([key, name]) => <th scope="col" key={key}>{name} <small>Free / reserved</small></th>)}</tr></thead>
        <tbody>{hospitals.map(hospital => {
          const status = !hospital.active ? 'Inactive' : isFreshHospital(hospital, now) ? 'Verified' : 'Needs verification';
          return <tr key={hospital._id}><th scope="row">{hospital.name}</th><td><span className={'pill ' + (status === 'Verified' ? '' : 'pill-attention')}>{status}</span></td>{resources.map(([key]) => <td key={key}>{hospital.available?.[key] ?? '—'} / {hospital.reserved?.[key] ?? '—'}</td>)}</tr>;
        })}</tbody>
      </table></div>}
    </section>
  </>;
}

export function OfferCountdown({ expiresAt, now }) {
  const seconds = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
  if (!Number.isFinite(seconds)) return null;
  return <span className={'pill ' + (seconds <= 20 ? 'pill-attention' : '')}>{seconds > 0 ? seconds + 's remaining' : 'Awaiting expiry update'}</span>;
}
