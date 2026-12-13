import React, { useEffect, useState } from 'react';

const labels = {
  CREATED: 'Case opened',
  MATCHING: 'Finding an eligible hospital',
  PENDING_CONFIRMATION: 'Waiting for hospital confirmation',
  CONFIRMED: 'Hospital confirmed',
  DESTINATION_CONFIRMED: 'Dispatcher confirmed destination',
  HANDOVER_CONFIRMED: 'Receiving hospital confirmed handover',
  EN_ROUTE: 'Ambulance en route',
  ARRIVED: 'Arrived at hospital',
  CLOSED: 'Case completed',
  CANCELLED: 'Case cancelled',
  ESCALATED: 'Referred to dispatcher',
};

export default function Patient({ api, account, signOut, family, citizen }) {
  const [cases, setCases] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stopped = false;
    let timer;
    async function refresh() {
      try {
        const result = await api('/patient/cases');
        if (!stopped) { setCases(result); setError(''); }
      } catch (failure) {
        if (!stopped) setError(failure.message);
      } finally {
        if (!stopped) timer = setTimeout(refresh, 3000);
      }
    }
    refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  return <>
    <header><div className="brand">✚ LifeRoute <b>AI</b></div><span>{family ? 'Family portal' : 'Patient portal'} · {account}</span><button onClick={signOut}>Sign out</button></header>
    <main className="patient-portal">
      <h1>Track your case</h1>{citizen}
      <p>Updates for cases explicitly linked to this fictional account by dispatch.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {cases === null && !error && <p role="status">Loading cases…</p>}
      {cases?.length === 0 && <section className="panel"><h2>No linked cases yet</h2><p>When dispatch links a simulated case to this account, its progress appears here.</p></section>}
      {cases?.map(item => <article className="panel" key={item._id}>
        <h2>Case {item._id.slice(0, 8)}</h2>
        <p className="pill">{labels[item.status] ?? item.status}</p>
        {item.destination && <p><strong>Confirmed hospital</strong> · {item.destination.name}</p>}
        <ol className="patient-timeline">{item.timeline.map(({ status, at }, index) => <li key={index}>
          <strong>{labels[status] ?? status}</strong><time dateTime={at}>{new Date(at).toLocaleString()}</time>
        </li>)}</ol>
      </article>)}
    </main>
  </>;
}
