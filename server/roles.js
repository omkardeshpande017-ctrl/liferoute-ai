export const isHospitalStaff = user => ['hospital', 'doctor'].includes(user.role);

export function caseScope(user) {
  if (isHospitalStaff(user)) return { 'offers.hospital': user.hospital };
  if (user.role === 'paramedic') return { $or: [{ owner: user._id }, { assignedDriver: user._id }] };
  if (user.role === 'family') return { family: user._id };
  if (user.role === 'patient') return { patient: user._id };
  return {};
}

export const destinationReady = item => Boolean(item.destination && (!item.coordinationV2 || item.destinationConfirmedAt));

export function patientView(item, hospital) {
  return {
    _id: item._id,
    status: item.status,
    createdAt: item.createdAt,
    destination: hospital && destinationReady(item) ? { name: hospital.name } : undefined,
    timeline: (item.timeline || []).map(({ status, at }) => ({ status, at })),
  };
}

export function nextEligibleHospital(rows, offers) {
  const contacted = new Set(offers.map(offer => offer.hospital));
  return rows.find(row => row.eligible && !contacted.has(row.hospital));
}

export function tripScope(user) {
  if (isHospitalStaff(user)) return { destination: user.hospital };
  if (['paramedic', 'dispatcher', 'admin'].includes(user.role)) return caseScope(user);
  return null;
}
