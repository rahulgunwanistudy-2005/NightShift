<script lang="ts">
  import Replay from '#lib/Replay.svelte';
</script>

<svelte:head><title>Nightshift | Breathing signal research</title></svelte:head>

<section class="hero" aria-labelledby="home-title">
  <div class="shell">
    <div class="hero-copy">
      <p class="research-label"><span class="signal-dot" aria-hidden="true"></span> Breathing signal research</p>
      <h1 id="home-title">When breathing<br class="hero-break" /> patterns change.</h1>
      <p class="lead">Use a phone to explore how breathing motion becomes a signal, and follow what happens when that signal changes.</p>
      <div class="hero-actions">
        <a class="button primary" href="/monitor/">Start a practice session <span aria-hidden="true">↗</span></a>
        <a class="button" href="#home-replay"><span class="play-icon" aria-hidden="true"></span> See the signal</a>
      </div>
    </div>

    <section class="replay-workspace" id="home-replay" aria-labelledby="workspace-title">
      <div class="workspace-header">
        <div>
          <h2 id="workspace-title">Breathing session</h2>
          <p>Explore a rollover and a pause on a generated signal.</p>
        </div>
        <a href="/demo/" class="button small">Open full replay <span aria-hidden="true">↗</span></a>
      </div>
      <Replay featured />
    </section>
  </div>
</section>

<section class="shell workflow" aria-labelledby="workflow-title">
  <figure class="workflow-photo">
    <img src="/phone-placement.webp" alt="An illustration of a phone placed on a mattress next to a resting adult" width="1120" height="840" loading="lazy" decoding="async" />
    <figcaption>Illustration of mattress placement</figcaption>
  </figure>
  <div class="workflow-copy">
    <h2 id="workflow-title">One phone senses.<br /> Another can follow.</h2>
    <ol class="workflow-steps">
      <li><h3>Choose a sensor</h3><p>Use phone sonar or mattress motion during supervised adult practice.</p></li>
      <li><h3>Read the signal</h3><p>See when the trace is clear, when movement obscures it, or when a threshold is crossed.</p></li>
      <li><h3>Pair a caretaker</h3><p>Share a private link so a second phone can view the same state and acknowledge an alert.</p></li>
    </ol>
    <a class="workflow-link" href="/lab/">Inspect the lab results <span aria-hidden="true">↗</span></a>
  </div>
</section>

<aside class="shell home-safety" aria-labelledby="home-safety-title">
  <div>
    <h2 id="home-safety-title">For supervised practice</h2>
    <p>Nightshift is a research prototype. If you suspect an overdose, call emergency services immediately and stay with the person.</p>
  </div>
  <a href="/about/#emergency" class="button danger-button">Emergency guidance</a>
</aside>
