import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import React from 'react';
import PublicSimulation from './PublicSimulation.jsx';

const portals = [
  { name: 'Blood bank', accounts: [['bank_north', 'North blood bank'], ['bank_central', 'Central blood bank']] },
  { name: 'Donor', accounts: [['donor01', 'Fictional donor']] },
  { name: 'Family', accounts: [['family01', 'Family 01']] },
  { name: 'Dispatch', accounts: [['dispatcher', 'Dispatcher'], ['admin', 'Simulation administrator']] },
  { name: 'Ambulance', accounts: [['ambulance07', 'Ambulance 07'], ['paramedic', 'Paramedic'], ...Array.from({length:15},(_,i)=>String(i+1).padStart(2,'0')).filter(id=>id!=='07').map(id=>['ambulance'+id,'Ambulance '+id])] },
  { name: 'Hospital', accounts: [['citycare', 'CityCare'], ['lifeline', 'Lifeline'], ['general', 'General Hospital'], ['riverside', 'Riverside Medical'], ['hillview', 'Hillview Hospital']] },
  { name: 'Doctor', accounts: [['doctor_citycare', 'CityCare doctor'], ['doctor_lifeline', 'Lifeline doctor'], ['doctor_general', 'General Hospital doctor'], ['doctor_riverside', 'Riverside doctor'], ['doctor_hillview', 'Hillview doctor']] },
  { name: 'Patient', accounts: [['patient01', 'Patient 01'], ['patient02', 'Patient 02']] },
];

export default function Landing({ username, setUsername, password, setPassword, signIn, error }) {
  const reduceMotion=useReducedMotion();
  const portal = portals.find(item => item.accounts.some(([account]) => account === username)) ?? portals[0];

  return <div className="landing">
    <nav className="site-nav" aria-label="Main navigation">
      <a className="site-brand" href="#top"><span aria-hidden="true">✚</span> LifeRoute <b>AI</b></a>
      <a className="nav-preview" href="#preview">Public simulator</a>
      <a className="site-button secondary" href="#sign-in">Workspace sign-in <span aria-hidden="true">↗</span></a>
    </nav>
    <main id="top" className="landing-content">
      <motion.section className="hero-copy public-hero" initial={reduceMotion?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:0.24}}>
        <div className="hero-kicker"><span aria-hidden="true" /> Emergency coordination sandbox</div>
        <h1>The right hospital.<br /><em>The right resources.</em></h1>
        <p>Explore how dispatch, ambulance teams, and hospitals coordinate care when beds and equipment are limited.</p>
        <div className="hero-actions"><a className="site-button" href="#preview">Launch public simulator <span aria-hidden="true">↘</span></a><a href="#sign-in">Open a role workspace</a></div>
        <small>Open to everyone. Uses fictional cases and capacity data.</small>
        <p className="mt-4"><Link to="/account">Sign in or register with your own account</Link></p>
      </motion.section>
      <PublicSimulation />
      <section className="public-workflow" aria-labelledby="workflow-title">
        <div><p className="public-eyebrow">THE COORDINATION FLOW</p><h2 id="workflow-title">From dispatch to handoff</h2></div>
        <div className="workflow-grid">
          <article><h3>Check capacity</h3><p>Cases specify required resources. Verified capacity and capability narrow the hospital list.</p></article>
          <article><h3>Confirm a destination</h3><p>Hospital staff review offers and confirm reservations. Dispatch can authorize fallback when an offer fails.</p></article>
          <article><h3>Follow the journey</h3><p>Ambulance teams view simulated routes. Linked patient accounts see the hospital and case milestones.</p></article>
        </div>
      </section>
      <section id="sign-in" className="sign-in-section" aria-labelledby="sign-in-title">
        <div><h2 id="sign-in-title">Sign in to the workspace</h2><p>Choose a simulation role to open its case queue and tools.</p></div>
        <form onSubmit={signIn}>
          <div className="portal-choices" role="group" aria-label="Choose login portal">
            {portals.map(item => <button type="button" key={item.name} aria-pressed={portal.name === item.name} onClick={() => { setUsername(item.accounts[0][0]); setPassword(''); }}>{item.name}</button>)}
          </div>
          <label>Simulation account<select name="username" value={username} onChange={event => setUsername(event.target.value)}>{portal.accounts.map(([account,label]) => <option key={account} value={account}>{label}</option>)}</select></label>
          <label>Demo password<input name="password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
          <button className="site-button">Sign in <span aria-hidden="true">→</span></button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </section>
    </main>
    <footer className="site-footer"><span>LifeRoute AI · Team PulseForge</span><span>Simulation only · For fictional data</span><Link to="/about">About</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/assistance">Emergency assistance</Link></footer>
  </div>;
}
