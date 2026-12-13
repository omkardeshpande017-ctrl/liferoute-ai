import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export type Api = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type Session = { user: { id:string; role:string; hospital?:string } };

export function Accounts({ api, onLogin }: { api:Api; onLogin:(session:Session)=>void }) {
  const [mode,setMode]=useState<'login'|'register'|'reset'>('login');
  const [status,setStatus]=useState('');
  const [recovery,setRecovery]=useState('');
  const [busy,setBusy]=useState(false);
  const navigate=useNavigate();

  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy)return;
    const data=new FormData(event.currentTarget);
    const username=String(data.get('username')).trim().toLowerCase();
    const password=String(data.get('password'));
    setStatus('');setRecovery('');setBusy(true);
    try{
      if(mode==='login'){
        onLogin(await api<Session>('/auth/login','POST',{username,password}));
        navigate('/',{replace:true});
      }else{
        const result=await api<{recoveryKey:string}>('/auth/'+mode,'POST',{
          username,password,...(mode==='register'?{role:data.get('role')}:{recoveryKey:data.get('recoveryKey')}),
        });
        setRecovery(result.recoveryKey);
        setStatus(mode==='register'?'Account created.':'Password updated and previous sessions signed out.');
      }
    }catch(error){setStatus(error instanceof Error?error.message:'Request failed.');}
    finally{setBusy(false);}
  }

  return <main className="standalone-page">
    <Link to="/">← LifeRoute AI</Link><h1>Access LifeRoute</h1>
    <div role="group" aria-label="Account action">
      {(['login','register','reset'] as const).map(key=><button type="button" key={key} aria-pressed={mode===key} onClick={()=>{setMode(key);setStatus('');setRecovery('');}}>{key==='login'?'Sign in':key==='register'?'Register':'Reset password'}</button>)}
    </div>
    <form className="panel" key={mode} onSubmit={submit}>
      <label>Username<input name="username" autoComplete="username" pattern="[a-z0-9_]{3,32}" required /></label>
      {mode==='register'&&<label>Account type<select name="role"><option value="patient">Citizen simulation</option><option value="donor">Donor simulation</option></select></label>}
      {mode==='reset'&&<label>Recovery key<input name="recoveryKey" autoComplete="off" required /></label>}
      <label>{mode==='login'?'Password':'New password'}<input type="password" name="password" required maxLength={72} minLength={mode==='login'?1:12} autoComplete={mode==='login'?'current-password':'new-password'}/></label>
      <button disabled={busy}>{busy?'Working…':mode==='login'?'Sign in':mode==='register'?'Create account':'Reset password'}</button>
      {status&&<p role="status">{status}</p>}
      {recovery&&<section><h2>Save your one-time recovery key</h2><p>Keep it private. You need it to reset your account password.</p><code className="recovery-key">{recovery}</code></section>}
    </form>
  </main>;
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
