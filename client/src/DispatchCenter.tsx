import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Api } from './Accounts';

type Incident = { _id:string; zone:string; category:string; status:string; createdAt:string; caseId?:string };
type FleetUnit = { _id:string; zone:string; type:string; active:boolean; caseId?:string; coordinates:[number,number] };
type Candidate = { id:string; type:string; equipment:string[]; distanceKm:number; etaMinutes:number };
const zones=['central','north','east','south','west'];
const categories=['general','cardiac','trauma'];
const resources=['icu_bed','general_bed','oxygen_unit','ventilator','specialist_slot','blood_unit'];

function ErrorMessage({error}:{error:unknown}) {
  return error ? <p className="error" role="alert">{error instanceof Error?error.message:'Request failed.'}</p> : null;
}

function FleetMap({fleet}:{fleet:FleetUnit[]}) {
  const node=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!node.current || !fleet.length)return;
    const map=L.map(node.current,{crs:L.CRS.Simple,attributionControl:false,scrollWheelZoom:false,minZoom:-3,maxZoom:4});
    const points=fleet.map(unit=>[unit.coordinates[1]*1000,unit.coordinates[0]*1000] as [number,number]);
    map.fitBounds(L.latLngBounds(points).pad(0.26),{animate:false,maxZoom:2});
    fleet.forEach((unit,index)=>{
      const tooltip=document.createElement('span');
      tooltip.textContent=unit._id+' · '+unit.zone+' · '+(unit.caseId?'Assigned':'Available');
      L.circleMarker(points[index],{color:unit.caseId?'#ad5426':'#138477',fillOpacity:0.9,radius:6}).bindTooltip(tooltip).addTo(map);
    });
    return ()=>{map.remove();};
  },[fleet]);
  return <div ref={node} className="fleet-map" aria-label="Interactive map of fictional ambulance locations" />;
}

export function CitizenSos({api,account}:{api:Api;account:string}){
  const [zone,setZone]=useState('central');
  const [category,setCategory]=useState('general');
  const [consent,setConsent]=useState(false);
  const [error,setError]=useState<unknown>(null);
  const [busy,setBusy]=useState(false);
  const [sent,setSent]=useState(false);
  const attempt=useRef<{key:string;id:string}|null>(null);
  const list=useQuery({queryKey:['incidents',account],queryFn:()=>api<Incident[]>('/incidents'),refetchInterval:4000});
  return <section className="panel">
    <h2>Simulated emergency request</h2>
    <p>For real emergencies in India, <a href="tel:112">call 112</a>. <Link to="/assistance">Emergency assistance information</Link>.</p>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(busy||!consent)return;
      setBusy(true);setError(null);setSent(false);
      const key=zone+' '+category;
      if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
      try{await api('/incidents','POST',{zone,category,consent,id:attempt.current.id});attempt.current=null;setSent(true);await list.refetch();}
      catch(failure){setError(failure);}finally{setBusy(false);}
    }}>
      <div className="columns">
        <label>Fictional pickup zone<select value={zone} onChange={event=>setZone(event.target.value)}>{zones.map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Fictional scenario<select value={category} onChange={event=>setCategory(event.target.value)}>{categories.map(item=><option key={item}>{item}</option>)}</select></label>
      </div>
      <label className="check-row"><input type="checkbox" checked={consent} onChange={event=>setConsent(event.target.checked)}/> Share this fictional zone with the LifeRoute demo dispatcher</label>
      <button disabled={!consent||busy}>Send simulated SOS</button>
    </form>
    {sent&&<p role="status">Simulation request received.</p>}
    <ErrorMessage error={error||list.error}/>
    <h3>My requests</h3>
    {list.data?.length===0&&<p>No requests yet.</p>}
    <ul>{list.data?.map(item=><li key={item._id}>{item.zone} · {item.category} · {item.status.replaceAll('_',' ').toLowerCase()}</li>)}</ul>
  </section>;
}

