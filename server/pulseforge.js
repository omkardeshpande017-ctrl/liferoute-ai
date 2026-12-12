import { randomUUID } from 'node:crypto';
import { matchDonors } from './realtime.js';

export const HOLD_MS = 5 * 60 * 1000;

export function sosAudience(profiles, group, bank) {
  const eligible = profiles.filter(profile => profile.owner);
  const owners = new Map(eligible.map(profile => [profile._id, profile.owner]));
  return [...new Set(matchDonors(eligible, group, bank).map(match => owners.get(match.id)))];
}

export function sosProjection(item, role, account) {
  const { _id, bank, group, units, status, createdAt, appointments } = item;
  return { _id, bank, group, units, status, createdAt, appointments: (appointments ?? [])
    .filter(entry => role !== 'donor' || entry.donor === account)
    .map(({ _id: id, window, status }) => ({ id, window, status })) };
}

export function newAppointment(account, window) {
  return { _id: randomUUID(), donor: account, window, status: 'REQUESTED' };
}
