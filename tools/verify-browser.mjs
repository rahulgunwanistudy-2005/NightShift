import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const web = 'http://localhost:4173';
const api = 'http://localhost:8000';
const app = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

async function ready(url) {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {
      // The development server may still be binding its port.
    }
    await delay(200);
  }
  throw new Error(`Server did not become ready at ${url}`);
}

const children = [
  spawn('python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log'], {
    cwd: app('apps/api'), stdio: 'inherit', env: { ...process.env, DATABASE_URL: 'sqlite:///:memory:', WEB_ORIGIN: web },
  }),
  spawn(process.execPath, [app('node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    cwd: app('apps/web'), stdio: 'inherit',
  }),
];

let browser;
try {
  await Promise.all([ready(`${api}/healthz`), ready(web)]);
  browser = await chromium.launch({ args: ['--mute-audio'] });
  const monitor = await browser.newPage();
  const watcher = await browser.newPage();

  await monitor.goto(`${web}/monitor/`);
  await monitor.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await monitor.getByRole('button', { name: 'Synthetic test', exact: true }).click();
  await monitor.getByRole('checkbox', { name: 'Pair a caretaker phone' }).check();
  await monitor.getByRole('checkbox', { name: 'Anyone receiving a test alert expects it.' }).check();
  await monitor.getByRole('button', { name: 'Set up synthetic test' }).click();
  const link = monitor.getByRole('link', { name: 'Open caretaker link' });
  await link.waitFor();
  const watchUrl = await link.getAttribute('href');
  assert(watchUrl?.startsWith(`${web}/watch/#`));
  await watcher.goto(watchUrl);
  await watcher.getByText('Synthetic test. The signal and alerts are part of a practice exercise.').waitFor();
  await watcher.getByText('Connected to monitoring phone').waitFor();

  await monitor.getByRole('button', { name: 'Run gap test' }).click();
  await monitor.getByText('Threshold crossed', { exact: true }).waitFor({ timeout: 20_000 });
  await watcher.getByText('Threshold crossed', { exact: true }).first().waitFor({ timeout: 7000 });
  await watcher.getByRole('cell', { name: 'Caretaker alert queued' }).waitFor();
  await watcher.getByRole('button', { name: 'Acknowledge test alert' }).click();
  await watcher.getByText('Test alert acknowledged.', { exact: true }).waitFor();
  assert.equal(await watcher.getByRole('link', { name: /call 112/i }).count(), 0);
  await monitor.getByRole('button', { name: 'Stop monitoring' }).click();
  await watcher.getByText('Session ended.', { exact: true }).waitFor();
  console.log('Browser check passed: PWA installation, synthetic gap, caretaker stream, acknowledgment and session end.');
} finally {
  try {
    await browser?.close();
  } finally {
    for (const child of children) child.kill();
  }
}
