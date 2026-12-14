import { readdir, readFile } from 'node:fs/promises';
import { fromCsv, replay } from '../packages/engine/src/lab.ts';

const directory = process.argv[2] ?? 'fixtures';
const files = (await readdir(directory)).filter((file) => file.endsWith('.csv'));
if (!files.length) throw new Error('No fixtures were found.');
const fixtures = await Promise.all(files.map(async (file) => fromCsv(await readFile(directory + '/' + file, 'utf8'))));
console.log('Fixtures: ' + files.join(', ') + '\n');
console.log('| Motion multiplier | Quality threshold | Peak threshold | Holds caught | Rollover reds | Mean amber |');
console.log('| ---: | ---: | ---: | ---: | ---: | ---: |');
for (const motionMultiplier of [4, 6, 8]) {
  for (const qualityThreshold of [0.25, 0.30, 0.35]) {
    for (const peakThreshold of [0.3, 0.4, 0.5]) {
      const reports = fixtures.map((fixture) => replay(fixture, { motionMultiplier, qualityThreshold, peakThreshold }).report);
      const holds = reports.reduce((sum, report) => sum + report.holdsCaught, 0);
      const totalHolds = reports.reduce((sum, report) => sum + report.holdCount, 0);
      const rolloverReds = reports.reduce((sum, report) => sum + report.rolloverReds, 0);
      const amber = reports.reduce((sum, report) => sum + report.amberPercent, 0) / reports.length;
      console.log('| ' + [motionMultiplier, qualityThreshold, peakThreshold, holds + '/' + totalHolds, rolloverReds, amber.toFixed(1) + '%'].join(' | ') + ' |');
    }
  }
}
