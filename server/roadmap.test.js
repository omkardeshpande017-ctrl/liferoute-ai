import test from 'node:test';
import assert from 'node:assert/strict';
import { intake, demandOutlook, compareRouting } from './roadmap.js';

test('extracts explicitly specified English, Hindi and Marathi quantities', () => {
  assert.deepEqual(intake('One ICU bed and two ventilators near Hinjawadi.').requirements, { icu_bed: 1, ventilator: 2 });
  assert.deepEqual(intake('२ आईसीयू बेड और एक वेंटिलेटर चाहिए।').requirements, { icu_bed: 2, ventilator: 1 });
  assert.deepEqual(intake('दोन आयसीयू खाटा आणि एक व्हेंटिलेटर आवश्यक आहे.').requirements, { icu_bed: 2, ventilator: 1 });
});

test('leaves negated, conflicting and oversized quantities for review', () => {
  assert.deepEqual(intake('No 1 ventilator. 2 ICU beds. 4 ICU beds. 99 blood units.').requirements, {});
});

test('publishes a backtested synthetic outlook with bounds', () => {
  for (const row of demandOutlook()) {
    assert.ok(row.range[0] <= row.next && row.next <= row.range[1]);
    assert.ok(Number.isFinite(row.meanAbsoluteError));
  }
});


test('compares routing on independent inventory and excludes unsafe nearest choices', () => {
  const {nearest,weighted}=compareRouting();
  assert.equal(nearest.filter(item=>item.destination).length,1);
  assert.deepEqual(weighted.map(item=>item.destination),['Lifeline','CityCare','General Hospital']);
});
