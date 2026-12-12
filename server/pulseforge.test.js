import test from 'node:test';
import assert from 'node:assert/strict';
import { newAppointment, sosAudience, sosProjection } from './pulseforge.js';
import { caseScope, tripScope } from './roles.js';
import { rank } from './engine.js';

test('SOS outreach targets account-backed, opted-in donors of the requested group', () => {
  const base = { group:'O+', zone:'north', optedIn:true, available:true };
  const donors = [
    { ...base, _id:'one', owner:'donor01' },
    { ...base, _id:'two', owner:'donor02', optedIn:false },
    { ...base, _id:'three', owner:'donor03', group:'A+' },
    { ...base, _id:'fixture' },
  ];
  assert.deepEqual(sosAudience(donors, 'O+', 'north'), ['donor01']);
});

test('donors see only their own appointments and no account identities appear in projections', () => {
  const item={_id:'case', owner:'dispatcher', alerted:['a','b'], appointments:[newAppointment('a','Morning'),newAppointment('b','Evening')]};
  const projected=sosProjection(item,'donor','b');
  assert.equal(projected.appointments.length,1);
  assert.equal(projected.appointments[0].window,'Evening');
  assert.equal('owner' in projected,false);
  assert.equal('donor' in projected.appointments[0],false);
  assert.deepEqual(caseScope({role:'family',_id:'family01'}),{family:'family01'});
});

test('matching excludes specialist shortages and expired holds', () => {
  const now=Date.now();
  const hospital={_id:'hospital', name:'Hospital', capabilities:['general'], updatedAt:now, active:true, eta:1, readiness:100, available:{specialist_slot:0}};
  const item={capability:'general',requirements:{specialist_slot:1},offers:[{hospital:'hospital',status:'HOLD_EXPIRED'}]};
  const [result]=rank([hospital],item,now);
  assert.equal(result.eligible,false);
  assert.ok(result.reasons.includes('Insufficient specialist_slot'));
  assert.ok(result.reasons.includes('Previous offer unsuccessful'));
});

test('new portal roles cannot access operational trip telemetry', () => {
  for (const role of ['bank','donor','family','patient']) assert.equal(tripScope({role}),null);
  assert.deepEqual(tripScope({role:'doctor',hospital:'citycare'}),{destination:'citycare'});
});
