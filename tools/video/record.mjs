// record.mjs - film one uncut take of the real app: the replay, then a paired monitor and caretaker.
// Needs the production build served by vite preview on :4173 and the API it was built for
// (see README.md). Usage: node record.mjs [output folder]
// Every control is operated in the app itself; the signal is the app's own synthetic fixture and the
// alerts go through the real API. Writes frames/*.jpg, frames.json (each frame's time) and
// marks.json (when each step ran, and what the app showed). Times are seconds from the first frame.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { launch } from './chrome.mjs';

const out = process.argv[2] ?? new URL('../../build/video/live', import.meta.url).pathname;
const web = process.env.WEB ?? 'http://localhost:4173';
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

rmSync(`${out}/frames`, { recursive: true, force: true });
mkdirSync(`${out}/frames`, { recursive: true });

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
const page = await context.newPage();
await page.goto(new URL('stage.html', import.meta.url).href);
await page.evaluate(() => document.fonts.ready);

const frameOf = async (id) => (await page.$(`#${id}-frame`)).contentFrame();
const pane = (id) => page.frameLocator(`#${id}-frame`);
async function open(id, url) {
  await page.evaluate(([id, url]) => { document.getElementById(`${id}-frame`).src = url; }, [id, url]);
  await sleep(0.3);
  const frame = await frameOf(id);
  await frame.waitForLoadState('load');
  await frame.evaluate(() => document.fonts.ready);
  return frame;
}
// Scroll a window so the element's top sits `offset` CSS pixels below the window's top.
async function scrollTo(id, selector, offset = 12, smooth = true) {
  const frame = await frameOf(id);
  await frame.evaluate(([selector, offset, smooth]) => {
    const top = document.querySelector(selector).getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top, behavior: smooth ? 'smooth' : 'instant' });
  }, [selector, offset, smooth]);
  await sleep(smooth ? 0.9 : 0.1);
}
// Move the visible pointer to the control, then click it. The windows are scaled up for the video,
// which defeats Playwright's hit test, so the click is dispatched on the control itself.
async function click(id, locator) {
  await locator.waitFor();
  const box = await locator.boundingBox();
  await page.evaluate(([id, x, y]) => window.stagePoint(id, x, y), [id, box.x + box.width / 2, box.y + box.height / 2]);
  await locator.dispatchEvent('click');
}

// Load both windows before filming starts.
await page.evaluate(() => window.stageLayout('single'));
await open('a', `${web}/demo/`);
await scrollTo('a', '.instrument', 14, false);

const frames = [];
let first;
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  first ??= metadata.timestamp;
  const file = `${String(frames.length).padStart(6, '0')}.jpg`;
  writeFileSync(`${out}/frames/${file}`, Buffer.from(data, 'base64'));
  frames.push({ file, t: metadata.timestamp - first });
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080 });
while (first === undefined) await sleep(0.05);
const now = () => Date.now() / 1000 - first;
const marks = [];
const mark = (id, note = '') => { const m = { id, at: now(), note }; marks.push(m); console.log(`${id} at ${m.at.toFixed(1)} s ${note}`); return m; };
const seen = async (locator, id, timeout = 30_000) => { await locator.waitFor({ timeout }); mark(id); };

try {
  await sleep(1);
  const replay = pane('a');

  mark('replay');
  await click('a', replay.getByRole('button', { name: 'Play', exact: true }));
  await sleep(9);

  mark('rollover');
  await click('a', replay.getByRole('button', { name: 'Rollover', exact: true }));
  await seen(replay.getByText('Movement detected'), 'moving');
  await sleep(9);

  mark('hold');
  await click('a', replay.getByRole('button', { name: 'Breath hold', exact: true }));
  await seen(replay.getByText('Threshold crossed'), 'red', 25_000);
  await sleep(4);
  await click('a', replay.getByRole('button', { name: 'Pause', exact: true }));
  await sleep(1.5);

  // Two phones: the monitor sets up a synthetic test and pairs the caretaker.
  await page.evaluate(() => window.stageHidePointer());
  const monitorFrame = await open('a', `${web}/monitor/`);
  await monitorFrame.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 8000 }).catch(() => {});
  await scrollTo('a', '.setup', 14, false);
  await page.evaluate(() => { window.stageLayout('pair'); window.stageNote('a', 'synthetic test'); window.stageNote('b', 'not paired yet'); });
  mark('pair');
  const monitor = pane('a');
  await sleep(1.5);
  await click('a', monitor.getByRole('button', { name: 'Synthetic test', exact: true }));
  await sleep(0.8);
  await click('a', monitor.getByRole('checkbox', { name: 'Pair a caretaker phone' }));
  await sleep(0.6);
  await click('a', monitor.getByRole('checkbox', { name: 'Anyone receiving a test alert expects it.' }));
  await sleep(0.6);
  await click('a', monitor.getByRole('button', { name: 'Set up synthetic test' }));
  const link = monitor.getByRole('link', { name: 'Open caretaker link' });
  await link.waitFor();
  const watchUrl = await link.getAttribute('href');
  await scrollTo('a', '.monitor-stage', 14);
  // The link opens in the right-hand window instead of a new tab: point at it, then load its address there.
  const box = await link.boundingBox();
  await page.evaluate(([x, y]) => window.stagePoint('a', x, y), [box.x + box.width / 2, box.y + box.height / 2]);
  await open('b', watchUrl);
  await page.evaluate(() => window.stageNote('b', 'opened from the private link'));
  const caretaker = pane('b');
  await seen(caretaker.getByText('Connected to monitoring phone'), 'connected', 15_000);
  await scrollTo('b', '.notice', 14);
  await sleep(3);

  mark('gap');
  await click('a', monitor.getByRole('button', { name: 'Run gap test' }));
  await seen(monitor.getByText('Threshold crossed', { exact: true }), 'monitor-red', 25_000);
  await seen(caretaker.getByText('Threshold crossed', { exact: true }).first(), 'caretaker-red', 10_000);
  await seen(caretaker.getByRole('cell', { name: 'Caretaker alert queued' }), 'queued', 10_000);
  await sleep(6);

  mark('ack');
  await click('b', caretaker.getByRole('button', { name: 'Acknowledge test alert' }));
  await seen(caretaker.getByRole('cell', { name: 'Caretaker acknowledged' }), 'acked', 10_000);
  await sleep(1.5);
  await scrollTo('b', '.instrument', 14); // room for the timeline's new rows above the captions
  await sleep(5);

  // The monitor's tab goes away without stopping the session.
  mark('offline');
  await page.evaluate(() => window.stageHidePointer());
  await page.evaluate(() => { document.getElementById('a-frame').src = 'about:blank'; window.stageClosed(true); window.stageNote('a', 'no readings'); });
  // The caretaker still gets the server's snapshots; the server's watchdog notices the silence.
  await seen(caretaker.getByText('Test monitor disconnected.'), 'disconnected', 60_000);
  await seen(caretaker.getByRole('cell', { name: 'Monitor connection lost' }), 'lost', 10_000);
  await sleep(9);
  mark('end');
} finally {
  await cdp.send('Page.stopScreencast').catch(() => {});
  await browser.close();
  writeFileSync(`${out}/frames.json`, JSON.stringify(frames));
  writeFileSync(`${out}/marks.json`, JSON.stringify(marks, null, 1));
  console.log(`${frames.length} frames over ${frames.at(-1)?.t.toFixed(1)} s`);
}
