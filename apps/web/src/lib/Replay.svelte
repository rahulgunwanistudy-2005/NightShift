<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { HZ, initialState } from '@nightshift/engine';
  import { FIXTURE_SECONDS, HOLD_START, ROLLOVER_START, makeFixture } from '@nightshift/engine/fixture';
  import { replay } from '@nightshift/engine/lab';
  import Trace from '#lib/Trace.svelte';
  import { stateLabel } from '#lib/presentation';

  let { featured = false }: { featured?: boolean } = $props();
  const fixture = makeFixture();
  const { states, report } = replay(fixture);
  let index = $state(untrack(() => (featured ? 87 : 44) * HZ));
  let running = $state(untrack(() => featured));
  let speed = $state(1);
  let frame = $derived(states[index] ?? initialState);
  let trace = $derived(states.slice(Math.max(0, index - 239), index + 1).map((state) => state.signal));
  const timestamp = (seconds: number) => Math.floor(seconds / 60).toString().padStart(2, '0') + ':' + (Math.floor(seconds) % 60).toString().padStart(2, '0');
  function seek(seconds: number) {
    index = Math.min(states.length - 1, Math.max(0, Math.round(seconds * HZ)));
  }
  onMount(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) running = false;
    const handle = setInterval(() => {
      if (!running) return;
      if (index >= states.length - 1) {
        if (featured) seek(87);
        else running = false;
        return;
      }
      index = Math.min(states.length - 1, index + speed);
    }, 50);
    return () => clearInterval(handle);
  });
</script>

<div class:featured-replay={featured}>
  <section class="instrument" aria-label="Synthetic replay">
    <div class="instrument-top">
      <span><i class="signal-dot"></i> Synthetic replay</span>
      <span>{timestamp(frame.time)} <span class="muted">/ {timestamp(FIXTURE_SECONDS)}</span></span>
    </div>
    <div class="reading-main">
      <div><span class="rate">{frame.rate === null ? '–' : Math.round(frame.rate)}</span><span class="unit"> breaths/min</span></div>
      <div class="gap"><span>Last detected breath</span><strong>{frame.gap === null ? '–' : frame.gap.toFixed(1) + ' s'}</strong></div>
    </div>
    <div class="trace trace-replay">
      <Trace values={trace} tone={frame.status} />
      <span class="trace-scale">12 s window</span>
    </div>
    <div class={'state-row ' + frame.status} role="status">
      <span class="status-light"></span>
      {stateLabel[frame.status]}
      {#if frame.reason === 'gap'}<span class="state-note">10 s gap rule</span>{/if}
      {#if frame.reason === 'rate'}<span class="state-note">Rate below 8/min</span>{/if}
    </div>
    <div class="replay-controls">
      <button class="button small" onclick={() => { if (index >= states.length - 1) seek(0); running = !running; }}>{running ? 'Pause' : 'Play'}</button>
      <button class="button text-button small" onclick={() => { seek(ROLLOVER_START - 2); running = true; }}>Rollover</button>
      <button class="button text-button small" onclick={() => { seek(HOLD_START - 3); running = true; }}>Breath hold</button>
      {#if !featured}<button class="button text-button small speed" aria-label={'Playback speed ' + speed + ' times'} onclick={() => speed = speed === 1 ? 2 : speed === 2 ? 4 : 1}>{speed}×</button>{/if}
    </div>
    {#if !featured}
      <div class="scrubber">
        <input aria-label="Position in signal recording" type="range" min="0" max={states.length - 1} value={index} oninput={(event) => { running = false; index = Number(event.currentTarget.value); }} />
        <div><span>00:00</span><span>{timestamp(ROLLOVER_START)} · rollover</span><span>{timestamp(HOLD_START)} · hold</span><span>{timestamp(FIXTURE_SECONDS)}</span></div>
      </div>
    {/if}
  </section>

  <section class="replay-results" class:replay-summary={featured} aria-label="Synthetic run results">
    {#if featured}<h3>Replay results</h3>{/if}
    <div><span>Hold detected</span><strong>{report.holdsCaught}/{report.holdCount}</strong></div>
    <div><span>Rollover alerts</span><strong>{report.rolloverReds}/{report.rolloverCount}</strong></div>
    <div><span>Delay past gap threshold</span><strong>{report.holdLatency?.toFixed(2) ?? '–'} s</strong></div>
  </section>
</div>