function Assign({api,incident,onAssigned}:{api:Api;incident:Incident;onAssigned:()=>void}){
  const [capability,setCapability]=useState(incident.category);
  const [severity,setSeverity]=useState('medium');
  const [requirements,setRequirements]=useState<Record<string,number>>({});
  const [candidates,setCandidates]=useState<Candidate[]|null>(null);
  const [error,setError]=useState<unknown>(null);
  const [busy,setBusy]=useState(false);
  const [reviewed,setReviewed]=useState(false);

  async function run(action:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setError(null);
    try{await action();}catch(failure){setError(failure);}finally{setBusy(false);}
  }

  return <article className="offer">
    <h3>{incident.zone} sector · {incident.category} scenario</h3>
    <p>Simulation request · {new Date(incident.createdAt).toLocaleString()}</p>
    <details><summary>Review intake and allocate ambulance</summary>
      <div className="columns">
        <label>Reviewed facility category<select value={capability} onChange={event=>{setCapability(event.target.value);setReviewed(false);}}>{categories.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Staff-entered priority<select value={severity} onChange={event=>{setSeverity(event.target.value);setReviewed(false);}}>{['low','medium','high'].map(value=><option key={value}>{value}</option>)}</select></label>
        {resources.map(resource=><label key={resource}>{resource.replaceAll('_',' ')}<input type="number" min="0" max="20" value={requirements[resource]??0} onChange={event=>{setRequirements({...requirements,[resource]:Number(event.target.value)});setCandidates(null);setReviewed(false);}}/></label>)}
      </div>
      <label className="check-row"><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)}/> Confirm these fictional requirements were reviewed</label>
      <button disabled={!reviewed||busy} onClick={()=>run(async()=>setCandidates(await api<Candidate[]>('/incidents/'+incident._id+'/recommend','POST',{requirements})))}>Rank available ambulances</button>
      {candidates?.length===0&&<p>No available ambulance meets the equipment requirements.</p>}
      <ul>{candidates?.slice(0,5).map(unit=><li key={unit.id}>{unit.id} · {unit.type} · {unit.distanceKm} km · {unit.etaMinutes} min simulated pickup <button disabled={busy||!reviewed} onClick={()=>run(async()=>{
        await api('/incidents/'+incident._id+'/assign','POST',{vehicleId:unit.id,capability,severity,requirements});
        onAssigned();
      })}>Assign {unit.id}</button></li>)}</ul>
      <ErrorMessage error={error}/>
    </details>
  </article>;
}

export function DispatchCenter({api,account,role,onAssigned}:{api:Api;account:string;role:string;onAssigned:()=>void}){
  const query=useQueryClient();
  const fleet=useQuery({queryKey:['fleet',account],queryFn:()=>api<FleetUnit[]>('/fleet'),refetchInterval:5000});
  const incoming=useQuery({queryKey:['incidents',account],queryFn:()=>api<Incident[]>('/incidents'),enabled:role!=='paramedic',refetchInterval:4000});
  return <>
    <section className="panel">
      <h2>Fictional ambulance fleet</h2>
      <p>{fleet.data?.filter(unit=>unit.active&&!unit.caseId).length??'—'} available · {fleet.data?.length??'—'} visible vehicles</p>
      <ErrorMessage error={fleet.error}/>
      {fleet.data&&fleet.data.length>0&&<><FleetMap fleet={fleet.data}/><ul>{fleet.data.map(unit=><li key={unit._id}>{unit._id} · {unit.zone} · {unit.caseId?'Assigned':unit.active?'Available':'Inactive'}</li>)}</ul></>}
    </section>
    {role!=='paramedic'&&<section className="panel"><h2>Citizen SOS queue</h2>
      <ErrorMessage error={incoming.error}/>
      {incoming.data?.length===0&&<p>No simulation requests have arrived.</p>}
      {incoming.data?.map(item=>role==='dispatcher'&&!item.caseId
        ? <Assign api={api} key={item._id} incident={item} onAssigned={()=>{query.invalidateQueries({queryKey:['incidents',account]});query.invalidateQueries({queryKey:['fleet',account]});onAssigned();}}/>
        : <p key={item._id}>{item.zone} · {item.category} · {item.status.replaceAll('_',' ')}</p>)}
    </section>}
  </>;
}
