import React, { useEffect, useRef, useState } from 'react';

const labels = { icu_bed: 'ICU bed', general_bed: 'General bed', oxygen_unit: 'Oxygen unit', ventilator: 'Ventilator', blood_unit: 'Blood unit' };
const scenarios = [['cardiac','Cardiac'],['trauma','Trauma'],['general','General']];
const conditions = [['normal','Baseline capacity'],['full','Leading hospital is full'],['stale','Leading hospital data is stale'],['all-full','Required beds unavailable citywide']];

function CityMap({ hospitals, selected }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(4, 0, 0, 3, 0, 0);
    ctx.fillStyle = '#142633';
    ctx.fillRect(0, 0, 100, 100);
    ctx.strokeStyle = '#263c47';
    ctx.lineWidth = 0.6;
    for (let point = 8; point < 100; point += 9) {
      ctx.beginPath();
      ctx.moveTo(point, 0); ctx.lineTo(point, 100);
      ctx.moveTo(0, point); ctx.lineTo(100, point);
      ctx.stroke();
    }
    ctx.strokeStyle = '#35506a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 60); ctx.bezierCurveTo(28, 68, 45, 46, 99, 51); ctx.stroke();

    if (selected?.eligible) {
      ctx.beginPath();
      ctx.moveTo(16, 79);
      ctx.lineTo(33, 69);
      ctx.lineTo(selected.x, selected.y);
      ctx.setLineDash([2, 1.5]);
      ctx.strokeStyle = '#a9e7c2';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const hospital of hospitals) {
      ctx.beginPath();
      ctx.arc(hospital.x, hospital.y, hospital.id === selected?.id ? 2.7 : 1.8, 0, Math.PI * 2);
      ctx.fillStyle = hospital.eligible ? '#a9e7c2' : '#edb78f';
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(14.6, 77.6, 2.8, 2.8);
  }, [hospitals, selected]);

  return <canvas ref={canvasRef} className="public-map" width="400" height="300" aria-label="Schematic city map. Site locations and status appear in the hospital results." role="img" />;
}

export default function PublicSimulation() {
  const [scenario, setScenario] = useState('cardiac');
  const [condition, setCondition] = useState('normal');
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setSelected(null);
    setError('');
    const query = new URLSearchParams({ scenario, condition });
    async function run() {
      try {
        const response = await fetch('/api/public/simulation?' + query, { signal: controller.signal });
        if (!response.ok) throw Error('The simulator is temporarily unavailable.');
        const report = await response.json();
        if (!controller.signal.aborted) {
          setResult(report);
          setSelected(report.hospitals.find(hospital => hospital.eligible) ?? null);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      }
    }
    run();
    return () => controller.abort();
  }, [scenario, condition, retry]);

  return <section id="preview" className="public-simulation" aria-labelledby="preview-title">
    <div className="sim-title">
      <div><p className="public-eyebrow">INTERACTIVE SANDBOX</p><h2 id="preview-title">Try a hospital match</h2></div>
      <span className="public-tag">No account needed</span>
    </div>
    <div className="sim-controls">
      <div className="scenario-selector" role="group" aria-label="Emergency scenario">{scenarios.map(([key, name]) => <button key={key} type="button" aria-pressed={scenario === key} onClick={() => setScenario(key)}>{name}</button>)}</div>
      <label>Capacity conditions<select value={condition} onChange={event => setCondition(event.target.value)}>{conditions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="public-error">{error} <button onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
    {!result && !error && <p role="status" className="public-loading">Checking fictional hospital capacity…</p>}
    {result && <>
      <div className="sim-board">
        <div className="map-card"><CityMap hospitals={result.hospitals} selected={selected} />
          <div className="map-meta"><b>{selected?.name ?? 'Awaiting an eligible hospital'}</b><span>{selected ? selected.eta + ' min estimated · Simulated route' : 'Schematic simulation map'}</span></div>
        </div>
        <div className="sim-results">
          <p className="sim-requirements"><strong>Required:</strong> {Object.entries(result.requirements).map(([key, count]) => count + ' ' + labels[key].toLowerCase() + (count > 1 ? 's' : '')).join(' · ')}</p>
          {!result.hospitals.some(hospital => hospital.eligible) && <p className="public-error" role="status">No hospital currently meets this scenario’s requirements.</p>}
          <div className="public-hospitals" aria-label="Hospital results">
            {result.hospitals.map(hospital => <article className="public-hospital" key={hospital.id}>
              <div><strong>{hospital.name}</strong><small>{hospital.zone} · {hospital.eta} min</small></div>
              {hospital.eligible ? <button aria-pressed={selected?.id === hospital.id} onClick={() => setSelected(hospital)}>{selected?.id === hospital.id ? 'Selected' : 'View route'} · {Math.round(hospital.score)}</button> : <span className="public-tag excluded">Excluded</span>}
              {!hospital.eligible && <small className="public-exclusion">{hospital.reasons.map(reason => reason.replaceAll('_',' ')).join(' · ')}</small>}
            </article>)}
          </div>
        </div>
      </div>
      <p className="sim-foot">All hospitals, counts, and travel times on this panel are fictional.</p>
    </>}
  </section>;
}
