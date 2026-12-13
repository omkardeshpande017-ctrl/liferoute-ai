import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import './accounts.css';

export type Api = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type Session = { user: { id: string; role: string; hospital?: string } };

type Mode = 'login' | 'register' | 'reset';

const hospitals = [
  ['citycare', 'CityCare'], ['lifeline', 'Lifeline'], ['general', 'General Hospital'],
  ['riverside', 'Riverside Medical'], ['hillview', 'Hillview Hospital'], ['lakeside', 'Lakeside Medical'],
  ['orchard', 'Orchard Trauma Centre'], ['harbor', 'Harbor Hospital'], ['summit', 'Summit Medical'],
  ['cedar', 'Cedar Community Hospital'],
];

const demoPortals: { name: string; accounts: string[][] }[] = [
  { name: 'Dispatch', accounts: [['dispatcher', 'Dispatcher'], ['admin', 'Simulation administrator']] },
  { name: 'Ambulance', accounts: [
    ['ambulance07', 'Ambulance 07'], ['paramedic', 'Paramedic'],
    ...Array.from({ length: 15 }, (_, index) => String(index + 1).padStart(2, '0'))
      .filter(number => number !== '07').map(number => ['ambulance' + number, 'Ambulance ' + number]),
  ] },
  { name: 'Hospital', accounts: hospitals },
  { name: 'Doctor', accounts: hospitals.slice(0, 5).map(([id, name]) => ['doctor_' + id, name + ' doctor']) },
  { name: 'Patient', accounts: [['patient01', 'Patient 01'], ['patient02', 'Patient 02']] },
  { name: 'Family', accounts: [['family01', 'Family 01']] },
  { name: 'Blood bank', accounts: [['bank_north', 'North blood bank'], ['bank_central', 'Central blood bank']] },
  { name: 'Donor', accounts: [['donor01', 'Fictional donor']] },
];

const headings: Record<Mode, [string, string, string]> = {
  login: ['Sign in to LifeRoute', 'Access your cases, resources, and team workspace.', 'Sign in'],
  register: ['Create your account', 'Join the simulation as a citizen or donor.', 'Create account'],
  reset: ['Reset your password', 'Use the recovery key issued when you created your account.', 'Reset password'],
};

function LoginIllustration() {
  return <div className="access-scene" aria-hidden="true">
    <div className="access-route"><span /><span /><span /></div>
    <div className="access-scene-card access-scene-dispatch">
      <span className="scene-icon">↗</span><span><small>Dispatch</small><b>Case ready for transfer</b></span>
    </div>
    <div className="access-scene-card access-scene-hospital">
      <span className="scene-icon">✚</span><span><small>Receiving hospital</small><b>Resources confirmed</b></span>
    </div>
    <div className="access-scene-card access-scene-arrival">
      <span className="scene-icon">✓</span><span><small>Ambulance team</small><b>Handoff recorded</b></span>
    </div>
  </div>;
}

