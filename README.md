# Nightshift

Nightshift is a phone-based breathing signal research prototype for supervised adult practice sessions. It shows a trace, applies two experimental threshold rules, and can share signal status with a caretaker’s phone. The replay and lab work entirely in the browser.

**Suspect an overdose? Call emergency services immediately and stay with the person.** Nightshift is not a medical device. Test only with consenting sober adults. Infants are outside its scope. Clinical performance, real phone detection, and notification latency require separate measurements.

- [Live practice app](https://nightshift-practice.onrender.com/) · [Synthetic replay](https://nightshift-practice.onrender.com/demo/)
- [NightShift source repository](https://github.com/rahulgunwanistudy-2005/NightShift)
- [Hosted smoke test](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49380578461)
- [Redesign verification on GitHub Actions](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49715415720)
- [Testing and measured results](TESTING.md)
- [Buildathon submission copy and checklist](SUBMISSION.md)

## Run locally

Expected tooling is Node 24 and Python 3.12. The frontend can run without the API. The API uses SQLite for local development or PostgreSQL when `DATABASE_URL` is set.

```bash
npm ci
npm run dev
```

In a second terminal:

```bash
cd apps/api
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000 --no-access-log
```

Open [the frontend](http://localhost:5173/) or [the replay](http://localhost:5173/demo/). Microphone, motion permissions, Wake Lock and push generally require a secure context. Use an HTTPS deployment to try them on phones. For iOS Web Push, install the frontend as a Home Screen web app.

To test the pairing path without sensors, choose **Synthetic test** and **Pair a caretaker phone** on the monitor. Open its caretaker link on the second device, enable notifications there, and start **Run gap test** on the monitor. The generated signal passes through the same engine and alert API. Test notifications are labeled and offer no emergency actions.

```bash
npm run lint
npm run check
npm test
npm run build
npm run replay -- fixtures/synthetic-rollover-and-hold.csv
npm run sweep
cd apps/api
python -m pytest
```

## Signal and escalation

```mermaid
flowchart TD
    A["Phone sonar or mattress motion"] --> B["AudioWorklet or 20 Hz sensor bins"]
    C["Synthetic or exported CSV"] --> D["Deterministic signal engine"]
    B --> D
    D --> E["Trace and local alarm"]
    D --> F["State and heartbeat"]
    F --> G["FastAPI and PostgreSQL"]
    G --> H["Caretaker live view and Web Push"]
    G --> I["Unacknowledged contact alert"]
```

Sonar emits a 19 kHz carrier by default and demodulates the microphone echo into 20 Hz I/Q samples inside an AudioWorklet. At a sound speed of about 343 m/s the wavelength is about 18 mm. A 5 mm change in chest position changes the round-trip path by about 10 mm and rotates the echo phase by about 3.5 radians. That relationship motivates the detector and does not establish real-world accuracy. Sonar removes stable reflections with a 30-second moving average and projects onto the dominant I/Q axis. Mattress mode projects three-axis motion onto its dominant axis.

The engine detrends and smooths the projected signal, uses hysteresis to find peaks, and looks for periodicity with normalized autocorrelation. A recent trusted peak is required for the 10-second gap rule. The rate rule checks for fewer than 8 breaths per minute after a full minute. Noise or movement can keep the monitor amber. Motion invalidates the prior timing reference. It does not count as a breath.

FastAPI stores the latest reading and 30-second history. The notification ladder queues a caretaker push on a red transition, then a contact alert after 60 seconds of fresh, unacknowledged red state. A watchdog queues a caretaker notification when there is no heartbeat for 30 seconds. A persisted outbox leases work and retries transient delivery failures. An accepted push request confirms provider acceptance only. The lab can pair an observer and log clock-adjusted marks. Load an anonymized CSV to replay it or use the CLI to sweep thresholds.

## Deploy

The free Render practice environment uses `render.practice.yaml`. Its API can sleep when idle, and the free PostgreSQL instance expires after 30 days. Use it only for supervised practice and synthetic tests.

- **Frontend.** Import the repository into Vercel with the repository root as the project root. The included configuration builds the SvelteKit static output. Set `PUBLIC_API_URL` to the HTTPS API origin for pairing. The app can operate as a local-only demo when this setting is absent. Netlify Drop can also publish the built static directory or archive.
- **API.** Use the Render blueprint with a single always-on API process and supply the environment variables below. `GET /healthz` verifies a database round trip and reports whether all three Push settings are present. Do not publish the API as an emergency monitoring service.
- **Database.** Use a Supabase PostgreSQL connection string, ideally a session pooler endpoint if the host lacks IPv6. The API applies the initial migration at startup. GitHub Actions is configured to run a PostgreSQL integration test.

| Environment variable | Where | Value |
| --- | --- | --- |
| `PUBLIC_API_URL` | Frontend build | Public HTTPS origin of the API |
| `WEB_ORIGIN` | API | Exact allowed frontend origin, or comma-separated development origins |
| `DATABASE_URL` | API | PostgreSQL connection URI from the database provider |
| `VAPID_PUBLIC_KEY` | API | URL-safe public key for Web Push |
| `VAPID_PRIVATE_KEY` | API | Matching private key, stored as a secret |
| `VAPID_SUBJECT` | API | Operator contact URI such as a `mailto:` address |

Use `node tools/vapid.mjs` in a private terminal to generate disposable test keys. Keep the private key out of Git and logs. Use an always-on host for the server-side watchdog. A sleeping service cannot detect a missed heartbeat on time.

## Privacy and limitations

Raw microphone audio stays on the monitor. Shared sessions transmit state, rate, quality, gap and optional session metadata. Quiet-movement capture, wake lock, siren and Web Push depend on browser and operating-system behavior. Pairing links carry a capability. Share them only with their intended recipients. Location is opt-in and goes to contact recipients only with a third-level alert. Session data expires after seven days. The current replay uses generated data.

### References and credits

- [NIAAA signs of alcohol overdose](https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose)
- [University of Washington Second Chance research](https://www.washington.edu/news/2019/01/09/smartphone-app-detects-opioid-overdose/) and [Sleep as Android sonar](https://sleep.urbandroid.org/docs/sleep/sleep_tracking.html)
- [University of Virginia Gordie Center medical amnesty resources](https://gordie.studenthealth.virginia.edu/learn/medical-amnesty)
- SvelteKit, Vite, TypeScript, FastAPI, asyncpg, pywebpush, Vitest and pytest. IBM Plex fonts are distributed under the SIL Open Font License. Browser features include Web Audio, Device Motion, Wake Lock, Service Worker and Web Push.
