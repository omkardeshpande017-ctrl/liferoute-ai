import React, { useState } from 'react';

const scenarios = [
  { name: 'Cardiac', requirements: 'ICU bed · Ventilator', sites: [['CityCare Medical', 12, 'Eligible'], ['Lifeline Hospital', 17, 'Eligible'], ['General Hospital', 9, 'Excluded']] },
  { name: 'Trauma', requirements: 'ICU bed · Blood units', sites: [['Lifeline Hospital', 17, 'Eligible'], ['CityCare Medical', 12, 'Excluded'], ['General Hospital', 9, 'Excluded']] },
  { name: 'General', requirements: 'ICU bed', sites: [['General Hospital', 9, 'Eligible'], ['CityCare Medical', 12, 'Eligible'], ['Lifeline Hospital', 17, 'Eligible']] },
];

export default function Landing({ username, setUsername, password, setPassword, signIn, error }) {
  const [scenarioIndex, setScenarioIndex] = useState(0);
  const scenario = scenarios[scenarioIndex];

  return <div className="landing">
    <nav className="site-nav" aria-label="Main navigation">
      <a className="site-brand" href="#top"><span aria-hidden="true">✚</span> LifeRoute <b>AI 2.0</b></a>
      <a className="nav-preview" href="#preview">Scenario preview</a>
      <a className="site-button secondary" href="#sign-in">Sign in <span aria-hidden="true">↗</span></a>
    </nav>
    <main id="top" className="landing-content">
      <div className="landing-hero">
        <section className="hero-copy">
          <div className="hero-kicker"><span aria-hidden="true" /> Emergency coordination simulation</div>
          <h1>Find the right hospital.<br /><em>Coordinate the handoff.</em></h1>
          <p>Rehearse dispatch decisions with verified capacity, explainable hospital matching, and a shared case timeline.</p>
          <a className="site-button" href="#sign-in">Open workspace <span aria-hidden="true">↘</span></a>
          <small>Fictional scenarios for training and demonstration.</small>
        </section>
        <section id="preview" className="scenario-preview" aria-labelledby="preview-title">
          <div className="preview-head">
            <div><div className="preview-caption">SYNTHETIC DATA</div><h2 id="preview-title">Scenario preview</h2></div>
            <span className="preview-mark" aria-hidden="true">✚</span>
          </div>
          <div className="scenario-selector" role="group" aria-label="Scenario">
            {scenarios.map((item, index) => <button key={item.name} type="button" aria-pressed={scenarioIndex === index} onClick={() => setScenarioIndex(index)}>{item.name}</button>)}
          </div>
          <div className="scenario-requirements"><span>Required resources</span><strong>{scenario.requirements}</strong></div>
          <div className="preview-hospitals" aria-live="polite">
            {scenario.sites.map(([name, eta, status]) => <div className="preview-hospital" key={name}>
              <span className="hospital-symbol" aria-hidden="true">+</span><div><strong>{name}</strong><small>{eta} min simulated ETA</small></div><span className={'preview-status ' + status.toLowerCase()}>{status}</span>
            </div>)}
          </div>
        </section>
      </div>
      <section id="sign-in" className="sign-in-section" aria-labelledby="sign-in-title">
        <div><h2 id="sign-in-title">Sign in to the workspace</h2><p>Choose a simulation role to open its case queue and tools.</p></div>
        <form onSubmit={signIn}>
          <label>Simulation account<select name="username" value={username} onChange={event => setUsername(event.target.value)}>{['dispatcher','paramedic','citycare','lifeline','general','admin'].map(account => <option key={account}>{account}</option>)}</select></label>
          <label>Demo password<input name="password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
          <button className="site-button">Sign in <span aria-hidden="true">→</span></button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </section>
    </main>
    <footer className="site-footer"><span>LifeRoute AI</span><span>Simulation only · For fictional data</span></footer>
  </div>;
}