export function Accounts({ api, onLogin }: { api: Api; onLogin: (session: Session) => void }) {
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'register' ? 'register' : params.get('mode') === 'reset' ? 'reset' : 'login';
  const demo = mode === 'login' && params.get('workspace') === 'demo';
  const [portal, setPortal] = useState(demoPortals[0]);
  const [username, setUsername] = useState('');
  const [report, setReport] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [recovery, setRecovery] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const heading = useRef<HTMLHeadingElement>(null);
  const recoveryHeading = useRef<HTMLHeadingElement>(null);
  const firstView = useRef(true);
  const [title, description, action] = headings[mode];

  useEffect(() => {
    setReport(null);
    setRecovery('');
    setVisible(false);
    if (firstView.current) firstView.current = false;
    else heading.current?.focus();
  }, [mode, demo]);

  useEffect(() => { if (recovery) recoveryHeading.current?.focus(); }, [recovery]);

  function show(next: Mode, showDemo = false) {
    if (busy) return;
    const destination = new URLSearchParams();
    if (next !== 'login') destination.set('mode', next);
    if (next === 'login' && showDemo) destination.set('workspace', 'demo');
    setParams(destination);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const account = String(data.get('username')).trim().toLowerCase();
    const password = String(data.get('password'));
    setReport(null);
    setRecovery('');
    setBusy(true);

    try {
      if (mode === 'login') {
        onLogin(await api<Session>('/auth/login', 'POST', { username: account, password, remember: data.get('remember') === 'on' }));
        navigate('/', { replace: true });
      } else {
        const result = await api<{ recoveryKey: string }>('/auth/' + mode, 'POST', {
          username: account, password,
          ...(mode === 'register' ? { role: data.get('role') } : { recoveryKey: data.get('recoveryKey') }),
        });
        setRecovery(result.recoveryKey);
        setReport({ kind: 'success', text: mode === 'register' ? 'Account created.' : 'Password updated. Previous sessions are signed out.' });
      }
    } catch (error) {
      setReport({ kind: 'error', text: error instanceof Error ? error.message : 'The request failed. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return <div className="access-page">
    <div className="access-frame">
      <aside className="access-story" aria-label="LifeRoute AI">
        <Link className="access-brand" to="/"><span aria-hidden="true">✚</span> LifeRoute <strong>AI</strong></Link>
        <div className="access-story-content">
          <p className="access-context">Emergency coordination simulation</p>
          <h2>From first alert<br />to handoff.</h2>
          <p>Follow a fictional case across dispatch, ambulance, and receiving teams.</p>
          <LoginIllustration />
        </div>
        <Link className="access-simulator-link" to="/#preview">Explore the public simulator <span aria-hidden="true">↗</span></Link>
      </aside>
      <main className="access-main">
        <div className="access-top"><Link to="/">← Back to home</Link></div>
        <div className="access-content">
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          <p className="access-description">{description}</p>
          {mode === 'login' && <div className="access-switch" role="group" aria-label="Account source">
            <button type="button" aria-pressed={!demo} disabled={busy} onClick={() => show('login')}>Personal account</button>
            <button type="button" aria-pressed={demo} disabled={busy} onClick={() => show('login', true)}>Demo workspace</button>
          </div>}
          {recovery ? <div className="access-recovery">
            <p role="status">{report?.text}</p>
            <h2 ref={recoveryHeading} tabIndex={-1}>Save your recovery key</h2>
            <p>Keep it private. This key is shown once and expires after 30 days.</p>
            <code className="recovery-key">{recovery}</code>
            <button className="access-submit" onClick={() => show('login')}>Continue to sign in <span aria-hidden="true">→</span></button>
          </div> : <form className="access-form" key={mode + (demo ? '-demo' : '-personal')} onSubmit={submit} aria-busy={busy}>
            {demo ? <div className="access-field-row">
              <label>Workspace<select value={portal.name} disabled={busy} onChange={event => {
                const next = demoPortals.find(item => item.name === event.target.value);
                if (next) setPortal(next);
              }}>{demoPortals.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
              <label>Demo account<select name="username" key={portal.name} disabled={busy}>{portal.accounts.map(([id, text]) => <option value={id} key={id}>{text}</option>)}</select></label>
            </div> : <label>{mode === 'login' ? 'Username or email' : 'Username'}<input name="username" value={username} onChange={event => setUsername(event.target.value)}
              autoComplete="username" autoCapitalize="none" spellCheck={false} pattern={mode === 'login' ? undefined : '[a-z0-9_]{3,32}'} placeholder={mode === 'login' ? 'Your username or email' : 'Your username'} required /></label>}
            {mode === 'register' && <label>Account type<select name="role"><option value="patient">Citizen simulation</option><option value="donor">Donor simulation</option></select></label>}
            {mode === 'reset' && <label>Recovery key<input name="recoveryKey" autoComplete="off" placeholder="Enter your recovery key" required /></label>}
            <div className="access-password">
              <label htmlFor="access-password">{demo ? 'Demo password' : mode === 'login' ? 'Password' : 'New password'}</label>
              <div className="access-password-control">
                <input id="access-password" type={visible ? 'text' : 'password'} name="password" maxLength={72} minLength={mode === 'login' ? 1 : 12}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={demo ? 'Enter the demo password' : 'Enter your password'} required />
                <button type="button" aria-pressed={visible} aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(value => !value)}>{visible ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            {mode === 'login' && !demo && <label className="check-row"><input type="checkbox" name="remember" /> Keep me signed in for 24 hours</label>}
            {mode === 'login' && !demo && <button className="access-text-button access-forgot" type="button" disabled={busy} onClick={() => show('reset')}>Forgot password?</button>}
            {mode === 'register' && <p className="access-hint">Use at least 12 characters. Choose a fictional username.</p>}
            {demo && <p className="access-hint">Use the demo password provided by the simulation organizer.</p>}
            {report?.kind === 'error' && <p className="access-error" role="alert">{report.text}</p>}
            <button className="access-submit" disabled={busy}>{busy ? 'Please wait…' : action} <span aria-hidden="true">→</span></button>
          </form>}
          {!recovery && <p className="access-account-link">
            {mode === 'login' ? <>New to LifeRoute? <button className="access-text-button" type="button" disabled={busy} onClick={() => show('register')}>Create an account</button></>
              : <>Have an account? <button className="access-text-button" type="button" disabled={busy} onClick={() => show('login')}>Sign in</button></>}
          </p>}
        </div>
        <footer className="access-footer"><span>Use fictional data only</span><Link to="/privacy">Privacy</Link><Link to="/assistance">Emergency assistance</Link></footer>
      </main>
    </div>
  </div>;
}
export function Information({ topic }:{topic:'about'|'privacy'|'terms'|'assistance'}) {
  const content={
    about:['About LifeRoute AI','LifeRoute coordinates fictional ambulance assignments, hospital availability, and emergency handoffs. The public simulator is open to everyone.'],
    privacy:['Simulation privacy','Use fictional case data and fictional pickup zones. Sign-in uses a protected session cookie. The system stores account identifiers, hashed passwords, linked simulation cases, and audit events.'],
    terms:['Demo terms','Use this site for training, software evaluation, and demonstrations with synthetic information. Keep staff credentials private.'],
    assistance:['Emergency assistance','For a real emergency in India, call 112. LifeRoute is a coordination prototype with no connection to government dispatch.'],
  }[topic];
  return <main className="standalone-page"><Link to="/">← LifeRoute AI</Link><h1>{content[0]}</h1><p>{content[1]}</p>{topic==='assistance'&&<p><a href="tel:112">Call 112</a> · <a href="https://www.mha.gov.in/emergency-response-support-system-erss">India Ministry of Home Affairs</a></p>}</main>;
}

export function AccountSecurity({ api, onDone }: { api: Api; onDone: () => void }) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const values=new FormData(event.currentTarget);
    if(values.get('password')!==values.get('confirmation')){setError('The new passwords do not match.');return;}
    setError('');setBusy(true);
    try{await api('/auth/password','PATCH',{current:values.get('current'),password:values.get('password')});onDone();}
    catch(failure){setError(failure instanceof Error?failure.message:'Password update failed.');}
    finally{setBusy(false);}
  }

  return <form className="panel" onSubmit={submit}>
    <h2>Change password</h2>
    <p>Changing your password signs out existing sessions.</p>
    <label>Current password<input name="current" type="password" autoComplete="current-password" required maxLength={72}/></label>
    <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72}/></label>
    <label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={72}/></label>
    {error&&<p role="alert" className="error">{error}</p>}
    <button disabled={busy}>{busy?'Saving…':'Save password'}</button>
  </form>;
}
