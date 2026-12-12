import React, { useEffect, useState } from 'react';

const labels = { icu_bed: 'ICU beds', general_bed: 'General beds', oxygen_unit: 'Oxygen units', specialist_slot: 'Specialist slots', ventilator: 'Ventilators', blood_unit: 'Blood units' };

export function CapacityIntelligence({ api }) {
  const [reports, setReports] = useState(null);
  const [facility, setFacility] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    api('/capacity-intelligence').then(rows => { if (active) setReports(rows); }, failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [revision]);

  const selected = reports?.find(report => report.id === facility) ?? reports?.[0];

  return <section className="panel capacity-intelligence">
    <h2>Hospital capacity intelligence</h2>
    <p>Compare recently verified free units against next-day request estimates trained on fictional history. The forecast does not estimate future vacancy or affect hospital eligibility.</p>
    <button onClick={() => setRevision(value => value + 1)}>Refresh capacity snapshot</button>
    {!reports && !error && <p role="status">Loading capacity intelligence…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {reports?.length === 0 && <p>No hospitals are visible for this account.</p>}
    {selected && <>
      <label>Hospital<select value={selected.id} onChange={event => setFacility(event.target.value)}>{reports.map(report => <option value={report.id} key={report.id}>{report.name}</option>)}</select></label>
      <div className="readiness-table" tabIndex="0" role="region" aria-label="Capacity intelligence results"><table>
        <thead><tr><th scope="col">Resource</th><th scope="col">Verified free now</th><th scope="col">Next-day demand</th><th scope="col">Observed error range</th><th scope="col">Planning signal</th><th scope="col">Model and holdout error</th></tr></thead>
        <tbody>{selected.items.map(row => <tr key={row.resource}>
          <th scope="row">{labels[row.resource]}</th>
          <td>{row.available ?? 'Unverified'}</td><td>{row.estimate}</td><td>{row.range.join('–')}</td><td>{row.signal}</td>
          <td>{row.method}<small>{row.validationDays}-day holdout MAE {row.meanAbsoluteError.toFixed(1)} · Weekly baseline {row.baselineError.toFixed(1)}</small></td>
        </tr>)}</tbody>
      </table></div>
      <p><small>Ranges use the largest error observed on rolling synthetic holdout predictions.</small></p>
    </>}
  </section>;
}

export function CaseCapacity({ row, requirements }) {
  return <dl className="case-capacity">
    {Object.entries(labels).filter(([key]) => requirements[key] > 0).map(([key, label]) => <div key={key}>
      <dt>{label}</dt><dd>{row.reasons.includes('Stale or unknown capacity') ? 'Unverified' : (row.available?.[key] ?? 'Unknown') + ' free'} / {requirements[key]} required</dd>
    </div>)}
  </dl>;
}
