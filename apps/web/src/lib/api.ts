import type { EngineState, Status } from '@nightshift/engine';

export type Emergency = '911' | '112';
export type SessionMode = 'sonar' | 'mattress' | 'synthetic';
export type Tokens = { monitor: string; watch: string; contact: string };
export type Pair = { id: string; tokens: Tokens; push_ready: boolean };
export type TimelineEvent = { ts: number; kind: string; payload: Record<string, unknown> };
export type Snapshot = {
  session_id: string; label: string; mode: SessionMode; emergency: Emergency; state: Status;
  rate: number | null; gap_s: number | null; reason: EngineState['reason']; quality: number | null;
  last_seen: number | null; started_at: number | null; ended_at: number | null;
  offline: boolean; acknowledged: boolean; events?: TimelineEvent[];
};
export type SessionInfo = Partial<Snapshot> & {
  session_id: string; label: string; emergency: Emergency; mode: SessionMode; role: 'monitor' | 'watch' | 'contact';
  vapid_public_key: string | null;
};

export function endpoint() {
  const value = import.meta.env.PUBLIC_API_URL;
  if (value) return value.replace(/\/$/, '');
  if (typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname)) return 'http://localhost:8000';
  return '';
}

export async function api<T>(path: string, token?: string, body?: unknown, post = false) {
  const base = endpoint();
  if (!base) throw new Error('Remote alerts are unavailable on this deployment.');
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(base + path, {
    headers, method: post || body !== undefined ? 'POST' : 'GET',
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(typeof result.detail === 'string' ? result.detail : 'The server could not accept that request.');
  }
  return await response.json() as T;
}

export function reading(sequence: number, state: EngineState) {
  return { sequence, state: state.status, rate: state.rate, quality: state.quality, gap_s: state.gap, reason: state.reason };
}

export async function subscribePush(token: string, info: SessionInfo) {
  if (!info.vapid_public_key) throw new Error('Push delivery is unavailable on this server.');
  if (!('Notification' in window) || !navigator.serviceWorker || !('PushManager' in window)) {
    throw new Error('Open Nightshift as a Home Screen app on iPhone, or use a browser with Web Push.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were declined. Check this site’s browser permissions.');
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The offline app is still installing. Reload and try again.')), 7500)),
  ]);
  const subscription = await registration.pushManager.getSubscription() ??
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: info.vapid_public_key });
  const { endpoint: pushEndpoint, keys } = subscription.toJSON();
  await api('/sessions/' + info.session_id + '/contacts', token, { endpoint: pushEndpoint, keys });
  const channel = new MessageChannel();
  const stored = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Notification actions could not be saved on this phone. Try again.')), 3000);
    channel.port1.onmessage = (message) => {
      clearTimeout(timer);
      channel.port1.close();
      if (message.data === true) resolve();
      else reject(new Error('Notification actions could not be saved on this phone.'));
    };
  });
  registration.active?.postMessage({ type: 'push-binding', id: info.session_id, token, role: info.role, api: endpoint() }, [channel.port2]);
  await stored;
}

export async function watchStream(token: string, signal: AbortSignal, receive: (value: Snapshot) => void) {
  const base = endpoint();
  if (!base) throw new Error('Remote alerts are unavailable on this deployment.');
  const response = await fetch(base + '/watch/stream', { headers: { Authorization: 'Bearer ' + token }, signal });
  if (response.status === 403) throw new Error('This caretaker link is invalid or expired.');
  if (!response.ok || !response.body) throw new Error('Unable to connect to the monitoring phone.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value;
      if (pending.length > 262144) throw new Error('The server stream sent an invalid frame.');
      let newline: number;
      while ((newline = pending.indexOf('\n\n')) !== -1) {
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 2);
        if (line.startsWith('data: ')) receive(JSON.parse(line.slice(6)));
      }
    }
  } finally {
    reader.releaseLock();
  }
}
