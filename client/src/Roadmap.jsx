import { categories } from './Coordination.jsx';
import React, { useEffect, useRef, useState } from 'react';

const resources = { icu_bed: 'ICU beds', general_bed: 'General beds', oxygen_unit: 'Oxygen units', ventilator: 'Ventilators', blood_unit: 'Blood units' };
const groups = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

export function Intake({ api, apply, applyCategory, saveDescription }) {
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('en-IN');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const speech = useRef(null);
  useEffect(() => () => speech.current?.abort(), []);
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  function startVoice() {
    if (!SpeechRecognition || speech.current) return;
    setError('');
    const recognition = new SpeechRecognition();
    speech.current = recognition;
    recognition.lang = language;
    recognition.onresult = event => {
      setText(event.results[0][0].transcript.slice(0, 500));
      setResult(null);
    };
    recognition.onerror = () => setError('Speech recognition failed. Type the report to continue.');
    recognition.onend = () => { speech.current = null; setBusy(false); };
    try {
      recognition.start();
      setBusy(true);
    } catch {
      speech.current = null;
      setError('Voice input is unavailable. Type the report to continue.');
    }
  }

  return <details className="panel intake-panel">
    <summary>Draft from text or voice</summary>
    <p>Enter a fictional report in English, Hindi, or Marathi. Confirm all requirements in the case form.</p>
    <label>Voice language<select value={language} onChange={event => setLanguage(event.target.value)}>
      <option value="en-IN">English</option><option value="hi-IN">Hindi</option><option value="mr-IN">Marathi</option>
    </select></label>
    <button type="button" disabled={!SpeechRecognition || busy} onClick={startVoice}>{busy ? 'Listening…' : 'Start microphone'}</button>
    <p><small>Voice recognition depends on the browser and may send audio to its speech provider. Use fictional information only.</small></p>
    <label>Report<textarea rows="3" maxLength={500} value={text} onChange={event => { setText(event.target.value); setResult(null); }} /></label>
    <button type="button" disabled={!text.trim() || busy} onClick={async () => {
      setError(''); setBusy(true);
      try { setResult(await api('/intake/preview', 'POST', { text })); }
      catch (failure) { setError(failure.message); }
      finally { setBusy(false); }
    }}>Review description</button>
    {error && <p className="error" role="alert">{error}</p>}
    {result && <div>
      {result.suggestion && <section className="intake-suggestion">
        <h3>{result.suggestion.category ? 'Suggested category · '+categories[result.suggestion.category] : 'Choose a category manually'}</h3>
        <p>{result.suggestion.source}{result.suggestion.confidence!=null&&' · '+Math.round(result.suggestion.confidence*100)+'% text classification score'}</p>
        {result.suggestion.terms.length>0&&<p>Recognized terms · {result.suggestion.terms.join(', ')}</p>}
        {result.suggestion.category&&applyCategory&&<button type="button" onClick={()=>applyCategory(result.suggestion.category)}>Use suggested category</button>}
        {saveDescription&&<button type="button" onClick={()=>saveDescription(text)}>Copy description to case</button>}
      </section>}
      <ul>{Object.entries(result.requirements).map(([key, count]) => <li key={key}>{resources[key]} · {count}</li>)}</ul>
      {result.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
      {Object.keys(result.requirements).length ? <button type="button" onClick={() => apply(result.requirements)}>Copy quantities to case form</button> : <p>No unambiguous quantities found.</p>}
    </div>}
  </details>;
}

function loadOnMount(api, endpoint, setData, setError) {
  let active = true;
  api(endpoint).then(data => { if (active) setData(data); }, error => { if (active) setError(error.message); });
  return () => { active = false; };
}

export function BloodConnect({ api, role }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [bank, setBank] = useState('north');
  const [group, setGroup] = useState('O+');
  const [units, setUnits] = useState(1);
  const [busy, setBusy] = useState(false);
  const pending = useRef(null);
  useEffect(() => loadOnMount(api, '/bloodconnect', setData, setError), []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const payload = { bank, group, units };
    const key = JSON.stringify(payload);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    try {
      await api('/bloodconnect', 'POST', { ...payload, id: pending.current.id });
      setData(await api('/bloodconnect'));
      pending.current = null;
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <p>Fictional bank inventory and exact-group requests. Use only for simulation.</p>
    {data && <>
      <div className="columns">{data.banks.map(item => <section className="panel" key={item.id}>
        <h2>{item.name}</h2><p>{item.distance} km simulated distance</p>
        <div className="bank-stock">{groups.map(type => <div key={type}><b>{type}</b><span>{item.inventory[type] ?? '—'} units</span>{item.inventory[type] <= 2 && <small>Low</small>}</div>)}</div>
      </section>)}</div>
      {<form className="panel" onSubmit={submit}>
        <h2>{role === 'admin' ? 'Choose a bank and group' : 'Reserve simulated units'}</h2>
        <div className="columns">
          <label>Bank<select value={bank} onChange={event => setBank(event.target.value)}>{data.banks.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          <label>Requested group<select value={group} onChange={event => setGroup(event.target.value)}>{groups.map(type => <option key={type}>{type}</option>)}</select></label>
          {role !== 'admin' && <label>Units<input required type="number" min="1" max="10" value={units} onChange={event => setUnits(Number(event.target.value))}/></label>}
        </div>
        {role !== 'admin' && <button disabled={busy}>Reserve units</button>}
      </form>}
      <DonorMatching api={api} role={role} group={group} bank={bank}/>
      <section className="panel"><h2>Request history</h2>
        {data.requests.length ? <ul>{data.requests.map(request => <li key={request._id}>{request.group} · {request.units} units · {data.banks.find(item => item.id === request.bank)?.name} · {request.status}</li>)}</ul> : <p>No requests recorded.</p>}
      </section>
    </>}
  </>;
}

export function Command({ api, cases, hospitals, role, onBatch }) {
  const [outlook, setOutlook] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const batch = useRef(null);
  useEffect(() => loadOnMount(api, '/demand-outlook', setOutlook, setError), []);
  useEffect(() => loadOnMount(api, '/simulation/compare', setComparison, setError), []);
  const offers = cases.flatMap(item => item.offers);
  const answered = offers.filter(offer => ['ACCEPTED', 'REJECTED'].includes(offer.status));
  const accepted = answered.filter(offer => offer.status === 'ACCEPTED').length;
  const confirmationTimes = cases.flatMap(item => {
    const confirmed = item.timeline?.find(entry => entry.status === 'CONFIRMED');
    const elapsed = confirmed ? (Date.parse(confirmed.at) - Date.parse(item.createdAt)) / 1000 : NaN;
    return Number.isFinite(elapsed) && elapsed >= 0 ? [elapsed] : [];
  });
  const destinations = cases.filter(item => item.destination).map(item => hospitals.find(hospital => hospital._id === item.destination)?.eta).filter(Number.isFinite);

  async function generate() {
    if (busy) return;
    setError('');
    setBusy(true);
    batch.current ??= crypto.randomUUID();
    try {
      const created = await api('/simulation/disaster', 'POST', { batchId: batch.current });
      await onBatch(created[0]._id);
      batch.current = null;
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="stats">{[
      ['Visible cases', cases.length],
      ['Mean time to confirmation', confirmationTimes.length ? Math.round(confirmationTimes.reduce((sum, seconds) => sum + seconds, 0) / confirmationTimes.length) + ' s' : '—'],
      ['Offer acceptance', answered.length ? Math.round(100 * accepted / answered.length) + '%' : '—'],
      ['Mean simulated destination ETA', destinations.length ? (destinations.reduce((sum, eta) => sum + eta, 0) / destinations.length).toFixed(1) + ' min' : '—'],
    ].map(([label, value]) => <div className="panel" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
    {role === 'dispatcher' && <section className="panel"><h2>Disaster exercise</h2><p>Create three concurrent synthetic cases with specified requirements. Dispatchers still approve each hospital offer.</p><button onClick={generate} disabled={busy}>{busy ? 'Creating cases…' : 'Start disaster exercise'}</button></section>}
    {comparison && <section className="panel"><h2>Digital twin · routing comparison</h2>
      <p>Replay the same three fictional cases against two independent stock ledgers. Both strategies enforce mandatory requirements and consume stock on assignment.</p>
      <div className="columns">{[['nearest','Nearest first'],['weighted','Eligibility and weighted ranking']].map(([key,label]) => <article className="forecast-card" key={key}>
        <h3>{label}</h3><strong>{comparison[key].filter(item => item.destination).length} / {comparison[key].length} assigned</strong>
        <ul>{comparison[key].map(item => <li key={item.pickup}>{item.pickup.split(' · ')[1]} · {item.destination ? item.destination + ' · ' + item.eta + ' min' : (item.rejected ? item.rejected + ' excluded' : 'Unassigned')}</li>)}</ul>
      </article>)}</div>
    </section>}
    <section className="panel"><h2>Resource demand outlook</h2><p>Backtested regression on synthetic history. Bounds use the largest observed backtest error. Forecasts stay separate from hospital inventory.</p>
      {outlook && <div className="columns">{outlook.map(row => <article className="forecast-card" key={row.resource}><h3>{resources[row.resource]}</h3>
        <strong>{row.next} units</strong><p>Observed error range · {row.range.join('–')} units</p><small>Backtest mean absolute error · {row.meanAbsoluteError.toFixed(1)} units</small>
        <div className="mini-chart" aria-label={row.history.join(', ')} role="img">{row.history.map((value, index) => <span key={index} style={{ height: (100 * value / Math.max(...row.history)) + '%' }} />)}</div>
      </article>)}</div>}
    </section>
  </>;
}

export function Journey({ route }) {
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setPosition(value => Math.min(100, value + 4)), 250);
    return () => clearInterval(timer);
  }, [playing]);
  useEffect(() => { if (position === 100) setPlaying(false); }, [position]);
  const x = 10 + (route.x - 10) * position / 100;
  const y = 85 + (route.y - 85) * position / 100;
  return <section className="journey">
    <h3>Confirmed destination · {route.name}</h3>
    <svg viewBox="0 0 100 100" className="map" role="img" aria-label="Schematic ambulance journey">
      <path d="M0 30H100 M0 70H100 M30 0V100 M70 0V100" stroke="#d0e2e5" strokeWidth="5"/>
      <path d={`M10 85 L${route.x} ${route.y}`} stroke="#008d91" strokeWidth="2" strokeDasharray="3 2"/>
      <circle cx={route.x} cy={route.y} r="4" fill="#008d91"/>
      <circle cx={x} cy={y} r="4" fill="#142e42" stroke="white"/>
    </svg>
    <label>Playback progress · {position}%<input type="range" min="0" max="100" value={position} onChange={event => setPosition(Number(event.target.value))} /></label>
    <button onClick={() => { if (position === 100) setPosition(0); setPlaying(!playing); }}>{playing ? 'Pause playback' : 'Play simulated journey'}</button>
    <p>{Math.ceil(route.eta * (100 - position) / 100)} min remaining in simulation · {route.source}</p>
  </section>;
}

export function DonorMatching({ api, role, group, bank }) {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState({ group: 'O+', zone: 'north', optedIn: false, available: false });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  useEffect(() => {
    generation.current++;
    setMatches(null);
  }, [group, bank]);

  useEffect(() => {
    if (role === 'admin') return;
    let active = true;
    api('/donors/profile').then(result => {
      if (active && result) setProfile(result);
    }, failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [role]);

  async function find() {
    const version = ++generation.current;
    setError('');
    try {
      const results = await api('/donors/matches?' + new URLSearchParams({ bank, group }));
      if (version === generation.current) setMatches(results);
    } catch (failure) { if (version === generation.current) setError(failure.message); }
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      setProfile(await api('/donors/profile', 'PUT', profile));
      generation.current++;
      setMatches(null);
      setSaved(true);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function field(key, value) {
    setSaved(false);
    setProfile(previous => ({ ...previous, [key]: value }));
  }

  return <section className="panel donor-matching">
    <h2>Simulated donor matching</h2>
    <p>Search for opted-in, available fictional profiles of an exact requested blood group. Results are ordered by schematic distance to the selected bank.</p>
    <button onClick={find}>Find {group} donors near {bank} bank</button>
    {matches && (matches.length ? <ol>{matches.map(match => <li key={match.id}>{match.id} · {match.zone} zone · {match.distance} simulated km</li>)}</ol> : <p>No available, opted-in profiles match.</p>)}
    {role !== 'admin' && <details>
      <summary>Manage my fictional donor profile</summary>
      <form onSubmit={save}>
        <div className="columns">
          <label>Profile group<select value={profile.group} onChange={event => field('group', event.target.value)}>{groups.map(type => <option key={type}>{type}</option>)}</select></label>
          <label>Simulated zone<select value={profile.zone} onChange={event => field('zone', event.target.value)}>{['north', 'central', 'south', 'east'].map(zone => <option key={zone}>{zone}</option>)}</select></label>
        </div>
        <label className="check-row"><input type="checkbox" checked={profile.optedIn} onChange={event => field('optedIn', event.target.checked)} /> Opt into the simulation roster</label>
        <label className="check-row"><input type="checkbox" disabled={!profile.optedIn} checked={profile.optedIn && profile.available} onChange={event => field('available', event.target.checked)} /> Available in the simulation</label>
        <button disabled={busy}>Save fictional profile</button>
        {saved && <p role="status">Profile saved.</p>}
      </form>
    </details>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
