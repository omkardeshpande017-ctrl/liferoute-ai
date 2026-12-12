import React, { useEffect, useState } from 'react';

export default function OfflineDrafts({ account, getDraft, restore }) {
  const key = 'liferoute.synthetic-drafts.' + account;
  const [drafts, setDrafts] = useState(() => {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) || '[]');
      return Array.isArray(stored) ? stored : [];
    } catch { return []; }
  });
  const [online, setOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  function store(next, message) {
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      setDrafts(next);
      setStatus(message);
    } catch { setStatus('This browser could not save the draft queue.'); }
  }

  return <details className="panel intake-panel" open={!online || undefined}>
    <summary>Offline drafts · {drafts.length}{!online && ' · Connection offline'}</summary>
    <p>Keep fictional intake drafts in this browser tab. Reload a draft and review it before submitting when the connection returns.</p>
    <button type="button" disabled={drafts.length >= 10} onClick={() => store(
      [{ id: crypto.randomUUID(), at: new Date().toISOString(), ...getDraft() }, ...drafts],
      'Draft saved in this tab.'
    )}>Save current form locally</button>
    {drafts.length >= 10 && <small>Remove a draft to save another.</small>}
    {status && <p role="status">{status}</p>}
    {drafts.length > 0 && <ul>{drafts.map(item => <li key={item.id}>
      <strong>{item.capability}</strong> · {new Date(item.at).toLocaleString()}
      <button type="button" onClick={() => { restore(item);setStatus('Draft loaded into the case form.'); }}>Load into case form</button>
      <button type="button" onClick={() => store(drafts.filter(entry => entry.id !== item.id), 'Draft removed.')}>Remove</button>
    </li>)}</ul>}
  </details>;
}
