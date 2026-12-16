<script lang="ts">
  import { page } from '$app/state';
  import '@fontsource/ibm-plex-sans/latin-400.css';
  import '@fontsource/ibm-plex-sans/latin-500.css';
  import '@fontsource/ibm-plex-sans/latin-600.css';
  import '@fontsource/ibm-plex-mono/latin-400.css';
  import '@fontsource/ibm-plex-mono/latin-500.css';
  import '#lib/nightshift.css';
  let { children } = $props();
  const practiceHosting = import.meta.env.PUBLIC_PRACTICE_HOSTING === 'true';
</script>

<svelte:head>
  <meta name="referrer" content="no-referrer" />
  <meta name="description" content="Nightshift is an experimental phone-based breathing signal monitor for supervised adult practice sessions." />
</svelte:head>

<a href="#main-content" class="skip-link">Skip to content</a>
<header class="site-header">
  <div class="shell header-inner">
    <a href="/" class="wordmark" aria-label="Nightshift home"><i aria-hidden="true"></i>Nightshift</a>
    <nav aria-label="Main navigation">
      <a href="/demo/" aria-current={page.url.pathname === '/demo/' ? 'page' : undefined}>Replay</a>
      <a href="/lab/" aria-current={page.url.pathname === '/lab/' ? 'page' : undefined}>Lab</a>
      <a href="/about/" aria-current={page.url.pathname === '/about/' ? 'page' : undefined}>Safety</a>
    </nav>
    <a href="/monitor/" class="button small header-cta" aria-current={page.url.pathname === '/monitor/' ? 'page' : undefined}>Practice monitor <span aria-hidden="true">↗</span></a>
  </div>
</header>
{#if practiceHosting}<aside class="hosting-notice" aria-label="Hosting status"><p class="shell">Free practice deployment. The API can sleep when idle, delaying remote alerts.</p></aside>{/if}
<main id="main-content">{@render children()}</main>
<footer class="shell site-footer"><a href="/" class="wordmark" aria-label="Nightshift home"><i aria-hidden="true"></i>Nightshift</a><span>Breathing signal research</span><a href="/about/">Research scope &amp; sources</a></footer>
