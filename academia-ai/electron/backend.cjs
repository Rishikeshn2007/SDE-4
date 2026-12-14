const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

// Only the main process holds the launch token and chooses the loopback host.
const port = Number(process.env.VOICEBOT_PORT || process.env.PORT || 8000);
const origin = new URL(`http://127.0.0.1:${port}`);
let sessionId;
let connecting;
let captureStarted = false;
let sidecar;
let token = process.env.VOICEBOT_LAUNCH_TOKEN;

async function request(path, body, headers = {}) {
  let response;
  try {
    response = await fetch(new URL('/api/' + path, origin), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }), ...headers },
      body: JSON.stringify(body), redirect: 'error',
      signal: AbortSignal.timeout(path.endsWith('/turns') ? 600000 : 15000)
    });
  } catch (cause) {
    throw new Error(`Cannot reach the Alexa backend on port ${port}. Check that it is running.`, { cause });
  }
  const result = await response.json();
  if (!response.ok) {
    if (['SESSION_NOT_FOUND', 'SESSION_EXPIRED', 'SESSION_TERMINAL_STATE'].includes(result.code)) {
      sessionId = undefined;
      captureStarted = false;
    }
    throw new Error(result.message_safe_for_user || `Backend returned HTTP ${response.status}.`);
  }
  return result;
}

async function healthOrStart() {
  try { return await request('health'); }
  catch (error) {
    if (error.cause?.cause?.code !== 'ECONNREFUSED' || sidecar) throw error;
  }
  const root = path.resolve(__dirname, '../..');
  const python = path.join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const cwd = path.join(root, 'backend');
  token = process.env.VOICEBOT_LAUNCH_TOKEN || randomUUID();
  const child = spawn(python, ['-m', 'app', '--desktop-parent', String(process.pid)], { cwd, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, ALEXA_LIVE: '1', VOICEBOT_LAUNCH_TOKEN: token, VOICEBOT_PORT: String(port) } });
  sidecar = child;
  child.unref();
  const exited = () => {
    if (sidecar === child) {
      sidecar = undefined; sessionId = undefined; captureStarted = false;
      token = process.env.VOICEBOT_LAUNCH_TOKEN;
    }
  };
  child.once('error', exited);
  child.once('exit', exited);
  for (let retry = 0; retry < 60 && sidecar; retry++) {
    await delay(250);
    try { return await request('health'); }
    catch (error) { if (error.cause?.cause?.code !== 'ECONNREFUSED') throw error; }
  }
  throw new Error('The local backend did not start. Check the project venv and backend dependencies.');
}

async function connect() {
  if (!connecting) connecting = (async () => {
    const health = await healthOrStart();
    if (health.mode !== 'live') throw new Error('Start the backend with ALEXA_LIVE=1.');
    if (sessionId) {
      try {
        const current = await request('sessions/' + encodeURIComponent(sessionId));
        if (['created', 'active', 'paused'].includes(current.state)) return sessionId;
        sessionId = undefined;
        captureStarted = false;
      } catch (error) {
        if (sessionId) throw error;
      }
    }
    const session = await request('sessions', { initial_state: 'active' });
    sessionId = session.session_id;
    return sessionId;
  })().finally(() => { connecting = undefined; });
  return connecting;
}

async function disconnect() {
  if (connecting) await connecting;
  if (!sessionId) return;
  const base = 'sessions/' + encodeURIComponent(sessionId);
  if (captureStarted) await request(base + '/listen', { action: 'stop' });
  await request(base + '/stop', {});
  sessionId = undefined;
  captureStarted = false;
}

async function call(action, data = {}) {
  if (action === 'connect') return connect();
  if (action === 'disconnect') return disconnect();
  if (!sessionId || data.session !== sessionId) throw new Error('Session ended. Reconnect to continue.');
  const base = 'sessions/' + encodeURIComponent(sessionId);
  switch (action) {
    case 'pause':
      if (captureStarted) {
        await request(base + '/listen', { action: 'stop' });
        captureStarted = false;
      }
      return request(base + '/pause', {});
    case 'resume': return request(base + '/resume', {});
    case 'turn':
      if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 2000) throw new Error('Enter 1–2000 characters.');
      return request(base + '/turns', { text: data.text, speak_reply: false },
        { 'X-Correlation-ID': data.correlation || randomUUID() });
    case 'events':
      if (!Number.isSafeInteger(data.cursor) || data.cursor < 0) throw new Error('Invalid event cursor.');
      return request(base + '/events?from_sequence=' + data.cursor);
    case 'listen':
      if (!['start', 'stop', 'talk'].includes(data.action)) throw new Error('Invalid capture action.');
      const capture = await request(base + '/listen', { action: data.action });
      captureStarted = data.action !== 'stop';
      return capture;
    case 'activity': return request('live/status');
    case 'usage': return request('live/openrouter-usage');
    case 'stop': return request('live/stop', {});
    case 'decision':
      if (!['approve', 'reject'].includes(data.decision) || !data.id) throw new Error('Invalid approval.');
      return request(base + '/approvals/' + encodeURIComponent(data.id), { decision: data.decision });
    default: throw new Error('Unknown backend operation.');
  }
}

module.exports = { call, shutdown: disconnect };
