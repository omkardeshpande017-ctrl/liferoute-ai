import { fresh } from './engine.js';

const resources = {
  icu_bed: { base: 2, weekend: 1 },
  general_bed: { base: 6, weekend: 2 },
  oxygen_unit: { base: 3, weekend: 1 },
  ventilator: { base: 1, weekend: 1 },
  blood_unit: { base: 2, weekend: 1 },
};

function observations(hospitalId, profile) {
  const offset = [...hospitalId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  return Array.from({ length: 35 }, (_, index) => {
    const weekend = index % 7 >= 5;
    const drift = Math.floor(index / 14);
    const noise = ((index * 17 + offset * 13) % 5) - 2;
    return Math.max(0, profile.base + offset + drift + noise + (weekend ? profile.weekend : 0));
  });
}

function seasonalRegression(values, targetDay) {
  const byGroup = [[], []];
  for (let day = Math.max(0, values.length - 21); day < values.length; day++) {
    byGroup[Number(day % 7 >= 5)].push({ day, value: values[day] });
  }
  const groups = byGroup.map(samples => ({
    samples,
    dayMean: samples.reduce((sum, sample) => sum + sample.day, 0) / samples.length,
    valueMean: samples.reduce((sum, sample) => sum + sample.value, 0) / samples.length,
  }));
  let covariance = 0;
  let variance = 20;
  for (const { samples, dayMean, valueMean } of groups) {
    for (const { day, value } of samples) {
      covariance += (day - dayMean) * (value - valueMean);
      variance += (day - dayMean) ** 2;
    }
  }
  const group = groups[Number(targetDay % 7 >= 5)];
  return Math.max(0, Math.round(group.valueMean + covariance / variance * (targetDay - group.dayMean)));
}

export function trainCapacityModel(history) {
  const errors = [];
  const baselineErrors = [];
  for (let day = 14; day < history.length; day++) {
    const past = history.slice(0, day);
    errors.push(Math.abs(history[day] - seasonalRegression(past, day)));
    baselineErrors.push(Math.abs(history[day] - history[day - 7]));
  }
  const mean = numbers => numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
  const forecastError = mean(errors.slice(0, 7));
  const baselineCalibrationError = mean(baselineErrors.slice(0, 7));
  const useBaseline = baselineCalibrationError < forecastError;
  const selectedErrors = (useBaseline ? baselineErrors : errors).slice(7);
  const estimate = useBaseline ? history.at(-7) : seasonalRegression(history, history.length);
  const errorBound = Math.max(...selectedErrors);
  return {
    method: useBaseline ? 'Seven-day seasonal baseline' : 'Regularized seasonal regression',
    estimate,
    range: [Math.max(0, estimate - errorBound), estimate + errorBound],
    meanAbsoluteError: mean(selectedErrors),
    baselineError: mean(baselineErrors.slice(7)),
    validationDays: selectedErrors.length,
  };
}

export function capacityIntelligence(hospitals, now = Date.now()) {
  return hospitals.map(hospital => {
    const verified = hospital.active && fresh(hospital, now);
    const items = Object.entries(resources).map(([resource, profile]) => {
      const model = trainCapacityModel(observations(hospital._id, profile));
      const current = hospital.available?.[resource];
      const available = verified && Number.isInteger(current) && current >= 0 ? current : null;
      const signal = available === null ? 'Verify counts'
        : available === 0 ? 'No free units'
        : available < model.estimate ? 'Demand may exceed current stock'
        : available < model.range[1] ? 'Possible pressure'
        : 'Within observed range';
      return { resource, available, signal, ...model };
    });
    return { id: hospital._id, name: hospital.name, verified, items };
  });
}
