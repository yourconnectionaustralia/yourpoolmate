// The weather for the member's saved postcode, from the pool-weather edge
// function. Any failure (function not deployed, no key, offline) leaves `days`
// null and the card stays away: weather is a help, never a blocker. It also
// asks without a postcode, to learn whether weather is switched on: only then
// is it worth asking the owner for one ('needs-postcode').
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase.js';

const STORE = 'ypm.weather.v1';
const KEEP_MS = 60 * 60 * 1000; // ask again after an hour; the server shares one answer per postcode for 3

function readSaved(postcode, now = Date.now()) {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    return s && s.postcode === postcode && now - s.savedAt < KEEP_MS && Array.isArray(s.days) ? s.days : null;
  } catch { return null; }
}

export function useWeather(postcode, ready = true) {
  const [state, setState] = useState(() => ({ postcode, days: postcode ? readSaved(postcode) : null }));
  useEffect(() => {
    const saved = postcode ? readSaved(postcode) : null;
    setState({ postcode, days: saved });
    if (saved || !ready) return undefined;
    let gone = false;
    supabase.functions.invoke('pool-weather', { method: 'POST' })
      .then(async ({ data, error }) => {
        if (!postcode) {
          const body = await error?.context?.json?.().catch(() => null);
          if (!gone && body?.code === 'NO_POSTCODE') setState({ postcode, days: 'needs-postcode' });
          return;
        }
        if (gone || error || data?.postcode !== postcode || !Array.isArray(data.days)) return;
        setState({ postcode, days: data.days });
        try { localStorage.setItem(STORE, JSON.stringify({ postcode, days: data.days, savedAt: Date.now() })); } catch { /* private mode */ }
      })
      .catch(() => { /* no weather today */ });
    return () => { gone = true; };
  }, [postcode, ready]);
  return state.postcode === postcode ? state.days : null;
}
