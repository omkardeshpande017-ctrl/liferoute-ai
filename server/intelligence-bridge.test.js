import test from 'node:test';
import assert from 'node:assert/strict';
import { callIntelligence, classifyIntake, recommendHospitals } from './intelligence-bridge.js';
import { matchPolicy, rank } from './engine.js';

test('configured weights and freshness have bounded defaults', () => {
  assert.deepEqual(matchPolicy({CAPACITY_FRESHNESS_MINUTES:'2',OFFER_TIMEOUT_SECONDS:'60',RANKING_WEIGHTS:'25,25,25,25'}),{
    freshnessMs:120000,timeoutMs:60000,weights:{C:.25,R:.25,T:.25,H:.25},
  });
  assert.deepEqual(matchPolicy({CAPACITY_FRESHNESS_MINUTES:'0',RANKING_WEIGHTS:'-1,21,40,40'}).weights,{C:.4,R:.3,T:.2,H:.1});
});

test('offline classifier labels clear wording and abstains on conflicts', async () => {
  const fetcher = async()=>{ throw Error('offline'); };
  const settings = {url:'http://127.0.0.1',token:'synthetic-test',fetcher};
  assert.equal((await classifyIntake('stroke team requested',settings)).category,'stroke');
  assert.equal((await classifyIntake('cardiac and stroke referral',settings)).category,null);
  assert.equal((await classifyIntake('unrecognized message',settings)).confidence,null);
});

test('rank hides unknown and stale capacity and caps eligible results at three', async () => {
  const base={active:true,eta:12,updatedAt:new Date(),readiness:100,capabilities:['cardiac'],available:{icu_bed:2}};
  const hospitals=['a','b','c','d'].map(_id=>({_id,name:_id,...base}));
  hospitals.push({_id:'stale',name:'stale',...base,updatedAt:new Date(0)},{_id:'unknown',name:'unknown',...base,eta:null});
  const item={capability:'cardiac',requirements:{icu_bed:1}};
  const rows=await recommendHospitals(hospitals,item,{url:'http://127.0.0.1',token:'synthetic-test',fetcher:async()=>({ok:true,json:async()=>({rows:[{id:'stale',eligible:true,score:100}]})})});
  assert.deepEqual(rows.filter(row=>row.eligible).map(row=>row.hospital),['a','b','c']);
  assert.ok(rows.every(row=>row.engine==='Local deterministic ranking'));
  assert.equal(rank(hospitals,item).find(row=>row.hospital==='unknown').eligible,false);
});

test('authentication is never forwarded to arbitrary insecure hosts', async () => {
  const fetcher = async()=>{ throw Error('must not contact server'); };
  assert.equal(await callIntelligence('/v1/intake',{url:'http://example.test',token:'synthetic-test',fetcher}),null);
});
