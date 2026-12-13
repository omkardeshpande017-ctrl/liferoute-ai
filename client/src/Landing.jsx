import { Link, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import React, { useEffect } from 'react';
import PublicSimulation from './PublicSimulation.jsx';

export default function Landing() {
  const reduceMotion = useReducedMotion();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#preview') document.getElementById('preview')?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return <div className="landing">
    <nav className="site-nav" aria-label="Main navigation">
      <a className="site-brand" href="#top"><span aria-hidden="true">✚</span> LifeRoute <b>AI</b></a>
      <a className="nav-preview" href="#preview">Public simulator</a>
      <Link className="site-button secondary" to="/login">Sign in <span aria-hidden="true">↗</span></Link>
    </nav>
    <main id="top" className="landing-content">
      <motion.section className="hero-copy public-hero" initial={reduceMotion?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{duration:0.24}}>
        <div className="hero-kicker"><span aria-hidden="true" /> Emergency coordination sandbox</div>
        <h1>The right hospital.<br /><em>The right resources.</em></h1>
        <p>Explore how dispatch, ambulance teams, and hospitals coordinate care when beds and equipment are limited.</p>
        <div className="hero-actions"><a className="site-button" href="#preview">Launch public simulator <span aria-hidden="true">↘</span></a><Link to="/login?workspace=demo">Open a demo workspace</Link></div>
        <small>Open to everyone. Uses fictional cases and capacity data.</small>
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
    </main>
    <footer className="site-footer"><span>LifeRoute AI · Team PulseForge</span><span>Simulation only · For fictional data</span><Link to="/about">About</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/assistance">Emergency assistance</Link></footer>
  </div>;
}
