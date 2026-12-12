import { forecast, rank, types } from './engine.js';

const quantities = new Map([
  ['one', 1], ['a', 1], ['an', 1], ['two', 2], ['three', 3],
  ['एक', 1], ['दो', 2], ['दोन', 2], ['तीन', 3], ['चार', 4], ['पांच', 5], ['पाच', 5],
]);
const aliases = {
  icu_bed: 'icu beds?|आईसीयू (?:बेड|बिस्तर|खाटा?)|आयसीयू (?:बेड|खाटा?)',
  general_bed: 'general beds?|जनरल (?:बेड|बिस्तर)|सामान्य (?:बेड|खाटा?)',
  oxygen_unit: 'oxygen units?|oxygen cylinders?|ऑक्सीजन (?:यूनिट|सिलेंडर)|ऑक्सिजन (?:युनिट|सिलिंडर)',
  ventilator: 'ventilators?|वेंटिलेटर|व्हेंटिलेटर',
  blood_unit: 'blood units?|यूनिट (?:खून|रक्त)|युनिट रक्त',
};

export function intake(text) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 2406));
  const clauses = normalized.split(/[.;!?।]/u);
  const requirements = {};
  const warnings = [];
  for (const key of Object.keys(aliases)) {
    const found = [];
    for (const clause of clauses) {
      if (!new RegExp(aliases[key], 'u').test(clause)) continue;
      if (/(?:\b(?:no|not|without)\b|नहीं|नको|नाही|बिना|शिवाय)/u.test(clause)) {
        warnings.push(key + ' needs review because the clause could be negated.');
        continue;
      }
      const expression = new RegExp('(?:^|[\\s,])(' + [...quantities.keys(), '\\d+'].join('|') + ')\\s+(?:' + aliases[key] + ')(?=$|[\\s,])', 'gu');
      for (const match of clause.matchAll(expression)) found.push(quantities.get(match[1]) ?? Number(match[1]));
    }
    if (found.length === 1 && found[0] <= 20 && !warnings.some(warning => warning.startsWith(key))) requirements[key] = found[0];
    else if (found.length) warnings.push(key + ' needs manual quantity verification.');
  }
  return { requirements, warnings };
}

export function demandOutlook() {
  const baseline = {
    icu_bed: [8, 11, 9, 13, 12, 15, 14, 16, 15, 18],
    ventilator: [3, 5, 4, 7, 6, 6, 9, 8, 10, 9],
    blood_unit: [10, 13, 11, 16, 14, 19, 17, 21, 18, 24],
  };
  return Object.entries(baseline).map(([resource, history]) => {
    const model = forecast(history);
    const errors = history.slice(4).map((actual, index) => Math.abs(forecast(history.slice(0, index + 4)).next - actual));
    const meanAbsoluteError = errors.reduce((sum, value) => sum + value, 0) / errors.length;
    const maxError = Math.max(...errors);
    return { resource, ...model, meanAbsoluteError, range: [Math.max(0, model.next - maxError), model.next + maxError] };
  });
}

export const disasterCases = [
  { capability: 'trauma', severity: 'high', pickup: 'Simulated incident · North sector', requirements: { icu_bed: 1, ventilator: 1, blood_unit: 1 } },
  { capability: 'cardiac', severity: 'high', pickup: 'Simulated incident · East sector', requirements: { icu_bed: 1, ventilator: 1, blood_unit: 0 } },
  { capability: 'general', severity: 'medium', pickup: 'Simulated incident · South sector', requirements: { icu_bed: 1, ventilator: 0, blood_unit: 0 } },
];


export function compareRouting() {
  const now = Date.now();
  const hospitals = [
    {_id:'general', name:'General Hospital', active:true, capabilities:['general'], eta:9, readiness:95, available:{icu_bed:2,ventilator:0,blood_unit:1}, updatedAt:now},
    {_id:'citycare', name:'CityCare', active:true, capabilities:['cardiac','general'], eta:12, readiness:100, available:{icu_bed:2,ventilator:1,blood_unit:3}, updatedAt:now},
    {_id:'lifeline', name:'Lifeline', active:true, capabilities:['trauma','cardiac','general'], eta:17, readiness:100, available:{icu_bed:1,ventilator:1,blood_unit:2}, updatedAt:now},
  ];

  function replay(strategy) {
    const ledger = structuredClone(hospitals);
    return disasterCases.map(item => {
      const ranked = rank(ledger,item,now);
      const choice = strategy === 'nearest'
        ? ranked.reduce((closest, row) => row.eta < closest.eta ? row : closest)
        : ranked.find(row => row.eligible);
      if (!choice?.eligible) return { pickup:item.pickup, destination:null, rejected:choice?.name, reasons:choice?.reasons ?? ['No eligible destination'] };
      const hospital = ledger.find(row => row._id === choice.hospital);
      for (const key of types) hospital.available[key] = (hospital.available[key] ?? 0) - (item.requirements[key] ?? 0);
      return { pickup:item.pickup, destination:hospital.name, eta:hospital.eta };
    });
  }

  return { nearest:replay('nearest'), weighted:replay('weighted') };
}
