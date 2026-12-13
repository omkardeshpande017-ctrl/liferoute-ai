import { Server } from 'socket.io';

export const donorZones = {
  north: [24, 16],
  central: [54, 48],
  south: [48, 76],
  east: [78, 51],
};

export function matchDonors(profiles, group, bank) {
  const origin = donorZones[bank];
  if (!Object.hasOwn(donorZones, bank)) return [];
  return profiles.filter(profile => profile.optedIn && profile.available && profile.group === group && Object.hasOwn(donorZones, profile.zone)).map(profile => {
    const point = donorZones[profile.zone];
    return { id: profile._id, zone: profile.zone, distance: Math.round(Math.hypot(point[0] - origin[0], point[1] - origin[1])) / 4 };
  }).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id)).slice(0, 10);
}

export function audienceFor(user) {
  return ['user:' + user._id, 'role:' + user.role, ...(['hospital','doctor'].includes(user.role) ? ['hospital:' + user.hospital] : [])];
}

export function vehicleFrame(trip, now) {
  const points = [[10, 85], [30, 70], [70, 30], trip.destination];
  const legs = points.slice(1).map((point, index) => Math.hypot(point[0] - points[index][0], point[1] - points[index][1]));
  const progress = Math.max(0, Math.min(1, (now - trip.departure) / trip.duration));
  let remaining = progress * legs.reduce((sum, length) => sum + length, 0);
  let index = 0;
  while (index < legs.length - 1 && remaining > legs[index]) {
    remaining -= legs[index];
    index++;
  }
  const ratio = legs[index] === 0 ? 0 : remaining / legs[index];
  const point = points[index].map((value, axis) => value + ratio * (points[index + 1][axis] - value));
  return { id: trip.id, points, x: point[0], y: point[1], progress: Math.floor(progress * 100), eta: Math.ceil(trip.eta * (1 - progress)), timestamp: now };
}

export function attachRealtime(server, { authenticate, loadTrip }) {
  const io = new Server(server, { maxHttpBufferSize: 4096, serveClient: false });
  io.use(async (socket, next) => {
    try {
      socket.data.identity = await authenticate(socket.handshake.auth.token,socket.handshake.headers);
      if (!socket.data.identity) return next(new Error('Unauthorized'));
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', socket => {
    const { user, expiresAt, sessionId } = socket.data.identity;
    socket.join(audienceFor(user));
    if(sessionId)socket.join('session:'+sessionId);
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    let selected = null;
    let busy = false;
    let nextSubscriptionAt = 0;
    let demoStart = 0;

    socket.on('gps:watch', id => {
      if (id === null) { selected = null; return; }
      if (typeof id !== 'string' || id.length > 64 || Date.now() < nextSubscriptionAt) return;
      nextSubscriptionAt = Date.now() + 300;
      selected = id;
      if (id === 'demo') demoStart = Date.now();
    });

    const timer = setInterval(async () => {
      if (!selected || busy) return;
      busy = true;
      const id = selected;
      try {
        const trip = id === 'demo'
          ? { id, departure: demoStart, duration: 24000, destination: [85, 62], eta: 12 }
          : await loadTrip(user, id);
        if (selected !== id || !socket.connected) return;
        if (!trip) {
          selected = null;
          socket.emit('gps:unavailable', id);
          return;
        }
        const frame = vehicleFrame(trip, Date.now());
        socket.emit('gps:frame', frame);
        if (frame.progress === 100) selected = null;
      } catch {
        if (selected === id) socket.emit('gps:unavailable', id);
      } finally {
        busy = false;
      }
    }, 1000);

    socket.on('disconnect', () => { clearInterval(timer); clearTimeout(expiry); });
  });

  return io;
}
