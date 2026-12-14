<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '#lib/api';
  import { makeFixture, type Mark } from '@nightshift/engine/fixture';
  import { fromCsv, replay, toCsv } from '@nightshift/engine/lab';
  import { stateLabel } from '#lib/presentation';

  const synthetic = makeFixture();
  let dataset = $state('Synthetic rollover and hold');
  let result = $state(replay(synthetic).report);
  let error = $state('');
  let token = $state('');
  let observer = $state<'idle' | 'syncing' | 'ready'>('idle');
  let observerText = $state('');
  let skew = 0;
  onMount(() => { token = location.hash.slice(1); if (token) void sync(); });

  async function sync() {
    if (!token) return;
    observer = 'syncing';
    observerText = 'Measuring the connection with five round trips…';
    try {
      const runs: { offset: number; delay: number }[] = [];
      for (let i = 0; i < 5; i++) {
        const before = Date.now() / 1000;
        const { server_time } = await api<{ server_time: number }>('/lab/time', token);
        const after = Date.now() / 1000;
        runs.push({ offset: server_time - (before + after) / 2, delay: after - before });
      }
      const fastest = runs.sort((a, b) => a.delay - b.delay)[0];
      skew = fastest.offset;
      observer = 'ready';
      observerText = 'Observer paired · best round trip ' + Math.round(fastest.delay * 1000) + ' ms.';
    } catch (failure) {
      observer = 'idle';
      observerText = failure instanceof Error ? failure.message : 'Could not pair the observer.';
    }
  }

  async function tap(kind: Mark['kind']) {
    const observed_at = Date.now() / 1000 + skew;
    try { await api('/lab/marks', token, { kind, observed_at }); observerText = kind.replaceAll('_', ' ') + ' marked.'; }
    catch (failure) { observerText = failure instanceof Error ? failure.message : 'The tap could not be saved.'; }
  }

  async function open(file: File | undefined) {
    if (!file) return;
    try {
      if (file.size > 6_000_000) throw new Error('Choose a practice CSV under 6 MB.');
      const fixture = fromCsv(await file.text());
      dataset = file.name;
      result = replay(fixture).report;
      error = '';
    } catch (failure) { error = failure instanceof Error ? failure.message : 'Could not read that CSV.'; }
  }

  function example() {
    const url = URL.createObjectURL(new Blob([toCsv(synthetic)], { type: 'text/csv' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'synthetic-rollover-and-hold.csv'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const percentage = (value: number | null) => value === null ? '–' : (value * 100).toFixed(1) + '%';
</script>

<svelte:head><title>Signal lab | Nightshift</title></svelte:head>
<div class="shell page-content">
  <div class="page-heading">
    <p class="eyebrow">Signal lab</p><h1>Measure each run.</h1>
    <p class="lead">Compare engine peaks with observer taps, then inspect what happened during a movement, a pause, or a weak signal.</p>
  </div>
  {#if token}
    <section class="lab-section">
      <h2>Paired observer</h2>
      <p class="muted" role="status">{observerText}</p>
      <div class="controls">
        {#if observer === 'ready'}
          <button class="button primary" onclick={() => tap('breath')}>Breath</button>
          <button class="button" onclick={() => tap('hold_start')}>Hold start</button>
          <button class="button" onclick={() => tap('rollover')}>Rollover</button>
        {/if}
        <button class="button" onclick={sync} disabled={observer === 'syncing'}>Sync clock</button>
      </div>
    </section>
  {/if}
  <section class="lab-section">
    <h2>{dataset}</h2>
    <p class="muted">The sample report uses generated data. You can load an anonymized practice CSV from the monitor to calculate results in this browser.</p>
    <label class="field">Load a practice CSV <input class="file-field" type="file" accept=".csv,text/csv" onchange={(event) => open(event.currentTarget.files?.[0])} /></label>
    <button class="button" onclick={example}>Download synthetic CSV</button>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="lab-metrics">
      <div><span>Peak precision</span><strong>{percentage(result.precision)}</strong></div>
      <div><span>Peak recall</span><strong>{percentage(result.recall)}</strong></div>
      <div><span>Rate mean absolute error</span><strong>{result.rateMae?.toFixed(1) ?? '–'}</strong></div>
      <div><span>Holds detected</span><strong>{result.holdsCaught}/{result.holdCount}</strong></div>
      <div><span>Mean delay past 10 s mark</span><strong>{result.holdLatency?.toFixed(2) ?? '–'} s</strong></div>
      <div><span>Rollover alerts</span><strong>{result.rolloverReds}/{result.rolloverCount}</strong></div>
      <div><span>False red alerts per hour</span><strong>{result.falseRedsPerHour.toFixed(2)}</strong></div>
      <div><span>Amber time</span><strong>{result.amberPercent.toFixed(1)}%</strong></div>
      <div><span>Recording duration</span><strong>{Math.round(result.duration)} s</strong></div>
    </div>
  </section>
  <section class="rule-section" style="max-width: none">
    <h2>State transitions</h2>
    <div class="table-scroll"><table><thead><tr><th scope="col">Time</th><th scope="col">State</th><th scope="col">Rule</th></tr></thead><tbody>
      {#each result.timeline as event}
        <tr><td class="mono">{event.time.toFixed(2)} s</td><td>{stateLabel[event.status]}</td><td>{event.reason === 'gap' ? '10 s gap' : event.reason === 'rate' ? 'Below 8/min' : '–'}</td></tr>
      {/each}
    </tbody></table></div>
  </section>
</div>
