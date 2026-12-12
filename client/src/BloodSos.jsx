import React, { useEffect, useRef, useState } from 'react';

const groups = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
const windows = ['Morning', 'Afternoon', 'Evening'];

export default function BloodSos({ api, role, socket }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [bank, setBank] = useState('north');
  const [group, setGroup] = useState('O+');
  const [units, setUnits] = useState(1);
  const [window, setWindow] = useState(windows[0]);
  const [profile, setProfile] = useState({ group: 'O+', zone: 'north', optedIn: false, available: false });
  const [saved, setSaved] = useState(false);
  const request = useRef(null);

  useEffect(() => {
    let active = true;
    function refresh() {
      api('/blood-sos').then(result => { if (active) setData(result); }, failure => { if (active) setError(failure.message); });
    }
    refresh();
    if (role === 'donor') api('/donors/profile').then(result => { if (active && result) setProfile(result); }, failure => { if (active) setError(failure.message); });
    socket?.on('notice:new', refresh);
    socket?.on('connect', refresh);
    return () => { active = false; socket?.off('notice:new', refresh); socket?.off('connect', refresh); };
  }, [role, socket]);

  async function run(action) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); setData(await api('/blood-sos')); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function create(event) {
    event.preventDefault();
    const key = JSON.stringify({ bank, group, units });
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    run(async () => {
      await api('/blood-sos', 'POST', { bank, group, units, id: request.current.id });
      request.current = null;
    });
  }

  const mayRequest = ['dispatcher','doctor','hospital'].includes(role);
  return <section className="blood-sos">
    <p>Coordinate fictional blood-bank requests, opt-in donor alerts, and screening appointments. A scheduled screening does not confirm compatibility, donor eligibility, or blood availability.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {role === 'donor' && <form className="panel" onSubmit={event => {
      event.preventDefault();setSaved(false);
      run(async () => { setProfile(await api('/donors/profile','PUT',profile));setSaved(true); });
    }}>
      <h2>Fictional donor profile</h2>
      <div className="columns">
        <label>Group<select value={profile.group} onChange={event => setProfile({ ...profile, group:event.target.value })}>{groups.map(type => <option key={type}>{type}</option>)}</select></label>
        <label>Fictional zone<select value={profile.zone} onChange={event => setProfile({ ...profile, zone:event.target.value })}>{['north','central','south','east'].map(zone => <option key={zone}>{zone}</option>)}</select></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={profile.optedIn} onChange={event => setProfile({ ...profile, optedIn:event.target.checked })}/> Receive fictional SOS alerts</label>
      <label className="check-row"><input type="checkbox" disabled={!profile.optedIn} checked={profile.optedIn && profile.available} onChange={event => setProfile({ ...profile, available:event.target.checked })}/> Available for simulated screening</label>
      <button disabled={busy}>Save consent and availability</button>
      {saved && <p role="status">Profile saved.</p>}
    </form>}
    {role === 'bank' && data?.inventory && <section className="panel"><h2>Recorded fictional stock</h2><div className="bank-stock">{groups.map(type => <div key={type}><b>{type}</b><span>{data.inventory[type] ?? '—'} units</span></div>)}</div></section>}
    {mayRequest && data && <form className="panel" onSubmit={create}>
      <h2>Request a blood-bank response</h2>
      <div className="columns">
        <label>Fictional bank<select value={bank} onChange={event => setBank(event.target.value)}>{data.banks.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label>Requested group<select value={group} onChange={event => setGroup(event.target.value)}>{groups.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Units<input type="number" required min="1" max="10" value={units} onChange={event => setUnits(Number(event.target.value))}/></label>
      </div>
      <button disabled={busy}>Send fictional SOS</button>
    </form>}
    <section className="panel">
      <h2>{role === 'donor' ? 'My invitations' : 'Blood SOS queue'}</h2>
      {data?.items.length === 0 && <p>No visible requests yet.</p>}
      {data?.items.map(item => <article key={item._id} className="offer">
        <h3>{item.group} · {item.units} units · {data.banks.find(entry => entry.id===item.bank)?.name}</h3>
        <p>{item.status.replaceAll('_', ' ').toLowerCase()} · {new Date(item.createdAt).toLocaleString()}</p>
        {role === 'bank' && item.status === 'AWAITING_BANK' && <>
          <button disabled={busy} onClick={() => run(() => api('/blood-sos/'+item._id+'/bank','PATCH',{ decision:'confirm-stock' }))}>Confirm and reserve recorded stock</button>
          <button disabled={busy} onClick={() => run(() => api('/blood-sos/'+item._id+'/bank','PATCH',{ decision:'alert-donors' }))}>Alert opted-in donors</button>
        </>}
        {role === 'donor' && item.status === 'DONORS_ALERTED' && !item.appointments.length && <>
          <label>Preferred screening window<select value={window} onChange={event => setWindow(event.target.value)}>{windows.map(time => <option key={time}>{time}</option>)}</select></label>
          <button disabled={busy} onClick={() => run(() => api('/blood-sos/'+item._id+'/appointments','POST',{ window }))}>Request screening appointment</button>
        </>}
        {item.appointments.map(appointment => <div key={appointment.id}>
          <span>{appointment.window} · {appointment.status.replaceAll('_',' ').toLowerCase()}</span>
          {role === 'bank' && appointment.status === 'REQUESTED' && <button disabled={busy} onClick={() => run(() => api('/blood-sos/'+item._id+'/appointments/'+appointment.id,'PATCH'))}>Schedule fictional screening</button>}
        </div>)}
      </article>)}
    </section>
  </section>;
}
