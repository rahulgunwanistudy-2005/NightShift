<script lang="ts">
  import { onMount } from 'svelte';
  import type { Emergency } from '#lib/api';
  let emergency: Emergency = $state('112');
  onMount(() => {
    const region = new URL(location.href).searchParams.get('call');
    if (region === '911' || region === '112') emergency = region;
    else if (navigator.language.toLowerCase() === 'en-us') emergency = '911';
  });
</script>

<svelte:head><title>Safety and sources | Nightshift</title></svelte:head>
<div class="shell page-content about">
  <div class="page-heading">
    <p class="eyebrow">Safety &amp; sources</p>
    <h1>Use it for supervised practice.</h1>
    <p class="lead">Nightshift is a hackathon research prototype for sober adults. Keep a responsible adult present during testing. Infants are outside its scope.</p>
  </div>
  <section id="emergency" class="rule-section">
    <h2>Suspect alcohol overdose? Call immediately.</h2>
    <p>Difficulty waking someone, vomiting while unresponsive, seizures, and abnormal breathing are among the warning signs. Call emergency services immediately if you suspect an overdose. Stay with the person and follow the dispatcher’s instructions.</p>
    <label for="emergency-country">Emergency number</label>
    <select id="emergency-country" bind:value={emergency}><option value="112">India · 112</option><option value="911">United States · 911</option></select>
    <a class="button danger-button" href={'tel:' + emergency}>Call {emergency}</a>
    <p><a href="https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose">NIAAA alcohol overdose guidance ↗</a></p>
  </section>
  <section class="rule-section">
    <h2>What can interrupt a reading</h2>
    <p>A blanket, weak speakers, automated microphone processing, other people, movement and phone placement can obscure the signal. Keep the monitor in the foreground with the screen awake during practice. The browser or operating system can suspend sensing or sound. Disconnects and notifications can be delayed.</p>
    <p>Each status describes the phone’s signal. The software is not a medical device. If in doubt, call.</p>
  </section>
  <section id="amnesty" class="rule-section">
    <h2>Medical amnesty</h2>
    <p>Some campuses have policies intended to encourage students to seek emergency help for alcohol or drug incidents. Details depend on the institution and jurisdiction. Call for medical help first.</p>
    <p><a href="https://gordie.studenthealth.virginia.edu/learn/medical-amnesty">University of Virginia Gordie Center ↗</a></p>
  </section>
  <section class="rule-section">
    <h2>Privacy</h2>
    <p>Raw microphone audio and live waveforms stay on the monitor. Shared sessions send state, estimated rate, signal quality, gap timing and any label or location you choose to share. Contact location is sent only in third-level alerts. Test recordings are saved locally when exported. The server removes session data after seven days.</p>
  </section>
  <section id="sources" class="rule-section">
    <h2>Sources and prior work</h2>
    <ul>
      <li><a href="https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose">NIAAA warning signs for alcohol overdose ↗</a></li>
      <li><a href="https://sleep.urbandroid.org/docs/sleep/sleep_tracking.html">Sleep as Android contactless sonar tracking ↗</a></li>
      <li><a href="https://www.washington.edu/news/2019/01/09/smartphone-app-detects-opioid-overdose/">University of Washington Second Chance research ↗</a></li>
      <li><a href="https://www.mha.gov.in/emergency-response-support-system-erss">India’s Emergency Response Support System ↗</a></li>
      <li><a href="https://www.911.gov/calling-911/">U.S. National 911 Program ↗</a></li>
    </ul>
  </section>
</div>
