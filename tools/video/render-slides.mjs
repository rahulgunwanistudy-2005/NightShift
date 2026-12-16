// render-slides.mjs - each slide in slides.html as a 1920x1080 PNG, and the 1200x800 thumbnail.
// Usage: node render-slides.mjs [output folder]
import { mkdirSync } from 'node:fs';
import { launch } from './chrome.mjs';

const out = process.argv[2] ?? new URL('../../build/video/slides', import.meta.url).pathname;
const ids = ['title', 'signs', 'how', 'tested', 'open', 'end', 'thumb'];
const slides = new URL('slides.html', import.meta.url).href;

mkdirSync(out, { recursive: true });
const browser = await launch();
for (const id of ids) {
  const page = await browser.newPage({ viewport: id === 'thumb' ? { width: 1200, height: 800 } : { width: 1920, height: 1080 } });
  await page.goto(`${slides}#${id}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}/${id}.png` });
  await page.close();
  console.log(`${out}/${id}.png`);
}
await browser.close();
