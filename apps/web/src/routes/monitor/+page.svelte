<script lang="ts">
  import { onMount } from 'svelte';
  import { HZ, initialState, type EngineState } from '@nightshift/engine';
  import { HOLD_START, makeFixture, type Mark } from '@nightshift/engine/fixture';
  import { analyze, replay, toCsv } from '@nightshift/engine/lab';
  import { api, endpoint, reading, type Emergency, type Pair, type SessionMode, type TimelineEvent } from '#lib/api';
  import { Alarm } from '#lib/audio/alarm';
  import { mattressSensor } from '#lib/sensors/motion';
  import { sonarSensor } from '#lib/sensors/sonar';
  import { stateDetail, stateLabel } from '#lib/presentation';
  import Safety from '#lib/Safety.svelte';
  import Trace from '#lib/Trace.svelte';

  let mode: SessionMode = $state('sonar');
  let label = $state('');
  let emergency: Emergency = $state('112');
  let shared = $state(false);
  let consent = $state(false);
  let frequency = $state(19000);
  let pair: Pair | undefined = $state();
  let webOrigin = $state('');
  let location: { lat: number; lon: number } | undefined = $state();
  let pending = $state(false);
  let active = $state(false);
  let dim = $state(false);
  let remote = $state('Local-only session');
  let notice = $state('');
  let locationNotice = $state('');
  let error = $state('');
  let frame = $state<EngineState>({ ...initialState });
  let trace: number[] = $state([]);
  let sensorClock = 0;
  let lastReceive = 0;
  let sequence = 0;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let dimTimer: ReturnType<typeof setTimeout> | undefined;
  let worker: Worker | undefined;
  let sensorStop: (() => void) | undefined;
  let audio: AudioContext | undefined;
  let alarm: Alarm | undefined;
  let wakeLock: WakeLockSentinel | undefined;
  let mutedUntil = 0;
  let sharedUp = $state(false);
  let lastRed = false;
  let heartbeatInFlight = false;
  let generation = 0;
  let sensorInterrupted = false;
  let labRecording = $state(false);
  let recordingSize = $state(0);
  let fixtureStarted = $state(false);
  let fixtureFinished = $state(false);
  let capture: EngineState[] = [];
  let observerMarks: Mark[] = [];
  let labStartedAt = 0;
  let previousPair: Pair | undefined;
  let serverOffset = 0;

  const modes = [
    { id: 'sonar' as const, name: 'Sonar', guide: 'Place the phone on a steady surface near chest level, about 30–60 cm away. Point its speaker and microphone toward the tester. Use a quiet room.' },
    { id: 'mattress' as const, name: 'Mattress', guide: 'Place the phone flat on the same mattress near the tester’s shoulder, outside any bedding. Keep cables from tugging on the phone.' },
    { id: 'synthetic' as const, name: 'Synthetic test', guide: 'Run a generated signal through the alarm and pairing flow. It uses no phone sensor or location. Pair only devices whose owners expect a test alert.' },
  ];

  async function requestWake() {
    if (active && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      try { wakeLock = await navigator.wakeLock.request('screen'); }
      catch { notice = 'Keep this tab in the foreground and your screen awake during practice.'; }
    }
  }

  function undim() {
    dim = false;
    clearTimeout(dimTimer);
    if (active) dimTimer = setTimeout(() => dim = true, 30_000);
  }

  function shareLocation() {
    locationNotice = 'Reading location…';
    if (!navigator.geolocation) { locationNotice = 'Location access is unavailable.'; return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      location = { lat: coords.latitude, lon: coords.longitude };
      locationNotice = 'Location added for contact alerts.';
    }, () => locationNotice = 'Location was unavailable. You can still start.', { timeout: 5000 });
  }

  async function heartbeat() {
    const session = pair;
    if (!session || !active || heartbeatInFlight) return;
    if (!navigator.onLine || performance.now() - lastReceive >= 2500 || document.hidden) {
      sharedUp = false;
      remote = 'Remote alerts paused · monitor readings unavailable.';
      return;
    }
    const currentRun = generation;
    heartbeatInFlight = true;
    const before = Date.now() / 1000;
    try {
      const result = await api<{ server_time: number }>('/heartbeat', session.tokens.monitor, reading(++sequence, frame));
      if (generation !== currentRun) return;
      const after = Date.now() / 1000;
      serverOffset = result.server_time - (before + after) / 2;
      sharedUp = true;
      remote = session.push_ready ? 'Remote session connected' : 'Live view connected · push unavailable on this server.';
    } catch {
      if (generation !== currentRun) return;
      sharedUp = false;
      remote = mode === 'synthetic' ? 'Offline · remote test alerts paused.' : 'Offline · remote alerts paused. Local sensing continues in this tab.';
    } finally {
      if (generation === currentRun) heartbeatInFlight = false;
    }
  }

  function stopSensors() {
    generation++;
    active = false;
    clearInterval(heartbeatTimer);
    clearInterval(watchdog);
    clearTimeout(dimTimer);
    dim = false;
    sensorStop?.();
    sensorStop = undefined;
    worker?.terminate();
    worker = undefined;
    alarm?.stop();
    alarm = undefined;
    void audio?.close().catch(() => {});
    audio = undefined;
    void wakeLock?.release().catch(() => {});
    wakeLock = undefined;
    labRecording = false;
    heartbeatInFlight = false;
  }

  function disconnectSensor() {
    if (sensorInterrupted) return;
    if (labRecording) {
      labRecording = false;
      notice = 'Recording stopped at the sensor interruption. The captured segment is available.';
    }
    sensorInterrupted = true;
    frame = { ...frame, status: 'amber', reason: null, gap: null, rate: null, quality: 0 };
    sharedUp = false;
    remote = pair ? 'Remote alerts paused · waiting for sensor readings.' : 'Waiting for sensor readings.';
    worker?.postMessage({ mode });
  }

  function receiveFrame(next: EngineState, sourceAt = performance.now()) {
    sensorInterrupted = false;
    sensorClock = sourceAt;
    const isRed = next.status === 'red';
    frame = next;
    trace = [...trace.slice(-239), next.signal];
    if (labRecording) {
      capture.push({ ...next, time: (capture.length) / 20, peakTime: next.peak ? (capture.length - 1) / 20 : null });
      recordingSize = capture.length;
      if (capture.length >= 18_000) {
        labRecording = false;
        notice = 'The 15-minute recording is ready to export.';
      }
    }
    if (isRed && performance.now() >= mutedUntil) alarm?.start();
    else if (!isRed) alarm?.stop();
    if (isRed !== lastRed && pair && sharedUp) {
      const kind = isRed ? 'red_enter' : 'red_exit';
      const currentRun = generation;
      void api('/events', pair.tokens.monitor, { ...reading(++sequence, next), kind })
        .catch(() => { if (generation === currentRun) sharedUp = false; });
    }
    lastRed = isRed;
  }

  function startFixture() {
    const { states } = replay(makeFixture());
    let index = (HOLD_START - 3) * HZ;
    trace = states.slice(index - 239, index).map((reading) => reading.signal);
    receiveFrame(states[index]);
    const timer = setInterval(() => {
      if (document.hidden) return;
      lastReceive = performance.now();
      if (fixtureStarted && !fixtureFinished) {
        index++;
        receiveFrame(states[index]);
        fixtureFinished = index === states.length - 1;
      } else if (sensorInterrupted) {
        receiveFrame(states[index]);
      }
    }, 1000 / HZ);
    return () => clearInterval(timer);
  }

  async function start() {
    if (!consent || active || pending) return;
    pending = true;
    const currentRun = ++generation;
    pair = undefined;
    previousPair = undefined;
    notice = error = '';
    sensorInterrupted = false;
    mutedUntil = sequence = sensorClock = 0;
    fixtureStarted = fixtureFinished = false;
    recordingSize = 0;
    capture = [];
    observerMarks = [];
    sharedUp = lastRed = false;
    frame = { ...initialState };
    trace = [];
    remote = shared ? 'Connecting remote session…' : 'Local-only session';
    try {
      if (typeof AudioContext === 'undefined') throw new Error('Use a browser with Web Audio support.');
      audio = new AudioContext();
      const audioReady = audio.resume();
      alarm = new Alarm(audio);
      lastReceive = performance.now();
      let stop: () => void;
      if (mode === 'synthetic') {
        stop = startFixture();
      } else {
        worker = new Worker(new URL('../../lib/engine.worker.ts', import.meta.url), { type: 'module' });
        worker.postMessage({ mode });
        worker.onmessage = (message: MessageEvent<{ state?: EngineState; interrupted?: boolean; sourceAt?: number }>) => {
          if (message.data.interrupted) { disconnectSensor(); return; }
          if (message.data.state) receiveFrame(message.data.state, message.data.sourceAt);
        };
        const onSample = (values: number[], at: number) => {
          lastReceive = performance.now();
          worker?.postMessage({ values, at });
        };
        stop = await (mode === 'mattress' ? mattressSensor(onSample) : sonarSensor(audio, frequency, onSample));
      }
      if (generation !== currentRun) { stop(); return; }
      sensorStop = stop;
      await audioReady;
      active = true;
      pending = false;
      undim();
      void requestWake();
      watchdog = setInterval(() => {
        if (performance.now() - lastReceive >= 2500 || document.hidden) disconnectSensor();
      }, 500);
      if (shared) {
        try {
          const sessionLabel = label.trim() || (mode === 'synthetic' ? 'Synthetic test' : 'Practice session');
          const nextPair = await api<Pair>('/sessions', undefined, { label: sessionLabel, mode, emergency, ...(mode === 'synthetic' ? {} : location) });
          if (generation !== currentRun) {
            void api('/sessions/' + nextPair.id + '/end', nextPair.tokens.monitor, undefined, true).catch(() => {});
            return;
          }
          pair = nextPair;
          heartbeatTimer = setInterval(() => void heartbeat(), 5000);
          void heartbeat();
        } catch {
          if (generation === currentRun) remote = 'Remote session could not connect. This session is running locally.';
        }
      }
    } catch (failure) {
      if (generation !== currentRun) return;
      stopSensors();
      error = failure instanceof Error ? failure.message : 'Sensor access could not start.';
    } finally {
      if (generation === currentRun || !active) pending = false;
    }
  }

  async function finish() {
    const session = pair;
    previousPair = pair;
    stopSensors();
    pair = undefined;
    if (session) {
      try { await api('/sessions/' + session.id + '/end', session.tokens.monitor, undefined, true); }
      catch { notice = 'The monitor stopped locally. The remote session may still show a disconnect alert.'; }
    }
  }

  async function acknowledge() {
    alarm?.stop();
    mutedUntil = performance.now() + 60_000;
    notice = 'Local siren muted for 60 seconds.';
    if (!pair) return;
    try {
      await api('/ack', pair.tokens.monitor, undefined, true);
      notice = 'Acknowledged on both phones. Local siren muted for 60 seconds.';
    } catch { notice = 'Local siren muted. The server could not confirm the acknowledgment.'; }
  }

  function link(route: string, token: string) {
    return webOrigin + '/' + route + '/#' + token;
  }

  async function copy(route: string, token: string) {
    try {
      await navigator.clipboard.writeText(link(route, token));
      notice = 'Pairing link copied.';
    } catch { notice = 'Select the pairing link and copy it from the address bar.'; }
  }

  function startRecording() {
    capture = [];
    observerMarks = [];
    recordingSize = 0;
    labStartedAt = (performance.timeOrigin + sensorClock) / 1000 + serverOffset;
    labRecording = true;
    notice = 'Recording projected signal locally.';
  }

  function mark(kind: Mark['kind']) {
    if (!labRecording) return;
    observerMarks.push({ kind, time: recordingSize / 20 });
    notice = kind.replaceAll('_', ' ') + ' marked.';
  }

  async function exportLab() {
    if (!capture.length) return;
    const session = pair ?? previousPair;
    let marks = [...observerMarks];
    if (session) {
      try {
        const report = await api<{ events: TimelineEvent[] }>('/sessions/' + session.id + '/report', session.tokens.monitor);
        const remoteMarks = report.events.flatMap((item) => {
          const time = item.ts - labStartedAt;
          const kind = item.kind.slice(4);
          if (!item.kind.startsWith('lab_') || time < 0 || time > capture.length / 20 ||
            !(kind === 'breath' || kind === 'hold_start' || kind === 'rollover')) return [];
          return [{ kind, time }] as Mark[];
        });
        marks = [...marks, ...remoteMarks];
        const { timeline: _timeline, ...metrics } = analyze(capture, marks, capture.length / 20);
        await api('/lab/report', session.tokens.monitor, metrics);
      } catch { notice = 'Remote marks were unavailable or the report could not be stored.'; }
    }
    const result = toCsv({ samples: capture.map((state) => state.sample), marks });
    const url = URL.createObjectURL(new Blob([result], { type: 'text/csv' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'nightshift-practice.csv';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  onMount(() => {
    webOrigin = window.location.origin;
    function visibility() {
      if (!active) return;
      if (document.hidden) disconnectSensor();
      else { void requestWake(); void heartbeat(); undim(); }
    }
    window.addEventListener('online', heartbeat);
    window.addEventListener('offline', heartbeat);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      const session = pair;
      stopSensors();
      if (session) void api('/sessions/' + session.id + '/end', session.tokens.monitor, undefined, true).catch(() => {});
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', heartbeat);
      window.removeEventListener('offline', heartbeat);
    };
  });
</script>

<svelte:window onpointerdown={undim} onkeydown={undim} />
<svelte:head><title>Practice monitor | Nightshift</title></svelte:head>
<div class="shell page-content">
  {#if !active}
    <div class="page-heading">
      <p class="eyebrow">Practice monitor</p>
      <h1>Set up your phone.</h1>
      <p class="lead">Use a consenting sober adult and keep someone in the room. Infants are outside the scope of this prototype.</p>
    </div>
    <Safety {emergency} />
    <section class="setup" aria-label="Session setup">
      <div class="field-row">
        <label class="field">Session label <input bind:value={label} maxlength="60" placeholder="Practice session" /></label>
        <label class="field">Emergency number
          <select bind:value={emergency}><option value="112">India · 112</option><option value="911">United States · 911</option></select>
        </label>
      </div>
      <fieldset>
        <legend>Sensor</legend>
        <div class="radio-options">
          {#each modes as choice}
            <button class="button" type="button" aria-pressed={mode === choice.id} onclick={() => { if (mode !== choice.id) consent = false; mode = choice.id; }}>{choice.name}</button>
          {/each}
        </div>
      </fieldset>
      {#if mode !== 'synthetic'}<div class="placement-picture" class:bed-phone={mode === 'mattress'} role="img"
        aria-label={mode === 'sonar' ? 'Phone on a separate table at chest level' : 'Phone lying flat beside the shoulder on the mattress'}>
        <div class="placement-bed"><i aria-hidden="true"></i><span>Tester</span></div>
        <div class="placement-phone"><i aria-hidden="true"></i><span>Phone</span></div>
        {#if mode === 'sonar'}<div class="placement-distance">30–60 cm</div>{/if}
      </div>{/if}
      <p class="placement">{modes.find((item) => item.id === mode)?.guide}</p>
      {#if mode === 'sonar'}
        <label class="field">Sonar carrier
          <select bind:value={frequency}>
            {#each [18000, 18500, 19000, 19500, 20000, 20500] as carrier}<option value={carrier}>{(carrier / 1000).toFixed(1)} kHz</option>{/each}
          </select>
        </label>
      {/if}
      <label class="check"><input type="checkbox" bind:checked={shared} disabled={webOrigin !== '' && !endpoint()} /> Pair a caretaker phone</label>
      {#if webOrigin && !endpoint()}<p class="muted">This deployment supports local practice. Pairing requires a configured API.</p>{/if}
      {#if shared && mode !== 'synthetic'}
        <button class="button" onclick={shareLocation}>Add location for contact alerts</button>
        {#if location}<button class="button text-button" onclick={() => { location = undefined; locationNotice = 'Location removed.'; }}>Remove location</button>{/if}
        {#if locationNotice}<p class="muted" role="status">{locationNotice}</p>{/if}
      {/if}
      <label class="check"><input type="checkbox" bind:checked={consent} /> {mode === 'synthetic' ? 'Anyone receiving a test alert expects it.' : 'Everyone consents to this supervised practice session.'}</label>
      <button class="button primary" type="button" disabled={!consent || pending} onclick={start}>{mode === 'synthetic' ? 'Set up synthetic test' : pending ? 'Waiting for sensor permission…' : 'Start sensing'}</button>
    </section>
  {:else}
    <div class:dimmed={dim} class="monitor-stage">
      <section aria-label={mode === 'synthetic' ? 'Synthetic test monitor' : 'Live breathing monitor'} class="instrument">
        <div class="instrument-top"><span><i class="signal-dot"></i> {modes.find((item) => item.id === mode)?.name} · practice</span><span>{Math.floor(frame.time / 60).toString().padStart(2, '0')}:{(Math.floor(frame.time) % 60).toString().padStart(2, '0')}</span></div>
        <div class="reading-main">
          <div><span class="rate">{frame.rate === null ? '–' : Math.round(frame.rate)}</span><span class="unit"> breaths/min</span></div>
          <div class="gap"><span>Last detected breath</span><strong>{frame.gap === null ? '–' : frame.gap.toFixed(1) + ' s'}</strong></div>
        </div>
        <div class="trace"><Trace values={trace} tone={frame.status} /></div>
        <div class={'state-row ' + frame.status} role="status"><span class="status-light"></span>{stateLabel[frame.status]}</div>
      </section>
      <p class="muted" style="margin-top: 12px">{mode === 'synthetic' ? 'Generated signal for testing only.' : stateDetail[frame.status]}</p>
      {#if mode !== 'synthetic' && frame.time >= 25 && frame.status === 'amber' && frame.quality <= 0.35}
        <p class="muted">{mode === 'sonar' ? 'If the sonar signal remains weak, stop this session and try mattress mode.' : 'If the mattress signal remains weak, stop this session and try sonar mode.'}</p>
      {/if}
      <p class="muted mono" role="status">{remote}</p>
      {#if mode !== 'synthetic'}<Safety {emergency} compact />{/if}
      <div class="controls">
        {#if mode === 'synthetic'}
          <button class="button primary" onclick={() => fixtureStarted = true} disabled={fixtureStarted || shared && !sharedUp}>{fixtureFinished ? 'Gap test complete' : fixtureStarted ? 'Running gap test…' : 'Run gap test'}</button>
        {/if}
        <button class="button" class:primary={mode !== 'synthetic'} disabled={mode === 'synthetic' && frame.status !== 'red'} onclick={acknowledge}>{mode === 'synthetic' ? 'Acknowledge test' : 'I’m with them'}</button>
        <button class="button" onclick={finish}>Stop monitoring</button>
        {#if dim}<button class="button" onclick={undim}>Restore brightness</button>{/if}
      </div>
      {#if pair}
        <section class="pair-panel">
          <h2>Pair another phone</h2>
          <p class="muted">{mode === 'synthetic' ? 'Open the caretaker link on a second device and enable notifications before running the gap test.' : 'Send the caretaker link to the person responsible. That phone can turn on notifications. Contact links are for escalation recipients.'}</p>
          <div class="controls">
            <a class="button" href={link('watch', pair.tokens.watch)} target="_blank" rel="noreferrer">Open caretaker link</a>
            <button class="button" onclick={() => pair && copy('watch', pair.tokens.watch)}>Copy caretaker link</button>
            <button class="button" onclick={() => pair && copy('contact', pair.tokens.contact)}>Copy contact link</button>
            {#if mode !== 'synthetic'}<button class="button" onclick={() => pair && copy('lab', pair.tokens.watch)}>Copy observer link</button>{/if}
          </div>
        </section>
      {/if}
      {#if mode !== 'synthetic'}<section class="lab-section">
        <h2>Practice recording</h2>
        <p class="muted">Capture up to 15 minutes of projected signal for the Lab. Start the recording before the observer taps.</p>
        <div class="controls">
          {#if labRecording}
            <button class="button" onclick={() => labRecording = false}>Stop recording · {Math.floor(recordingSize / 20)} s</button>
            <button class="button" onclick={() => mark('breath')}>Breath</button>
            <button class="button" onclick={() => mark('hold_start')}>Hold start</button>
            <button class="button" onclick={() => mark('rollover')}>Rollover</button>
          {:else}
            <button class="button" disabled={frame.time === 0} onclick={startRecording}>Start recording</button>
            {#if recordingSize}<button class="button" onclick={exportLab}>Export practice CSV</button>{/if}
          {/if}
        </div>
      </section>{/if}
    </div>
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  {#if !active && recordingSize}<button class="button" onclick={exportLab}>Export last practice CSV</button>{/if}
</div>
