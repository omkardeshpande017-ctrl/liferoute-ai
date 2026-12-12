import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

export function useRealtime(token) {
  const [connection, setConnection] = useState(null);
  useEffect(() => {
    if (!token) return;
    const socket = io({ auth: { token }, autoConnect: false });
    setConnection(socket);
    socket.connect();
    return () => {
      socket.disconnect();
      setConnection(null);
    };
  }, [token]);
  return connection;
}

function mergeNotices(previous, incoming) {
  const merged = new Map(previous.map(notice => [notice._id, notice]));
  for (const notice of incoming) {
    merged.set(notice._id, { ...notice, read: notice.read || Boolean(merged.get(notice._id)?.read) });
  }
  return [...merged.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 50);
}

export function NotificationCenter({ socket, api }) {
  const [notices, setNotices] = useState([]);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!socket) return;
    let active = true;
    async function load() {
      try {
        const rows = await api('/notices');
        if (active) setNotices(previous => mergeNotices(previous, rows));
      } catch (failure) {
        if (active) setError(failure.message);
      }
    }
    const connect = () => { setOnline(true); load(); };
    const disconnect = () => setOnline(false);
    const receive = notice => setNotices(previous => mergeNotices(previous, [notice]));
    socket.on('connect', connect);
    socket.on('disconnect', disconnect);
    socket.on('connect_error', disconnect);
    socket.on('notice:new', receive);
    if (socket.connected) connect();
    else load();
    return () => {
      active = false;
      socket.off('connect', connect);
      socket.off('disconnect', disconnect);
      socket.off('connect_error', disconnect);
      socket.off('notice:new', receive);
    };
  }, [socket]);

  async function acknowledge(notice) {
    try {
      await api('/notices/' + notice._id + '/read', 'PATCH');
      setNotices(previous => mergeNotices(previous, [{ ...notice, read: true }]));
    } catch (failure) { setError(failure.message); }
  }

  async function sendTest() {
    setError('');
    setBusy(true);
    try { await api('/notices/demo', 'POST'); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <details className="notification-center">
    <summary>Notifications · {notices.filter(notice => !notice.read).length} unread</summary>
    <section aria-label="Notifications">
      <div className="notification-toolbar"><span>{online ? 'Live connected' : 'Live connection unavailable'}</span><button disabled={!online || busy} onClick={sendTest}>Send me a test alert</button></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!notices.length && <p>No notifications yet.</p>}
      <ul>{notices.map(notice => <li key={notice._id}>
        <div><strong>{notice.title}</strong><small>{new Date(notice.createdAt).toLocaleTimeString()}{notice.entity !== 'demo' && ' · ' + notice.entity.slice(0, 8)}</small></div>
        {notice.read ? <small>Read</small> : <button onClick={() => acknowledge(notice)}>Mark read</button>}
      </li>)}</ul>
    </section>
  </details>;
}

export function LiveGps({ socket, caseId = 'demo' }) {
  const [watching, setWatching] = useState(false);
  const [frame, setFrame] = useState(null);
  const [state, setState] = useState('Ready');
  const active = useRef(false);

  useEffect(() => {
    if (!socket) return;
    function connected() {
      if (active.current) {
        setState('Connecting to simulation');
        socket.emit('gps:watch', caseId);
      }
    }
    function disconnected() {
      if (active.current) setState('Signal lost · reconnecting');
    }
    function receive(update) {
      if (update.id !== caseId || !active.current) return;
      setFrame(update);
      setState(update.progress === 100 ? 'Arrived in simulation' : 'Receiving simulated GPS');
      if (update.progress === 100) { active.current = false; setWatching(false); }
    }
    function unavailable(id) {
      if (id !== caseId || !active.current) return;
      setState('No authorized trip signal is available');
      active.current = false;
      setWatching(false);
    }
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('gps:frame', receive);
    socket.on('gps:unavailable', unavailable);
    return () => {
      if (active.current && socket.connected) socket.emit('gps:watch', null);
      active.current = false;
      socket.off('connect', connected);
      socket.off('disconnect', disconnected);
      socket.off('gps:frame', receive);
      socket.off('gps:unavailable', unavailable);
    };
  }, [socket, caseId]);

  function toggle() {
    if (!socket) return;
    const next = !watching;
    active.current = next;
    setWatching(next);
    if (next) setFrame(null);
    setState(next ? (socket.connected ? 'Waiting for first position' : 'Waiting for connection') : 'Tracking paused');
    if (socket.connected) socket.emit('gps:watch', next ? caseId : null);
  }

  return <section className="panel live-gps">
    <h2>{caseId === 'demo' ? 'Live GPS sandbox' : 'Live ambulance position'}</h2>
    <p>Server-streamed positions on a fictional map.</p>
    <button disabled={!socket} onClick={toggle}>{watching ? 'Stop tracking' : 'Start simulated tracking'}</button>
    <p role="status">{state}</p>
    {frame && <>
      <svg className="map" viewBox="0 0 100 100" role="img" aria-label="Simulated ambulance route and current position">
        <path d="M0 30H100 M0 70H100 M30 0V100 M70 0V100" stroke="#d0e2e5" strokeWidth="4" />
        <polyline points={frame.points.map(point => point.join(',')).join(' ')} fill="none" stroke="#08766e" strokeWidth="2" strokeDasharray="3 2" />
        <circle cx={frame.x} cy={frame.y} r="4" fill="#10253a" stroke="white" />
      </svg>
      <p>Progress {frame.progress}% · ETA {frame.eta} simulated min · Signal {new Date(frame.timestamp).toLocaleTimeString()}</p>
    </>}
  </section>;
}
