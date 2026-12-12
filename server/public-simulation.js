import { rank } from './engine.js';

const sites = [
  { _id: 'general', name: 'General Hospital', zone: 'Central', eta: 9, x: 43, y: 31, capabilities: ['general'], available: { icu_bed: 5, general_bed: 8, oxygen_unit: 6, ventilator: 0, blood_unit: 4 } },
  { _id: 'citycare', name: 'CityCare', zone: 'North', eta: 12, x: 66, y: 19, capabilities: ['general', 'cardiac'], available: { icu_bed: 4, general_bed: 8, oxygen_unit: 6, ventilator: 3, blood_unit: 4 } },
  { _id: 'lifeline', name: 'Lifeline', zone: 'East', eta: 17, x: 80, y: 56, capabilities: ['general', 'cardiac', 'trauma'], available: { icu_bed: 2, general_bed: 8, oxygen_unit: 6, ventilator: 1, blood_unit: 4 } },
  { _id: 'riverside', name: 'Riverside Medical', zone: 'West', eta: 21, x: 24, y: 49, capabilities: ['general', 'trauma'], available: { icu_bed: 3, general_bed: 8, oxygen_unit: 6, ventilator: 2, blood_unit: 4 } },
  { _id: 'hillview', name: 'Hillview Hospital', zone: 'South', eta: 25, x: 59, y: 80, capabilities: ['general', 'cardiac'], available: { icu_bed: 2, general_bed: 8, oxygen_unit: 6, ventilator: 2, blood_unit: 4 } },
];

const scenarios = {
  cardiac: { icu_bed: 1, ventilator: 1 },
  trauma: { icu_bed: 1, blood_unit: 2 },
  general: { general_bed: 1, oxygen_unit: 1 },
};

const options = new Set(['normal', 'full', 'stale', 'all-full']);

export function runPublicSimulation(scenario, conditions) {
  if (!Object.hasOwn(scenarios, scenario) || !options.has(conditions)) return null;
  const now = Date.now();
  const baseline = sites.map(site => ({ ...site, active: true, readiness: 100, updatedAt: now, source: 'Public sandbox' }));
  const requirements = scenarios[scenario];
  if (conditions === 'full' || conditions === 'stale') {
    const first = rank(baseline, { capability: scenario, requirements }, now).find(row => row.eligible);
    const hospital = baseline.find(site => site._id === first.hospital);
    if (conditions === 'stale') hospital.updatedAt = now - 360000;
    else hospital.available = { ...hospital.available, [Object.keys(requirements)[0]]: 0 };
  }
  if (conditions === 'all-full') {
    for (const hospital of baseline) hospital.available = { ...hospital.available, [Object.keys(requirements)[0]]: 0 };
  }

  const ranked = rank(baseline, { capability: scenario, requirements }, now);
  return {
    scenario,
    requirements,
    hospitals: ranked.map(row => {
      const { x, y, zone } = baseline.find(site => site._id === row.hospital);
      return { id: row.hospital, name: row.name, zone, x, y, eta: row.eta, eligible: row.eligible, score: row.score, reasons: row.reasons, available: row.available };
    }),
  };
}
