import React, { useState } from 'react';
import { Activity, Building2, CheckCircle2, CircleAlert } from 'lucide-react';

export { capabilities as categories } from './admin-catalog.js';

const reasons = ['Capacity unavailable','Capability unavailable','Receiving team unavailable','Resource verification required','Other operational reason'];

const observations = [
  ['age','Age',0,125,1], ['heartRate','Heart rate (bpm)',0,350,1], ['systolic','Systolic BP (mmHg)',0,300,1],
  ['diastolic','Diastolic BP (mmHg)',0,250,1], ['oxygenSaturation','Oxygen saturation (%)',0,100,1],
  ['respiratoryRate','Respiratory rate (per minute)',0,120,1], ['temperature','Temperature (°C)',15,60,.1],
];

export function IntakeDetails({ values, setValues }) {
  function field(name, value) {
    setValues(current => {
      const updated={...current};
      if(value==='')delete updated[name];
      else updated[name]=value;
      return updated;
    });
  }
  function coordinate(name, value) {
    setValues(current=>{
      const updated={...current.location};
      if(value==='')delete updated[name];
      else updated[name]=Number(value);
      return {...current, location:Object.keys(updated).length?updated:undefined};
    });
  }

  return <details className="coordination-details">
    <summary><Activity size={16} aria-hidden="true"/> Optional fictional patient details</summary>
    <p>Use synthetic information. Leave unknown observations empty.</p>
    <label>Fictional patient reference<input maxLength={32} pattern="[A-Za-z0-9_-]+" value={values.reference??''} onChange={event=>field('reference',event.target.value)}/></label>
    <div className="coordination-fields">
      {observations.map(([key,label,min,max,step])=><label key={key}>{label}<input type="number" min={min} max={max} step={step} value={values[key]??''} onChange={event=>field(key,event.target.value===''?'':Number(event.target.value))}/></label>)}
      {['latitude','longitude'].map((key,index)=><label key={key}>Simulated {key}<input type="number" min={index?-180:-90} max={index?180:90} step="any" value={values.location?.[key]??''} onChange={event=>coordinate(key,event.target.value)}/></label>)}
    </div>
    <label>Emergency description<textarea rows={2} maxLength={500} value={values.description??''} onChange={event=>field('description',event.target.value)}/></label>
    <label>Additional notes<textarea rows={2} maxLength={350} value={values.notes??''} onChange={event=>field('notes',event.target.value)}/></label>
  </details>;
}

export function ClinicalSnapshot({ details }) {
  if(!details || !Object.keys(details).length)return null;
  return <details className="coordination-details">
    <summary><Activity size={16} aria-hidden="true"/> Fictional intake details</summary>
    {details.reference && <p>Reference · {details.reference}</p>}
    {details.description && <p>{details.description}</p>}
    <dl className="coordination-fields">{observations.filter(([key])=>details[key]!==undefined).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{details[key]}</dd></div>)}</dl>
    {details.notes && <p>{details.notes}</p>}
  </details>;
}

export function CapacityComparison({ rows, item }) {
  const eligible=rows.filter(row=>row.eligible);
  if(!rows.length)return null;
  if(!eligible.length)return <p className="error" role="status"><CircleAlert size={16} aria-hidden="true"/> No eligible hospital. Verify requirements or escalate the case.</p>;
  return <details className="coordination-details">
    <summary><Building2 size={16} aria-hidden="true"/> Compare eligible hospitals</summary>
    <div className="readiness-table"><table>
      <thead><tr><th>Hospital</th>{eligible.map(row=><th key={row.hospital}>{row.name}</th>)}</tr></thead>
      <tbody>
        <tr><th>Prototype score</th>{eligible.map(row=><td key={row.hospital}>{row.score.toFixed(1)} / 100</td>)}</tr>
        <tr><th>Simulated ETA</th>{eligible.map(row=><td key={row.hospital}>{row.eta} min</td>)}</tr>
        <tr><th>ICU beds available</th>{eligible.map(row=><td key={row.hospital}>{row.available?.icu_bed ?? 'Unknown'}</td>)}</tr>
        <tr><th>Ventilators available</th>{eligible.map(row=><td key={row.hospital}>{row.available?.ventilator ?? 'Unknown'}</td>)}</tr>
        <tr><th>Specialist slots available</th>{eligible.map(row=><td key={row.hospital}>{row.available?.specialist_slot ?? 'Unknown'}</td>)}</tr>
        <tr><th>Offer</th>{eligible.map(row=><td key={row.hospital}>{item.offers.findLast(offer=>offer.hospital===row.hospital)?.status??'Not sent'}</td>)}</tr>
      </tbody>
    </table></div>
    <p>{eligible[0].engine} · Verified capacity at the time of ranking</p>
  </details>;
}

export function OfferResponse({ offerId, respond }) {
  const [reason,setReason]=useState('');
  return <div className="offer-response">
    <button onClick={()=>respond(offerId,'accept')}><CheckCircle2 size={15} aria-hidden="true"/> Confirm readiness and accept</button>
    <label>Rejection reason<select value={reason} onChange={event=>setReason(event.target.value)}>
      <option value="">Choose a reason</option>{reasons.map(value=><option key={value}>{value}</option>)}
    </select></label>
    <button disabled={!reason} onClick={()=>respond(offerId,'reject',reason)}>Reject offer</button>
  </div>;
}
