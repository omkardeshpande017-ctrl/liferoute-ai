import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { attachRealtime, matchDonors, vehicleFrame } from './realtime.js';

test('matches only opted-in and available exact-group profiles by distance', () => {
  const profile = { group: 'O+', optedIn: true, available: true };
  const profiles = [
    { ...profile, _id: 'remote', zone: 'east' },
    { ...profile, _id: 'nearest', zone: 'north' },
    { ...profile, _id: 'unavailable', zone: 'north', available: false },
    { ...profile, _id: 'private', zone: 'north', optedIn: false },
    { ...profile, _id: 'different', zone: 'north', group: 'O-' },
  ];
  assert.deepEqual(matchDonors(profiles, 'O+', 'north').map(donor => donor.id), ['nearest', 'remote']);
  assert.deepEqual(matchDonors(profiles, 'O+', '__proto__'), []);
});

test('GPS frames clamp at both ends and reduce ETA as the ambulance moves', () => {
  const trip = { id: 'case', departure: 2000, duration: 12000, destination: [85, 62], eta: 10 };
  const before = vehicleFrame(trip, 0);
  const middle = vehicleFrame(trip, 8000);
  const end = vehicleFrame(trip, 30000);
  assert.deepEqual([before.x, before.y, before.progress], [10, 85, 0]);
  assert.equal(middle.progress, 50);
  assert.equal(middle.eta, 5);
  assert.deepEqual([end.x, end.y, end.eta], [85, 62, 0]);
});

test('Socket.IO rejects unauthenticated clients, scopes notices, and streams simulated GPS', { timeout: 9000 }, async () => {
  const server = createServer();
  const identities = {
    citycare: { _id: 'citycare', role: 'hospital', hospital: 'citycare' },
    lifeline: { _id: 'lifeline', role: 'hospital', hospital: 'lifeline' },
  };
  const io = attachRealtime(server, {
    authenticate: async token => Object.hasOwn(identities, token)
      ? { user: identities[token], expiresAt: Date.now() + 60000 }
      : null,
    loadTrip: async () => null,
  });
  const clients = [];
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const open = token => {
      const client = connect(url, { auth: { token }, reconnection: false, transports: ['websocket'], forceNew: true });
      clients.push(client);
      return client;
    };
    const anonymous = open('wrong');
    const [error] = await once(anonymous, 'connect_error');
    assert.equal(error.message, 'Unauthorized');

    const primary = open('citycare');
    const secondary = open('lifeline');
    await Promise.all([once(primary, 'connect'), once(secondary, 'connect')]);
    let leaked = false;
    secondary.on('notice:new', () => { leaked = true; });
    const received = once(primary, 'notice:new');
    io.to('hospital:citycare').emit('notice:new', { title: 'New offer' });
    assert.equal((await received)[0].title, 'New offer');

    const unavailable = once(secondary, 'gps:unavailable');
    secondary.emit('gps:watch', 'restricted-case');
    const receivedFrame = once(primary, 'gps:frame');
    primary.emit('gps:watch', 'demo');
    const [first] = await receivedFrame;
    const [second] = await once(primary, 'gps:frame');
    assert.equal((await unavailable)[0], 'restricted-case');
    assert.equal(first.id, 'demo');
    assert.ok(second.timestamp > first.timestamp && second.progress > first.progress);
    assert.equal(leaked, false);
  } finally {
    for (const client of clients) client.disconnect();
    await io.close();
  }
});
