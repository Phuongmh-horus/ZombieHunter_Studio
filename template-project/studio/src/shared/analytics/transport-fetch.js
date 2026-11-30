// fetch transport for the analytics client.  Only `Content-Type: application/json` (one CORS preflight, no credentials), keepalive so a batch
// started on CTA / page hide can still finish.  sendBeacon is not used: StudioCore's validator flags it as FORBIDDEN_API on every network.

/** @returns {{ send(url, body, timeoutSeconds): Promise<{status, body, networkError?, retryAfterSeconds?}> }} */
export function fetchTransport(fetchImpl) {
  return {
    async send(url, body, timeoutSeconds) {
      const f = fetchImpl || globalThis.fetch;
      if (!f) return { status: 0, networkError: true, body: 'fetch unavailable' };
      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ac && setTimeout(() => ac.abort(), timeoutSeconds * 1000);
      try {
        const r = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit', signal: ac ? ac.signal : undefined });
        const ra = parseFloat(r.headers && r.headers.get('Retry-After'));
        return { status: r.status, body: await r.text(), retryAfterSeconds: ra > 0 ? ra : undefined };
      } catch (e) {
        return { status: 0, networkError: true, body: String(e && e.message) };   // CORS / CSP / offline / DNS / TLS / timeout look the same
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}
