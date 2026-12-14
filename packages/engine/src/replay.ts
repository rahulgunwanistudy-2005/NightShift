import { readFile } from 'node:fs/promises';
import { fromCsv, replay, toCsv } from './lab.ts';
import { makeFixture } from './fixture.ts';

const [source, format] = process.argv.slice(2);
if (!source) throw new Error('Usage: npm run replay -- <fixture.csv|--synthetic> [--csv|--states]');
const fixture = source === '--synthetic' ? makeFixture() : fromCsv(await readFile(source, 'utf8'));
if (format === '--csv') process.stdout.write(toCsv(fixture));
else {
  const result = replay(fixture);
  console.log(JSON.stringify(format === '--states' ? result.states : result.report, null, 2));
}
