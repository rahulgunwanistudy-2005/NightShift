<script lang="ts">
  import Replay from '#lib/Replay.svelte';
</script>

<svelte:head><title>Nightshift | Breathing signal research</title></svelte:head>

<div class="shell landing">
  <section class="hero">
    <div class="hero-copy">
      <p class="eyebrow"><span class="signal-dot"></span> Breathing signal research</p>
      <h1>When the breathing pattern changes.</h1>
      <p class="lead">Nightshift turns a phone into an experimental breathing signal monitor. Watch the trace, see the thresholds, and follow what happens when the signal drops.</p>
      <div class="hero-actions">
        <a class="button primary" href="/monitor/">Start a practice session <span aria-hidden="true">↗</span></a>
        <a class="button text-button" href="/demo/">Open the replay</a>
      </div>
      <a class="emergency-link" href="/about/#emergency"><span class="signal-dot"></span> Suspect an overdose? Get help now.</a>
    </div>
    <Replay featured />
  </section>

  <section class="steps" aria-label="How Nightshift works">
    <div><span class="section-label">Sense</span><h2>Two ways to read motion</h2><p>Phone sonar picks up reflections. A phone on the mattress measures vibration. Signal processing stays on the device.</p></div>
    <div><span class="section-label">Interpret</span><h2>Two breathing thresholds</h2><p>The replay demonstrates a 10-second gap and a rate below 8 breaths per minute, two warning signs listed by NIAAA.</p><a href="/about/#sources">Read the sources ↗</a></div>
    <div><span class="section-label">Alert</span><h2>A separate phone can watch</h2><p>A paired caretaker can see the state, acknowledge an alert, and see when the monitor stops sending readings.</p><a href="/lab/">Inspect the measurements ↗</a></div>
  </section>
</div>
