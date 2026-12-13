import React, { useEffect, useState } from 'react';
import { capabilities as categoryNames } from './admin-catalog.js';

const blankHospital = {id:'',name:'',contact:'',active:true,eta:15,x:50,y:50,capabilities:['general']};

export default function AdminCenter({api, hospitals, refresh}){
  const [overview,setOverview]=useState(null);
  const [accounts,setAccounts]=useState([]);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const [issued,setIssued]=useState('');
  const [busy,setBusy]=useState(false);
  const [query,setQuery]=useState('');
  const [draft,setDraft]=useState(blankHospital);
  const [role,setRole]=useState('dispatcher');

  async function load(){
    const [stats,users]=await Promise.all([api('/admin/overview'),api('/admin/accounts')]);
    setOverview(stats);setAccounts(users);
  }
  useEffect(()=>{load().catch(failure=>setError(failure.message));},[]);
  async function run(operation){
    if(busy)return;
    setBusy(true);setError('');setStatus('');setIssued('');
    try{await operation();await Promise.all([load(),refresh()]);}
    catch(failure){setError(failure.message);}
    finally{setBusy(false);}
  }

  const addStock=key=>overview?.hospitals.reduce((sum,hospital)=>sum+(hospital.available?.[key]??0),0)??'—';
  const hospitalsShown=hospitals.filter(item=>(item.name+' '+item._id).toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    {error&&<p role="alert" className="error">{error}</p>}
    {status&&<p role="status">{status}</p>}
    {issued&&<div className="panel"><h2>One-time display</h2><p>Share privately with the intended demo operator.</p><code className="recovery-key">{issued}</code></div>}
    <div className="stats">{[
      ['Registered hospitals',overview?.hospitals.length],['Active hospitals',overview?.hospitals.filter(hospital=>hospital.active).length],
      ['Active dispatchers',overview?.dispatchers],['Pending confirmations',overview?.totals.PENDING_CONFIRMATION??0],
      ['Completed cases',overview?.totals.CLOSED??0],['Recorded free ICU beds',addStock('icu_bed')],
      ['Recorded free ventilators',addStock('ventilator')],
    ].map(([label,count])=><div key={label} className="panel"><small>{label}</small><strong>{count??'—'}</strong></div>)}</div>
    <section className="panel">
      <h2>Fictional hospital management</h2>
      <label>Search hospitals<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      {hospitalsShown.length === 0 && <p>No matching hospitals.</p>}
      <div className="coordination-fields">{hospitalsShown.map(item=><button key={item._id} onClick={()=>setDraft({
        id:item._id,name:item.name,contact:item.contact??'',active:!!item.active,eta:item.eta,x:item.x??50,y:item.y??50,capabilities:item.capabilities,
      })}>Edit {item.name}</button>)}</div>
      <form onSubmit={event=>{event.preventDefault();run(async()=>{const {id,...data}=draft;await api('/admin/hospitals/'+id,'PUT',data);setStatus('Fictional hospital saved.');});}}>
        <h3>Edit or add a hospital</h3><button type="button" onClick={()=>setDraft(blankHospital)}>Clear form for a new hospital</button>
        <div className="coordination-fields">{[['id','Hospital ID'],['name','Hospital name'],['contact','Fictional desk contact']].map(([key,label])=><label key={key}>{label}<input value={draft[key]} required={key!=='contact'} maxLength={100} onChange={event=>setDraft({...draft,[key]:event.target.value})}/></label>)}
          {[['eta','Simulated ETA'],['x','Schematic X'],['y','Schematic Y']].map(([key,label])=><label key={key}>{label}<input type="number" min={1} max={key==='eta'?120:99} value={draft[key]} onChange={event=>setDraft({...draft,[key]:Number(event.target.value)})}/></label>)}
        </div>
        <fieldset><legend>Supported capabilities</legend><div className="coordination-fields">{Object.entries(categoryNames).map(([key,label])=><label key={key} className="check-row"><input type="checkbox" checked={draft.capabilities.includes(key)} onChange={event=>setDraft({...draft,capabilities:event.target.checked?[...draft.capabilities,key]:draft.capabilities.filter(item=>item!==key)})}/>{label}</label>)}</div></fieldset>
        <label className="check-row"><input type="checkbox" checked={draft.active} onChange={event=>setDraft({...draft,active:event.target.checked})}/> Emergency department active</label>
        <button disabled={busy||!draft.capabilities.length}>Save hospital</button>
      </form>
    </section>
    <section className="panel">
      <h2>Demo accounts</h2>
      <form onSubmit={event=>{
        event.preventDefault();
        const values=new FormData(event.currentTarget);
        run(async()=>{
          const account=await api('/admin/accounts','POST',{username:values.get('username'),role,email:values.get('email')||undefined,hospital:values.get('hospital')||undefined});
          setStatus('Account provisioned. Activate it after assigning the intended operator.');
          setIssued(account.username+' · '+account.temporaryPassword);
        });
      }}>
        <div className="coordination-fields">
          <label>Username<input name="username" pattern="[a-z0-9_]{3,32}" required/></label>
          <label>Optional demo email<input type="email" name="email"/></label>
          <label>Role<select value={role} onChange={event=>setRole(event.target.value)}>{['dispatcher','paramedic','hospital','doctor'].map(item=><option key={item}>{item}</option>)}</select></label>
          {['hospital','doctor'].includes(role)&&<label>Assigned hospital<select name="hospital" required><option value="">Choose hospital</option>{hospitals.map(item=><option key={item._id} value={item._id}>{item.name}</option>)}</select></label>}
        </div><button disabled={busy}>Provision disabled demo account</button>
      </form>
      <div className="readiness-table"><table><thead><tr><th>Account</th><th>Role</th><th>Assigned hospital</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{accounts.map(account=><tr key={account._id}><th>{account._id}</th><td>{account.role}</td><td>{account.hospital??'—'}</td><td>{account.disabled?'Disabled':'Active'}</td>
          <td>{account.role!=='admin'&&<><button disabled={busy} onClick={()=>run(async()=>{await api('/admin/accounts/'+account._id+'/activation','PATCH',{active:!!account.disabled});setStatus('Account status saved.');})}>{account.disabled?'Activate':'Deactivate'}</button>
            <button disabled={busy} onClick={()=>run(async()=>{const value=await api('/admin/accounts/'+account._id+'/recovery','POST');setIssued(value.recoveryKey);setStatus('Recovery key expires in 30 minutes.');})}>Issue recovery key</button></>}</td></tr>)}</tbody>
      </table></div>
    </section>
  </>;
}
