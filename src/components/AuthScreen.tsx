'use client';
import { useState } from 'react';
import { BedDouble, Car, Compass, FileText, Luggage, Sparkles, Zap } from 'lucide-react';
import { api, errMsg } from './client';
import { Spinner } from './ui';

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const done = () => window.location.reload();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null); setBusy('form');
    try {
      if (mode === 'login') await api('/api/auth/login', { body: { email, password } });
      else await api('/api/auth/register', { body: { email, password, name } });
      done();
    } catch (err) { setError(errMsg(err)); setBusy(null); }
  };
  const demo = async () => {
    setError(null); setBusy('demo');
    try { await api('/api/auth/demo', { body: {} }); done(); } catch (err) { setError(errMsg(err)); setBusy(null); }
  };

  return (
    <main className="auth-wrap">
      <div className="auth-grid">
        <section className="reveal">
          <div className="logo" style={{ marginBottom: 26 }}>
            <div className="logo-mark"><Compass size={18} /></div>
            <div className="logo-text"><span className="logo-name">Nomadic AI</span><span className="logo-tag">Road-ready ops</span></div>
          </div>
          <h1 className="h1">Every stop, every room,<br /><span style={{ color: 'var(--steel)' }}>sorted before the bus parks.</span></h1>
          <p className="body-pale" style={{ marginTop: 12, maxWidth: 460 }}>
            Paste a routing, get venue-anchored hotels scored on what crews actually need — bus parking, day rooms, quiet floors, late checkout — then hand off rooming, bags, rides and one-sheets.
          </p>
          <ul className="feature-list">
            <li><BedDouble size={16} /> Hotel scoring with confidence — unknown is never counted as “no”.</li>
            <li><Luggage size={16} /> Rooming lists, daytime sleepers and bag-to-room tags.</li>
            <li><Car size={16} /> Uber / Lyft handoffs, virtual runner and AI day-off plans.</li>
            <li><FileText size={16} /> Printable one-sheets and a read-only team share link.</li>
          </ul>
        </section>

        <section className="auth-card reveal" style={{ animationDelay: '.08s' }}>
          <div className="card card-pad stack" style={{ padding: 22 }}>
            <button className="btn primary lg block" onClick={demo} disabled={!!busy}>
              {busy === 'demo' ? <Spinner /> : <Zap size={17} />} Explore Demo Tour (1-Click)
            </button>
            <div className="sub small" style={{ textAlign: 'center' }}>Loads a sample 5-city run with real seeded hotels and venues.</div>
            <div className="row" style={{ gap: 10 }}><div className="divider grow" /><span className="small muted">or</span><div className="divider grow" /></div>

            <div className="seg block">
              <button className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(null); }}>Sign in</button>
              <button className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setError(null); }}>Create account</button>
            </div>
            <form className="stack" onSubmit={submit}>
              {mode === 'register' ? (
                <div><label className="lbl" htmlFor="name">Name</label><input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></div>
              ) : null}
              <div><label className="lbl" htmlFor="email">Email</label><input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div>
              <div>
                <label className="lbl" htmlFor="pw">Password</label>
                <input id="pw" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 8 : undefined} required />
                {mode === 'register' ? <div className="small muted" style={{ marginTop: 4 }}>At least 8 characters. A sample tour is added to get you started.</div> : null}
              </div>
              {error ? <div className="note bad">{error}</div> : null}
              <button className="btn slate block lg" type="submit" disabled={!!busy}>
                {busy === 'form' ? <Spinner /> : <Sparkles size={16} />} {mode === 'login' ? 'Sign in' : 'Create account'}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
