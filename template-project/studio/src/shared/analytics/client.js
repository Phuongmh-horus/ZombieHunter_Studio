// Playable analytics client: JS port of the Unity SDK (Template-PlayableAds Assets/_Analyst/Scripts/Analytics, AnalyticsClient.cs 0.1.0).
// Same wire format, batching, ACK and retry rules, so the AnalystPlayable backend (POST /v1/batches) can't tell the two apart.
// No dependencies, ES2019, no timers of its own: the host calls tick() (Unity: Update) and sendData() (Unity: pause / quit).
//
//   const c = createAnalyticsClient(config, { transport: fetchTransport() })
//   c.log('game_start'); c.log('level_complete', 1); setInterval(c.tick, 250); c.sendData()
//
// One batch in flight; its JSON is built once and resent unchanged until HTTP 200 + a matching ACK (session, sequence, event count).
// Network error / 0 / 408 / 429 / 5xx retry with min(maxDelay, initial * 2^(n-1)) + jitter, at least Retry-After; other 4xx drop the batch.

export const SCHEMA_VERSION = 1;
export const SDK_VERSION = '0.1.0-js';
export const STANDARD_EVENTS = ['playable_loaded', 'game_start', 'first_interaction', 'level_start', 'level_fail', 'level_complete', 'level_retry', 'game_end', 'cta_click'];

export const DEFAULT_CONFIG = {
  endpoint: 'https://analystplayable-be.onrender.com/v1/batches', appId: '', creativeId: '', sdkVersion: SDK_VERSION,
  sendIntervalSeconds: 5, maxEventsPerBatch: 64, maxQueuedEvents: 256, requestTimeoutSeconds: 10,
  initialRetryDelaySeconds: 1, maxRetryDelaySeconds: 30, retryJitterFraction: 0.2, maxRetryAttempts: 0,
};

const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const isIdentifier = (v) => typeof v === 'string' && ID.test(v);
const isInt32 = (v) => Number.isInteger(v) && v >= -2147483648 && v <= 2147483647;

