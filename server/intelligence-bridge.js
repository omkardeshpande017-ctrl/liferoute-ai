import { capabilities, matchPolicy, rank, types, unsuccessful } from './engine.js';

const languageRules = [
  ['cardiac', /\b(?:cardiac|cardiology|chest pain|chest pressure|heart)\b/i],
  ['stroke', /\b(?:stroke|facial droop|slurred speech)\b/i],
  ['road_accident', /\b(?:road accident|vehicle crash|collision|motorcycle)\b/i],
  ['trauma', /\b(?:trauma|blunt injury|fall injury)\b/i],
  ['respiratory', /\b(?:breathing difficulty|respiratory|shortness of breath)\b/i],
  ['burn', /\b(?:burn|burns|scald)\b/i],
  ['pediatric', /\b(?:child|pediatric|paediatric)\b/i],
  ['obstetric', /\b(?:pregnancy|obstetric|maternity|labou?r)\b/i],
  ['general', /\b(?:general medical|general medicine)\b/i],
];

export async function callIntelligence(path, { url=process.env.ML_SERVICE_URL, token=process.env.ML_SERVICE_TOKEN, fetcher=fetch, body, timeout=3500 } = {}) {
  if(!url || !token) return null;
  try {
    const endpoint = new URL(path,url);
    if(endpoint.protocol!=='https:' && !['127.0.0.1','localhost'].includes(endpoint.hostname))return null;
    const response = await fetcher(endpoint,{
      method:body?'POST':'GET',redirect:'error',
      headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(timeout),
    });
    return response.ok ? await response.json() : null;
  }catch{return null;}
}

export function classifyFallback(text) {
  const matches = languageRules.flatMap(([category, rule]) => {
    const match = text.match(rule);
    return match ? [{category,term:match[0]}] : [];
  });
  const category = matches.length === 1 ? matches[0].category : null;
  return { source:'Local keyword fallback', category, confidence:null, terms:matches.map(item=>item.term), capabilityTags:category?[category]:[] };
}

export async function classifyIntake(text, options) {
  const result = await callIntelligence('/v1/intake',{...options,body:{text}});
  if(result && (result.category===null || capabilities.includes(result.category))
    && (result.confidence===null || Number.isFinite(result.confidence) && result.confidence>=0 && result.confidence<=1)
    && Array.isArray(result.terms) && result.terms.length<=6 && result.terms.every(term=>typeof term==='string')){
    return {source:'FastAPI · TF-IDF and Logistic Regression',category:result.category,confidence:result.confidence,terms:result.terms,capabilityTags:result.category?[result.category]:[]};
  }
  return classifyFallback(text);
}

export async function recommendHospitals(hospitals, item, options) {
  const now = Date.now();
  const policy = matchPolicy();
  const local = rank(hospitals,item,now,policy);
  const result = await callIntelligence('/v1/rank',{...options,body:{
    hospitals:hospitals.map(hospital=>({
      id:hospital._id,active:hospital.active===true&&hospital.edStatus!=='unavailable',eta:Number.isFinite(hospital.eta)?hospital.eta:null,
      readiness:Number.isFinite(hospital.readiness)?hospital.readiness:null,
      updatedAt:hospital.updatedAt!=null&&Number.isFinite(new Date(hospital.updatedAt).getTime())?new Date(hospital.updatedAt).getTime():null,
      capabilities:hospital.capabilities??[],
      available:Object.fromEntries(Object.entries(hospital.available??{}).filter(([key,value])=>types.includes(key)&&Number.isInteger(value))),
    })),
    capability:item.capability,requirements:Object.fromEntries(types.map(key=>[key,item.requirements?.[key]??0])),
    excluded:(item.offers??[]).filter(offer=>unsuccessful.has(offer.status)).map(offer=>offer.hospital),
    now,freshnessMs:policy.freshnessMs,weights:policy.weights,
  }});
  const localRows = new Map(local.map(row=>[row.hospital,row]));
  const remote = result?.rows;
  const verified = Array.isArray(remote) && remote.length===local.length && new Set(remote.map(row=>row.id)).size===local.length &&
    remote.every(row=>{
      const authoritative = localRows.get(row.id);
      return authoritative && row.eligible===authoritative.eligible && (!row.eligible ||
        (Number.isFinite(row.score) && Math.abs(row.score-authoritative.score)<1e-7 && Object.keys(policy.weights).every(key=>Number.isFinite(row.factors?.[key]) && Math.abs(row.factors[key]-authoritative.factors[key])<1e-7)));
    });
  const rows = verified ? remote.map(row=>({...localRows.get(row.id),engine:'FastAPI weighted ranking'}))
    : local.map(row=>({...row,engine:'Local deterministic ranking'}));
  return [...rows.filter(row=>row.eligible).slice(0,3),...rows.filter(row=>!row.eligible)];
}
