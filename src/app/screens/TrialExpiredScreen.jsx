import { useEffect, useState } from 'react';
import { offerCopy } from '../../lib/stripeCheckout.js';
import { CheckoutButton, CheckoutReturnNote } from '../checkout/Checkout.jsx';
import { WaveLoader, WaveMark } from '../visuals.jsx';

// ─────────────────────────────────────────────────────────────────
// TRIAL EXPIRED BLOCK SCREEN
// ─────────────────────────────────────────────────────────────────
// Still a hard block: no "remind me later". What changed (Dec 2026): the
// owner's own record leads, because that is the reason to keep going; the
// price shows as "checking" with the wave, never as a dash; and the founding
// wording follows the copy rules ("Become a founding member").

// Weeks from the first test to the last, at least one.
function weeksOfHistory(tests) {
  if (!tests.length) return 0;
  const times = tests.map((t) => +new Date(t.createdAt)).filter(Number.isFinite);
  if (!times.length) return 0;
  const span = Math.max(...times) - Math.min(...times);
  return Math.max(1, Math.round(span / (7 * 86400000)));
}

export function TrialExpiredScreen({ pricing, checkoutReturn, onSignOut, tests = [], lastScore = null, accountData = null, pastMember = false }) {
  const copy = offerCopy(pricing);
  const weeks = weeksOfHistory(tests);
  const kind = copy.founding ? 'Founding member' : 'Membership';
  // If the price check doesn't answer in a few seconds (offline, a slow
  // network), stop showing "checking" and give the general offer instead.
  // Checkout still works: the server decides the price.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (copy.priceLabel) return undefined;
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, [copy.priceLabel]);

  return (
    <div className="paywall">
      <div className="paywall-inner">
        <div className="paywall-brand">
          <WaveMark size={30} />
          Your Pool Mate
        </div>
        <CheckoutReturnNote status={checkoutReturn} />

        <h1>Keep your pool's record going</h1>
        <p className="paywall-lede">
          {pastMember ? 'Your membership has ended.' : 'Your 30 free days are up.'}{tests.length > 0 ? " Here's what you've built so far." : ' Join to keep your Health Score, dosing plan and records.'}
        </p>

        {tests.length > 0 && (
          <div className="paywall-record">
            <div><b>{tests.length}</b><span>{tests.length === 1 ? 'test' : 'tests'}</span></div>
            <div><b>{weeks} {weeks === 1 ? 'wk' : 'wks'}</b><span>of history</span></div>
            <div><b>{lastScore ?? 'None'}</b><span>last score</span></div>
          </div>
        )}

        <div className="paywall-offer">
          <p className="paywall-offer-kind">{kind}</p>
          {copy.priceLabel ? (
            <>
              <p className="paywall-price">{copy.priceLabel}</p>
              <p className="paywall-price-note">{copy.priceNote}</p>
            </>
          ) : slow ? (
            <p className="paywall-price-note">Your price is confirmed at checkout.</p>
          ) : (
            <div className="paywall-checking"><WaveLoader size={26} label="Checking the price on your account…" /></div>
          )}
          <CheckoutButton
            block
            label={copy.claimLabel}
            className="btn btn-primary"
            style={{ width: '100%' }}
          />
        </div>
        <p className="paywall-foot">{copy.footnote}</p>
        <p className="paywall-foot">Prices in AUD. Secure payment with Stripe.</p>

        {/* The offer says you can take your data and go. That has to hold after
            the trial too, when Profile is out of reach. */}
        {accountData && (
          <details className="paywall-data">
            <summary>Not for you? Download or delete your data</summary>
            {accountData}
          </details>
        )}

        <button type="button" className="btn btn-ghost paywall-signout" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
