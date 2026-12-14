# Nightshift build decisions

| Slice | Decision and verification |
| --- | --- |
| 0 | Scaffolded SvelteKit, the engine workspace, FastAPI and CI. Verified the health route with FastAPI TestClient. Local networking and PostgreSQL shared memory are restricted in the work environment. The local API suite uses SQLite and CI supplies a PostgreSQL test service. |
| 1 | Implemented the written DSP specification because the probe HTML was not available. The strategy memo was available as a pasted attachment. Used the public Anthropic frontend design guidance and the brief’s instrument palette. |
| 1 | Widened autocorrelation peak search to 13 seconds for the 5–6 breaths/min cases. Bounded noise coherence and activity checks avoid green in the measured white-noise regression. Motion invalidates the previous timing reference. An already active red stays latched through motion. Red and green describe the signal, and the headline no longer suggests that a caretaker can leave or sleep. |
| 2 | Used a transactional outbox and capability hashes. Canonical pairing links carry tokens in the URL fragment. The watcher stream sends the bearer token in a request header. Heartbeat failures preserve local sensing and synchronization resumes from the current state without replaying stale alarm edges. |
| 2 | Kept Web Push and contact escalation. Left SMS and automatic carrier sweep out of this iteration. Carrier selection is manual. Contact notification's emergency action opens a localized call link because support for dialer activation from push actions varies. |
| 3 | Made the replay deterministic and independent of the API. The available fixture is explicitly synthetic. Lab exports store the projected 20 Hz signal by user action, while the observer and report APIs receive timestamps and summary metrics only. |
| 4 | Used the U.S. and India emergency numbers with a region selector in monitor setup. Device fixtures, handset CPU and overnight performance require physical tests. |

The core and notification service were saved in [the engine and API commit](https://github.com/rahulgunwanistudy-2005/NightShift/commit/d717ec275593f2ef8df42358dd12f807a6e27cf2e34d1f9913f9db34fb49fa7e). The PWA, lab and first submission draft were saved in [the app commit](https://github.com/rahulgunwanistudy-2005/NightShift/commit/b1e4e381bdf424b4e9a46f6bcf490c5bf1b8087e340f412ea3a664e803a505dc). The first GitHub Actions job failed to fetch the event SHA. The branch-based retry reported a SHA-1 client and SHA-256 remote. The checkout now selects the Git object format from the triggering SHA, then checks that HEAD matches the workflow event.

A static deployment archive is ready for Netlify Drop. Vercel’s repository import is also prepared for account sign-in. The always-on API deployment needs a Supabase PostgreSQL URI and the Render billing setup for the selected instance. Web Push needs server-side VAPID keys. The local simulation uses a recording push provider.

[GitHub Actions passed for the verified release revision](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49369621622), including the PostgreSQL integration test, all engine scenarios and the production build.
