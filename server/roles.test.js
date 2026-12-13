import test from 'node:test';
import assert from 'node:assert/strict';
import { rank } from './engine.js';
import { caseScope, nextEligibleHospital, patientView } from './roles.js';

test('patient, ambulance, and doctor case queries are scoped independently', () => {
  assert.deepEqual(caseScope({role:'patient',_id:'patient01'}),{patient:'patient01'});
  assert.deepEqual(caseScope({role:'paramedic',_id:'ambulance07'}),{$or:[{owner:'ambulance07'},{assignedDriver:'ambulance07'}]});
  assert.deepEqual(caseScope({role:'doctor',hospital:'citycare'}),{'offers.hospital':'citycare'});
});

test('patient timeline omits actors, offers, resource requirements, and pickup labels', () => {
  const item={_id:'case1',status:'CONFIRMED',createdAt:1,owner:'dispatcher',destination:'citycare',pickup:'Private',offers:[{}],requirements:{icu_bed:1},timeline:[{status:'CREATED',actor:'dispatcher',at:1}]};
  assert.deepEqual(patientView(item,{name:'CityCare'}),{_id:'case1',status:'CONFIRMED',createdAt:1,destination:{name:'CityCare'},timeline:[{status:'CREATED',at:1}]});
  assert.equal(patientView({...item,coordinationV2:true},{name:'CityCare'}).destination,undefined);
});

test('matching excludes a closer hospital without a requested general bed or oxygen', () => {
  const now=Date.now();
  const basic={name:'Hospital',active:true,capabilities:['general'],readiness:100,updatedAt:now};
  const rows=rank([
    {...basic,_id:'near',eta:6,available:{general_bed:0,oxygen_unit:0}},
    {...basic,_id:'ready',eta:14,available:{general_bed:1,oxygen_unit:1}},
  ],{capability:'general',requirements:{general_bed:1,oxygen_unit:1}},now);
  assert.equal(rows[0].hospital,'ready');
  assert.equal(rows[1].eligible,false);
  assert.equal(rows[1].reasons.length,2);
});

test('authorized fallback skips attempted and ineligible hospitals', () => {
  const rows=[{hospital:'rejected',eligible:true},{hospital:'stale',eligible:false},{hospital:'next',eligible:true}];
  assert.equal(nextEligibleHospital(rows,[{hospital:'rejected'}]).hospital,'next');
  assert.equal(nextEligibleHospital(rows,[{hospital:'rejected'},{hospital:'next'}]),undefined);
});
