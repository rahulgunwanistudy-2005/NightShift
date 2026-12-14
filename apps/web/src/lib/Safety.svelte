<script lang="ts">
  import type { Emergency } from '#lib/api';
  let { emergency = '112', compact = false }: { emergency?: Emergency; compact?: boolean } = $props();
</script>

<aside class:safety-compact={compact} class="safety">
  <div><strong>Suspect an overdose? Call now.</strong>
    <span>Stay with the person. Keep supervising in person. Research prototype for adult practice sessions.</span></div>
  <div class="safety-actions">
    <a class="button danger-button" href={'tel:' + emergency}>Call {emergency}</a>
    <a class="quiet-link" href="/about/#amnesty">Emergency guidance</a>
  </div>
</aside>
