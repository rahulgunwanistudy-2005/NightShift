<script lang="ts">
  import Replay from '#lib/Replay.svelte';
</script>

<svelte:head><title>Replay | Nightshift</title></svelte:head>
<div class="shell page-content">
  <div class="page-heading">
    <p class="eyebrow">Signal replay</p>
    <h1>A rollover. Then a pause.</h1>
    <p class="lead">Run a labeled synthetic signal through the same engine used for live sensing. Select an event or scrub the trace to see each decision. This replay runs entirely on this device.</p>
  </div>
  <Replay />
  <div class="page-actions"><a class="button" href="/lab/">Inspect the lab report <span aria-hidden="true">↗</span></a><a class="button text-button" href="/monitor/">Start a practice session</a></div>
</div>
