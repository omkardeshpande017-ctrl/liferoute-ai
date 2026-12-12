import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityIntelligence, trainCapacityModel } from './capacity-ml.js';
import { intake } from './roadmap.js';

test('capacity model compares rolling holdout forecasts to a weekly baseline', () => {
  const history = Array.from({ length: 35 }, (_, index) => index % 7 < 5 ? 2 : 6);
  const model = trainCapacityModel(history);
  assert.equal(model.estimate, 2);
  assert.equal(model.meanAbsoluteError, 0);
  assert.equal(model.validationDays, 14);
  assert.deepEqual(model.range, [2, 2]);
});

test('ML exposes a separate advisory and never treats stale stock as verified', () => {
  const now = 900000;
  const hospital = { _id: 'citycare', name: 'CityCare', active: true, updatedAt: now, available: { icu_bed: 0 } };
  const [current, stale] = capacityIntelligence([hospital, { ...hospital, updatedAt: now - 360000 }], now);
  assert.equal(current.items[0].available, 0);
  assert.equal(current.items[0].signal, 'No free units');
  assert.equal(stale.items[0].available, null);
  assert.equal(stale.items[0].signal, 'Verify counts');
});

test('intake supports general beds and oxygen without inferring a diagnosis', () => {
  assert.deepEqual(intake('2 general beds and one oxygen cylinder.').requirements, { general_bed: 2, oxygen_unit: 1 });
  assert.deepEqual(intake('छातीत दुखत आहे.').requirements, {});
});
