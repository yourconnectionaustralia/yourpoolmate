// File: src/app/iaqualink/IaquaLinkConnect.jsx
// "Connect my iAquaLink" card on the Setup page (beta, Dec 2026).
//
// not connected → Connect button → sign-in form → (choose chlorinator if the
// account has several) → connected: name, last synced, Disconnect.
// needs_login shows "Sign in again". Hidden while the feature isn't deployed.

import { useState } from 'react';
import { syncedAgo } from '../../lib/chlorinatorReading.js';
import { WaveMark } from '../visuals.jsx';
import { PasswordInput } from '../PasswordInput.jsx';
import { MemberLock } from '../MemberLock.jsx';
import { useIaquaLink } from './useIaquaLink.js';

function Heading() {
  return (
    <div className="iaq-head">
      <div className="eyebrow">Zodiac iAquaLink</div>
      <span className="tag tag-info">Beta</span>
    </div>
  );
}

export function IaquaLinkConnect({ locked = false, pricing = null }) {
  const iaq = useIaquaLink();
  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const c = iaq.connection;

  if (c?.status === 'unavailable') return null;

  const errorLine = iaq.error && <p role="alert" className="test-editor-problem">{iaq.error.message}</p>;

  if (!c) {
    return (
      <div className="card-section iaq-card" aria-busy="true">
        <Heading />
        <WaveMark size={28} moving />
      </div>
    );
  }

  // Locked and nothing connected: show what it does. A login already saved keeps
  // its card below, so it can always be disconnected.
  if (locked && c.status === 'none') return <MemberLock feature="chlorinator" pricing={pricing} />;

  const submit = async (e) => {
    e.preventDefault();
    const res = await iaq.connect(email, password);
    setPassword('');
    if (!res?.failed) setShowForm(false);
  };

  if (showForm) {
    return (
      <form className="card-section iaq-card" onSubmit={submit}>
        <Heading />
        <p className="plan-small">
          Sign in with the email and password you use for the iAquaLink app. We use them once to connect,
          then keep a secure login so you stay connected. We never store your password, and we never change
          your chlorinator's settings.
        </p>
        <div className="input-group">
          <label className="input-label" htmlFor="iaq-email">iAquaLink email</label>
          <input id="iaq-email" className="input" type="email" autoComplete="username" required
                 value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="input-group">
          <label className="input-label" htmlFor="iaq-pass">iAquaLink password</label>
          <PasswordInput id="iaq-pass" autoComplete="current-password" required
                         value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {errorLine}
        <div className="iaq-actions">
          <button type="button" className="btn btn-ghost" onClick={() => { setShowForm(false); iaq.clearError(); }}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={iaq.busy}>
            {iaq.busy ? <WaveMark size={22} tone="white" moving /> : 'Connect'}
          </button>
        </div>
        <p className="plan-small">
          Your Pool Mate isn't made by or affiliated with Zodiac. This connection is in beta and may stop
          working if Zodiac changes iAquaLink. You can disconnect at any time.
        </p>
      </form>
    );
  }

  if (c.status === 'choose_device') {
    return (
      <div className="card-section iaq-card">
        <Heading />
        <p className="plan-small">Your iAquaLink account has more than one chlorinator. Which one is this pool's?</p>
        <div className="iaq-choices">
          {(c.devices ?? []).map((d) => (
            <button key={d.serial} type="button" className="btn btn-ghost btn-block" disabled={iaq.busy}
                    onClick={() => iaq.choose(d.serial)}>
              {d.name}
            </button>
          ))}
        </div>
        {errorLine}
      </div>
    );
  }

  if (c.status === 'connected' || c.status === 'needs_login') {
    const needsLogin = c.status === 'needs_login';
    return (
      <div className="card-section iaq-card">
        <Heading />
        {needsLogin ? (
          <p className="plan-small">iAquaLink has asked you to sign in again. Your past readings are still here.</p>
        ) : (
          <p className="plan-small">
            Connected to <strong>{c.device_name}</strong>. Last synced {syncedAgo(c.last_synced_at)}.
            Each time you open Test, we read your chlorinator and add its pH (and salt, where it reports it) to the test.
          </p>
        )}
        {c.last_error && !needsLogin && <p className="plan-small iaq-warn">{c.last_error}</p>}
        {errorLine}
        <div className="iaq-actions">
          <button type="button" className="btn btn-ghost" disabled={iaq.busy} onClick={() => iaq.disconnect()}>Disconnect</button>
          {needsLogin && (
            <button type="button" className="btn btn-primary"
                    onClick={() => { setEmail(c.account_email ?? ''); setShowForm(true); }}>
              Sign in again
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="card-section iaq-card">
      <Heading />
      <p className="plan-small">
        Got a Zodiac chlorinator on the iAquaLink app? Connect it and we'll read its output, pH, ORP and
        water temperature every time you test.
      </p>
      {errorLine}
      <button type="button" className="btn btn-primary btn-block" onClick={() => setShowForm(true)}>
        Connect my iAquaLink
      </button>
    </div>
  );
}

export default IaquaLinkConnect;
