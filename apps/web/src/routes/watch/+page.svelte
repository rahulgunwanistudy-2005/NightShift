<script lang="ts">
  import { onMount } from 'svelte';
  import { api, subscribePush, watchStream, type SessionInfo, type Snapshot } from '#lib/api';
  import { stateDetail, stateLabel, timelineLabel } from '#lib/presentation';
  import Safety from '#lib/Safety.svelte';

  let token = $state('');
  let config: SessionInfo | undefined = $state();
  let snapshot: Snapshot | undefined = $state();
  let status = $state('Opening caretaker link…');
  let online = $state(false);
  let feedback = $state('');
  let busy = $state(false);
  let linkedPush = $state(false);
  let timeSinceFrame = 0;
  let failed = $state(false);
  let synthetic = $derived(config?.mode === 'synthetic');

  onMount(() => {
    token = window.location.hash.slice(1);
    if (!token) { status = 'Open the link from the monitoring phone.'; return; }
    const controller = new AbortController();
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    const check = setInterval(() => {
      if (timeSinceFrame && Date.now() - timeSinceFrame > 6500) {
        online = false;
        status = synthetic ? 'Test connection interrupted.' : 'Connection interrupted. Check in person.';
      }
    }, 1500);
    async function connect() {
      try {
        if (!config) config = await api<SessionInfo>('/session', token);
        await watchStream(token, controller.signal, (value) => {
          snapshot = value;
          online = !value.offline && !value.ended_at;
          timeSinceFrame = Date.now();
          status = value.ended_at ? 'Session ended.' : value.offline ? (synthetic ? 'Test monitor disconnected.' : 'Monitoring phone disconnected. Check in person.') :
            value.started_at ? 'Connected to monitoring phone' : 'Waiting for the first reading.';
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        online = false;
        status = error instanceof Error ? error.message : 'Connection interrupted. Check in person.';
        if (status.includes('Invalid') || status.includes('expired') || status.includes('unavailable on this deployment')) failed = true;
      }
      if (!controller.signal.aborted && !snapshot?.ended_at && !failed) reconnect = setTimeout(() => void connect(), 1800);
    }
    void connect();
    return () => { controller.abort(); clearTimeout(reconnect); clearInterval(check); };
  });

  async function notifications() {
    if (!config) return;
    busy = true;
    try {
      await subscribePush(token, config);
      linkedPush = true;
      feedback = 'Notifications enabled on this device.';
    } catch (error) {
      feedback = error instanceof Error ? error.message : 'Notifications could not be enabled.';
    } finally { busy = false; }
  }

  async function acknowledge() {
    busy = true;
    try {
      await api('/ack', token, undefined, true);
      feedback = synthetic ? 'Test alert acknowledged.' : 'Acknowledged. You’re with the tester.';
    } catch (error) { feedback = error instanceof Error ? error.message : 'Acknowledgment could not be sent.'; }
    finally { busy = false; }
  }

  let displayState = $derived(online && snapshot ? snapshot.state : 'amber');
</script>

<svelte:head><title>Caretaker view | Nightshift</title></svelte:head>
<div class="shell page-content">
  <div class="page-heading">
    <p class="eyebrow">Caretaker view</p>
    <h1>{config?.label ?? 'Follow a practice session.'}</h1>
    <p class="lead" role="status">{status}</p>
  </div>
  {#if synthetic}<p class="notice">Synthetic test. The signal and alerts are part of a practice exercise.</p>
  {:else}<Safety emergency={config?.emergency ?? '112'} />{/if}
  {#if config}
    <section class="instrument">
      <div class="instrument-top"><span><i class="signal-dot"></i> {online ? 'Live state' : 'Waiting for readings'}</span><span>{snapshot?.mode ?? 'Nightshift'}</span></div>
      <div class="reading-main">
        <div><span class="rate">{online && snapshot?.rate != null ? Math.round(snapshot.rate) : '–'}</span><span class="unit"> breaths/min</span></div>
        <div class="gap"><span>Last detected breath</span><strong>{online && snapshot?.gap_s != null ? snapshot.gap_s.toFixed(1) + ' s' : '–'}</strong></div>
      </div>
      <div class={'state-row ' + displayState} role="status"><span class="status-light"></span>{stateLabel[displayState]}</div>
    </section>
    {#if !synthetic}<p class="muted" style="margin-top: 12px">{stateDetail[displayState]}</p>{/if}
    <div class="controls">
      <button class="button primary" disabled={busy || Boolean(snapshot?.ended_at) || synthetic && snapshot?.state !== 'red'} onclick={acknowledge}>{synthetic ? 'Acknowledge test alert' : 'I’m with them'}</button>
      <button class="button" disabled={busy || linkedPush || !config.vapid_public_key} onclick={notifications}>{linkedPush ? 'Notifications enabled' : 'Enable phone notifications'}</button>
    </div>
    {#if !config.vapid_public_key}<p class="muted">Push credentials are unavailable on this server.</p>{/if}
    {#if feedback}<p class="notice" role="status">{feedback}</p>{/if}
    <section class="rule-section">
      <h2>Session timeline</h2>
      {#if snapshot?.events?.length}
        <div class="table-scroll"><table><thead><tr><th scope="col">Time</th><th scope="col">Event</th></tr></thead><tbody>
          {#each snapshot.events as event}
            <tr><td class="mono">{new Date(event.ts * 1000).toLocaleTimeString()}</td><td>{timelineLabel[event.kind] ?? event.kind}{#if event.kind === 'push_result'} · {event.payload.delivery}{/if}</td></tr>
          {/each}
        </tbody></table></div>
      {:else}<p>Alerts and acknowledgments appear here as they happen.</p>{/if}
    </section>
  {/if}
</div>
