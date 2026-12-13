export const types = ['icu_bed','general_bed','oxygen_unit','specialist_slot','ventilator','blood_unit'];
export const capabilities = ['cardiac','stroke','trauma','road_accident','respiratory','burn','pediatric','obstetric','general','other'];
export const unsuccessful = new Set(['REJECTED','EXPIRED','HOLD_EXPIRED']);
const defaultWeights = Object.freeze({ C:.4, R:.3, T:.2, H:.1 });

export function matchPolicy(env = process.env) {
  const minutes = Number(env.CAPACITY_FRESHNESS_MINUTES ?? 5);
  const seconds = Number(env.OFFER_TIMEOUT_SECONDS ?? 90);
  const supplied = (env.RANKING_WEIGHTS ?? '').split(',').map(Number);
  const weights = supplied.length === 4 && supplied.every(value => Number.isFinite(value) && value >= 0) && Math.abs(supplied.reduce((sum,value)=>sum+value,0) - 100) < 1e-8
    ? Object.fromEntries(Object.keys(defaultWeights).map((key,index)=>[key,supplied[index]/100]))
    : defaultWeights;
  return {
    freshnessMs: Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes * 60000 : 300000,
    timeoutMs: Number.isInteger(seconds) && seconds >= 20 && seconds <= 600 ? seconds * 1000 : 90000,
    weights,
  };
}

export function fresh(hospital, now = Date.now(), freshnessMs = matchPolicy().freshnessMs) {
  if (hospital.updatedAt == null) return false;
  const age = now - new Date(hospital.updatedAt).getTime();
  return Number.isFinite(age) && age >= 0 && age <= freshnessMs;
}

const validEta = eta => Number.isFinite(eta) && eta >= 0 && eta <= 360;

export function rank(hospitals, item, now = Date.now(), policy = matchPolicy()) {
  const required = types.filter(key => item.requirements?.[key] > 0);
  const declined = new Set((item.offers ?? []).filter(offer => unsuccessful.has(offer.status)).map(offer => offer.hospital));
  const entries = hospitals.map(hospital => {
    const reasons = [];
    if (!hospital.active || hospital.edStatus === 'unavailable') reasons.push('Emergency department inactive');
    if (!fresh(hospital, now, policy.freshnessMs)) reasons.push('Stale or unknown capacity');
    if (!hospital.capabilities?.includes(item.capability)) reasons.push('Missing mandatory capability');
    if (!validEta(hospital.eta)) reasons.push('Unknown estimated travel time');
    for (const key of required) {
      if (!Number.isInteger(hospital.available?.[key]) || hospital.available[key] < item.requirements[key]) reasons.push('Insufficient ' + key);
    }
    if (declined.has(hospital._id)) reasons.push('Previous offer unsuccessful');
    return { hospital, row: {
      hospital:hospital._id, name:hospital.name, eta:validEta(hospital.eta)?hospital.eta:null,
      reasons, eligible:reasons.length===0, updatedAt:hospital.updatedAt, available:hospital.available,
      source:hospital.source, capabilities:hospital.capabilities??[], score:null, active:hospital.active===true,
    } };
  });
  const eligible = entries.filter(({row})=>row.eligible);
  const estimates = eligible.map(({row})=>row.eta);
  const min = Math.min(...estimates), max = Math.max(...estimates);
  for (const {hospital,row} of eligible) {
    const resource = required.length ? required.reduce((sum,key)=>sum+Math.min(100,50*row.available[key]/item.requirements[key]),0)/required.length : 100;
    const readiness = Number.isFinite(hospital.readiness) ? Math.max(0,Math.min(100,hospital.readiness)) : 0;
    row.factors = { C:100, R:resource, T:max===min?100:100*(max-row.eta)/(max-min), H:readiness };
    row.weights = policy.weights;
    row.score = Object.keys(policy.weights).reduce((sum,key)=>sum+policy.weights[key]*row.factors[key],0);
  }
  return entries.map(({row})=>row).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||(b.score??0)-(a.score??0)||(a.eta??Infinity)-(b.eta??Infinity)||a.hospital.localeCompare(b.hospital));
}
// Multinomial naive Bayes trained on synthetic administrative messages, not symptoms.
export const training={capacity:['update available beds','capacity inventory count','ventilator stock update','resource availability changed','blood inventory count'],offer:['accept incoming request','reject hospital offer','receiving confirmation','respond to case offer','pending request response'],handover:['arrival handover complete','close case transport','ambulance arrived destination','handover completed','journey status arrival']};
const tokenize=s=>s.toLowerCase().match(/[a-z]+/g)||[];
export function classify(s){const words=tokenize(s),vocab=new Set(Object.values(training).flatMap(a=>a.flatMap(tokenize)));const known=words.filter(w=>vocab.has(w));if(!known.length)return {label:'unknown',confidence:0};const scores=Object.entries(training).map(([label,docs])=>{const tokens=docs.flatMap(tokenize);return [label,known.reduce((p,w)=>p+Math.log((1+tokens.filter(t=>t===w).length)/(tokens.length+vocab.size)),0)];}).sort((a,b)=>b[1]-a[1]);return {label:scores[0][0],confidence:1/scores.reduce((s,x)=>s+Math.exp(x[1]-scores[0][1]),0)};}
export function extract(s){const result={};for(const [key,re] of Object.entries({icu_bed:/\b(\d+)\s+icu beds?\b/gi,ventilator:/\b(\d+)\s+ventilators?\b/gi,blood_unit:/\b(\d+)\s+blood units?\b/gi})){const matches=[...s.matchAll(re)];if(matches.length===1)result[key]=Number(matches[0][1]);}return result;}
// Ordinary least squares on synthetic daily administrative demand, never used in matching.
export function forecast(y){if(!Array.isArray(y)||y.length<2||!y.every(v=>Number.isFinite(v)&&v>=0))throw new TypeError("Expected at least two nonnegative finite observations");const n=y.length,m=(n-1)/2,avg=y.reduce((a,b)=>a+b,0)/n;const slope=y.reduce((s,v,i)=>s+(i-m)*(v-avg),0)/y.reduce((s,v,i)=>s+(i-m)**2,0);return {slope,next:Math.max(0,Math.round(avg+slope*(n-m))),history:y};}
