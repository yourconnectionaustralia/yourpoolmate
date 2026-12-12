// File: src/app/iaqualink/useIaquaLink.js
// Connect my iAquaLink (beta). Talks to the iaqualink edge function.
//
//   const iaq = useIaquaLink()
//   iaq.connection   { connected, status, device_name, last_synced_at, ... }, or null while loading
//   iaq.connect(email, password)   sign in (the password is sent once and never stored)
//   iaq.choose(serial)             pick a chlorinator when the account has several
//   iaq.pull()                     latest reading: { reading, cached } or null
//   iaq.disconnect()
//   iaq.busy, iaq.error            error = { message, code } or null
//
// Before migration 033 and the edge function are live, status fails quietly and
// the card stays hidden (connection.status === 'unavailable').

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

const FALLBACK = "We couldn't reach iAquaLink right now. You can still type the readings in.";

async function readInvokeError(error) {
  const ctx = error?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = typeof ctx.clone === 'function' ? await ctx.clone().json() : await ctx.json();
      if (body && typeof body === 'object') return body;
    } catch { /* non-JSON error body */ }
  }
  return null;
}

async function call(action, extra = {}) {
  const { data, error } = await supabase.functions.invoke('iaqualink', { body: { action, ...extra } });
  if (!error) return data;
  const body = await readInvokeError(error);
  const err = new Error(body?.error || FALLBACK);
  err.code = body?.code || 'NETWORK';
  err.body = body;
  throw err;
}

export function useIaquaLink({ autoLoad = true } = {}) {
  const [connection, setConnection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(async (action, extra, { quiet = false } = {}) => {
    setBusy(true);
    if (!quiet) setError(null);
    try {
      const data = await call(action, extra);
      if (data?.connection) setConnection(data.connection);
      return data;
    } catch (e) {
      if (action === 'status') {
        // Function not deployed yet, or offline: hide the feature rather than nag.
        setConnection({ connected: false, status: 'unavailable' });
      } else if (!quiet) {
        setError({ message: e.message, code: e.code });
      }
      if (e.code === 'NEEDS_LOGIN') {
        setConnection((c) => (c ? { ...c, connected: false, status: 'needs_login' } : c));
      }
      return { failed: true, code: e.code, message: e.message, reading: e.body?.reading ?? null };
    } finally {
      setBusy(false);
    }
  }, []);

  const refreshStatus = useCallback(() => run('status', {}, { quiet: true }), [run]);

  useEffect(() => {
    if (autoLoad) refreshStatus();
  }, [autoLoad, refreshStatus]);

  const pull = useCallback(async () => {
    const data = await run('pull');
    if (data?.reading) return data;
    return null;
  }, [run]);

  return {
    connection,
    busy,
    error,
    clearError: () => setError(null),
    refreshStatus,
    connect: (email, password) => run('connect', { email, password }),
    choose: (serial) => run('choose', { serial }),
    pull,
    disconnect: () => run('disconnect'),
  };
}

export default useIaquaLink;