/** null when valid, else the first problem (same rules and messages as AnalyticsConfig.Validate()) */
export function validateConfig(c) {
  if (!/^https?:\/\/[^/?#\s]+/i.test(c.endpoint || '')) return 'endpoint must be an absolute HTTP or HTTPS URL.';
  if (!isIdentifier(c.appId)) return 'app_id must contain 1-100 allowed identifier characters.';
  if (!isIdentifier(c.creativeId)) return 'creative_id must contain 1-100 allowed identifier characters.';
  if (c.sdkVersion && !isIdentifier(c.sdkVersion)) return 'sdk_version must be empty or contain 1-100 allowed identifier characters.';
  if (!(c.sendIntervalSeconds > 0)) return 'sendIntervalSeconds must be greater than zero.';
  if (!(c.maxEventsPerBatch >= 1 && c.maxEventsPerBatch <= 256)) return 'maxEventsPerBatch must be between 1 and 256.';
  if (!(c.maxQueuedEvents >= 1)) return 'maxQueuedEvents must be at least 1.';
  if (!(c.requestTimeoutSeconds >= 1)) return 'requestTimeoutSeconds must be at least 1.';
  if (!(c.initialRetryDelaySeconds > 0)) return 'initialRetryDelaySeconds must be greater than zero.';
  if (!(c.maxRetryDelaySeconds >= c.initialRetryDelaySeconds)) return 'maxRetryDelaySeconds must be at least initialRetryDelaySeconds.';
  if (!(c.retryJitterFraction >= 0 && c.retryJitterFraction <= 1)) return 'retryJitterFraction must be between 0 and 1.';
  if (!(c.maxRetryAttempts >= 0)) return 'maxRetryAttempts cannot be negative.';
  return null;
}

/** RFC 4122 v4; crypto.randomUUID is missing outside secure contexts (file://, http webviews) */
export function uuid() {
  const g = typeof crypto !== 'undefined' ? crypto : null;
  if (g && g.randomUUID) return g.randomUUID();
  const b = new Uint8Array(16);
  if (g && g.getRandomValues) g.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = (Math.random() * 256) | 0;
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => (x + 256).toString(16).slice(1)).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** strict ACK check: a JSON object with boolean accepted, string session_id, int32 sequence and accepted_events */
export function parseAck(body) {
  let a;
  try { a = JSON.parse(body); } catch (e) { return null; }
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  if (typeof a.accepted !== 'boolean' || typeof a.session_id !== 'string' || !isInt32(a.sequence) || !isInt32(a.accepted_events)) return null;
  return a;
}

/**
 * @param config  DEFAULT_CONFIG fields; throws when invalid (the host disables analytics, the game must never depend on it)
 * @param deps { transport: { send(url, body, timeoutSeconds) -> Promise<{status, body, networkError?, retryAfterSeconds?}> },
 *               now?() -> seconds, random?() -> [0,1), diagnostic?(msg), sessionId? }
 */
export function createAnalyticsClient(config, deps) {
  const cfg = Object.assign({}, DEFAULT_CONFIG, config);
  const err = validateConfig(cfg);
  if (err) throw new Error(err);
  const transport = deps.transport;
  const now = deps.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000);
  const random = deps.random || Math.random;
  const warn = (m) => { if (deps.diagnostic) deps.diagnostic(m); };
  const sessionId = deps.sessionId || uuid();
  const startedAt = now();
  const pending = [];
  let inFlight = null, nextEventIndex = 1, nextSequence = 1, retryAttempts = 0, sending = false, flushRequested = false, disposed = false;
  let nextAttemptAt = 0, lastBatchAt = startedAt, lastAck = null;
  /** field diagnostics (SheepOut's GetNetworkDiagnostic): state idle | sending | success | invalid_ack | http_error | blocked_or_unreachable + the last HTTP status */
  const diag = { state: 'idle', status: null };

  const elapsedMs = () => { const ms = (now() - startedAt) * 1000; return ms <= 0 ? 0 : ms >= 2147483647 ? 2147483647 : Math.round(ms); };

  function startBatch() {
    if (disposed || inFlight || !pending.length) return;
    const events = pending.splice(0, Math.min(cfg.maxEventsPerBatch, pending.length));
    const batch = { schema_version: SCHEMA_VERSION, sdk_version: cfg.sdkVersion || null, app_id: cfg.appId, creative_id: cfg.creativeId,
      session_id: sessionId, sequence: nextSequence++, sent_at_ms: elapsedMs(), events };
    inFlight = { sequence: batch.sequence, count: events.length, payload: JSON.stringify(batch) };
    retryAttempts = 0;
    nextAttemptAt = lastBatchAt = now();
    sendInFlight();
  }

  function sendInFlight() {
    if (disposed || !inFlight || sending) return;
    sending = true; diag.state = 'sending';
    const sent = inFlight;
    let p;
    try { p = Promise.resolve(transport.send(cfg.endpoint, sent.payload, cfg.requestTimeoutSeconds)); } catch (e) { p = Promise.reject(e); }
    p.then((r) => completed(sent, r), (e) => completed(sent, { status: 0, networkError: true, body: String(e && e.message) }));
  }

  const isTerminal = (r) => !(!r || r.networkError || !r.status || r.status === 408 || r.status === 429 || r.status >= 500) && r.status >= 400 && r.status < 500;
  const nextOrIdle = () => { if (flushRequested && pending.length) startBatch(); else flushRequested = false; };

  function completed(sent, r) {
    if (disposed || inFlight !== sent) return;
    sending = false;
    diag.status = r ? r.status || 0 : 0;
    // status 0 = CORS / CSP / offline / DNS / TLS / timeout: the client cannot tell them apart (see the backend access log)
    diag.state = !r || r.networkError || !r.status ? 'blocked_or_unreachable' : r.status !== 200 ? 'http_error' : 'invalid_ack';
    const ack = r && r.status === 200 ? parseAck(r.body) : null;
    if (ack && ack.accepted && ack.session_id.toLowerCase() === sessionId.toLowerCase() && ack.sequence === sent.sequence && ack.accepted_events === sent.count) {
      lastAck = ack; diag.state = 'success'; inFlight = null; retryAttempts = 0; nextOrIdle();
      return;
    }
    if (isTerminal(r)) {
      warn(`Analytics batch stopped after non-retryable HTTP ${r.status}.`);
      inFlight = null; retryAttempts = 0; nextOrIdle();
      return;
    }
    retryAttempts++;
    if (cfg.maxRetryAttempts > 0 && retryAttempts > cfg.maxRetryAttempts) {
      warn('Analytics batch exceeded the configured retry limit and was dropped.');
      inFlight = null; retryAttempts = 0;
      return;
    }
    let delay = Math.min(cfg.maxRetryDelaySeconds, cfg.initialRetryDelaySeconds * Math.pow(2, Math.max(0, retryAttempts - 1)));
    delay += delay * cfg.retryJitterFraction * Math.max(0, Math.min(1, random()));
    if (r && r.retryAfterSeconds > 0) delay = Math.max(delay, r.retryAfterSeconds);
    nextAttemptAt = now() + delay;
    warn('Analytics delivery failed; immutable batch will retry.');
  }

  return {
    sessionId,
    /** queue an event; false when the name is invalid, the queue is full or the client is disposed */
    log(name, value) {
      if (disposed) return false;
      if (!isIdentifier(name)) { warn('Rejected invalid analytics event name.'); return false; }
      if (value != null && !isInt32(value)) { warn('Rejected non-integer analytics event value.'); return false; }
      if (pending.length >= cfg.maxQueuedEvents) { warn('Analytics queue is full; event was dropped.'); return false; }
      pending.push({ event_index: nextEventIndex++, event_name: name, value: value == null ? null : value, elapsed_ms: elapsedMs() });
      if (pending.length >= cfg.maxEventsPerBatch && !inFlight) startBatch();
      return true;
    },
    /** send everything queued, batch after batch */
    sendData() { if (disposed) return; flushRequested = true; if (!inFlight) startBatch(); },
    tick() {
      if (disposed) return;
      if (inFlight) { if (!sending && now() >= nextAttemptAt) sendInFlight(); return; }
      if (pending.length && now() - lastBatchAt >= cfg.sendIntervalSeconds) startBatch();
    },
    dispose() { disposed = true; pending.length = 0; inFlight = null; },
    get pendingCount() { return pending.length; },
    get inFlightPayload() { return inFlight ? inFlight.payload : null; },
    get lastAck() { return lastAck; },
    get diagnostic() { return { ...diag }; },
  };
}
