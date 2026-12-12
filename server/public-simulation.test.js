import test from 'node:test';
import assert from 'node:assert/strict';
import { runPublicSimulation } from './public-simulation.js';

test('public sandbox adjusts ranking for full and outdated capacity independently', () => {
  const normal = runPublicSimulation('cardiac', 'normal');
  assert.equal(normal.hospitals.length, 5);
  assert.equal(normal.hospitals[0].id, 'citycare');
  assert.equal(normal.hospitals.find(hospital => hospital.id === 'general').eligible, false);
  for (const condition of ['full', 'stale']) {
    const modified = runPublicSimulation('cardiac', condition);
    assert.equal(modified.hospitals.find(hospital => hospital.id === 'citycare').eligible, false);
    assert.ok(modified.hospitals[0].eligible);
    assert.notEqual(modified.hospitals[0].id, 'citycare');
  }
  assert.deepEqual(runPublicSimulation('cardiac', 'normal').hospitals[0].available, normal.hospitals[0].available);
});

test('public sandbox handles no eligible hospitals and invalid options', () => {
  assert.ok(runPublicSimulation('general', 'all-full').hospitals.every(hospital => !hospital.eligible));
  assert.equal(runPublicSimulation('__proto__', 'normal'), null);
  assert.equal(runPublicSimulation('cardiac', 'other'), null);
});
