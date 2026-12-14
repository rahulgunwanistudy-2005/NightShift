<script lang="ts">
  import { onMount } from 'svelte';
  import { api, subscribePush, type SessionInfo } from '#lib/api';
  import Safety from '#lib/Safety.svelte';
  let session: SessionInfo | undefined = $state();
  let token = $state('');
  let message = $state('Opening invitation…');
  let pending = $state(false);
  let subscribed = $state(false);
  onMount(() => {
    token = window.location.hash.slice(1);
    if (!token) { message = 'Open the contact invitation from the monitoring phone.'; return; }
    void api<SessionInfo>('/session', token).then((result) => {
      if (result.role !== 'contact') { message = 'This is not a contact invitation.'; return; }
      session = result;
      message = result.vapid_public_key ? 'You can opt in to receive an alert if the caretaker does not acknowledge.' : 'Push credentials are unavailable on this server.';
    }).catch((error) => message = error.message);
  });
  async function enable() {
    if (!session) return;
    pending = true;
    try { await subscribePush(token, session); subscribed = true; message = 'Contact alerts enabled on this phone.'; }
    catch (error) { message = error instanceof Error ? error.message : 'Unable to enable contact alerts.'; }
    finally { pending = false; }
  }
</script>

<svelte:head><title>Contact invitation | Nightshift</title></svelte:head>
<div class="shell page-content"><div class="page-heading"><p class="eyebrow">Contact invitation</p><h1>{session?.label ?? 'Receive contact alerts.'}</h1><p class="lead" role="status">{message}</p></div>
{#if session?.mode === 'synthetic'}<p class="notice">Synthetic test. Any notification from this session is a test alert.</p>
{:else}<Safety emergency={session?.emergency ?? '112'} />{/if}
{#if session?.vapid_public_key}<button class="button primary" onclick={enable} disabled={subscribed || pending}>{subscribed ? 'Alerts enabled' : 'Enable contact alerts'}</button>{/if}
</div>
