# Nightshift

- [Live practice app](https://nightshift-practice.onrender.com/)
- [Synthetic replay](https://nightshift-practice.onrender.com/demo/)
- [Source code](https://github.com/rahulgunwanistudy-2005/NightShift)

## Inspiration

The National Institute on Alcohol Abuse and Alcoholism lists two quantitative signs of alcohol overdose: fewer than eight breaths per minute and gaps of at least ten seconds. University medical amnesty resources also describe the hesitation students face when deciding when to call for help. We wanted to make the behavior of a low-cost breathing signal monitor visible and testable, especially when its signal degrades.

- [NIAAA alcohol overdose guidance](https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose)
- [University of Virginia Gordie Center medical amnesty resources](https://gordie.studenthealth.virginia.edu/learn/medical-amnesty)
- [Lewis and Marchell, Cornell medical amnesty study](https://health.cornell.edu/sites/health/files/docs/Safety1stcornellMedamnesty.pdf)

## What it does

Nightshift is a prototype for supervised adult practice. One phone reads motion with experimental sonar or the phone’s accelerometer. A separate caretaker view can receive live signal state and acknowledge an alert. The API can queue a contact notification if a fresh red state continues without acknowledgment, and can flag a monitor that stopped sending readings. The replay walks through both movement and a pause on a generated signal, even on desktops without sensors.

## How we built it

A deterministic TypeScript engine runs in a Web Worker and also replays CSV recordings. The sonar AudioWorklet emits a carrier and compresses the microphone signal into in-phase and quadrature values. Raw audio stays on the device. FastAPI persists live state and notification jobs in a transactional outbox. Lab mode pairs an observer and aligns marks to a recorded signal.

## Challenges

Movement and noise can resemble breathing features. The engine discards timing context after movement and labels weak signal amber. The first white-noise run was incorrectly marked green and red at different points. We added a signal-coherence check and activity hysteresis, then reran the same regression.

## What we tested and what changed

In a 126-second generated fixture, the engine flagged 1 of 1 marked holds, 0.15 seconds after the 10-second mark. It flagged 0 of 1 rollovers. Precision was 95.0%, recall was 90.5%, and the absolute rate error was 2 breaths per minute over the fully observed minute. The revised white-noise regression stayed amber after warmup. The six-hour engine soak used generated three-axis samples and bounded buffers. Physical phone, overnight, and clinical performance measurements remain open.

## Accomplishments

A self-contained replay, a visible signal state machine, a clock-synced observation tool, and a tested notification ladder with a restart-safe watchdog. The demo uses the same engine as the live view.

## What’s next

Record consented practice fixtures on several phone models. Measure placement sensitivity, background suspension and real notification latency. Seek independent review before any real-world health use. If an overdose is suspected, call emergency services immediately and stay with the person.

## Built with and credits

SvelteKit, Vite, TypeScript, FastAPI, PostgreSQL, asyncpg, pywebpush, Vitest, pytest, and IBM Plex fonts under the SIL Open Font License. The deployment configuration targets Vercel, Render and Supabase. The project credits [Sleep as Android sonar](https://sleep.urbandroid.org/docs/sleep/sleep_tracking.html) and [UW Second Chance](https://www.washington.edu/news/2019/01/09/smartphone-app-detects-opioid-overdose/) as prior work, and NIAAA for published warning signs.

**Contribution**  
Rahul Gunwani is the sole entrant. The project was developed with AI coding assistance. Report actual testing and contributions only.

## Video shot list · 2:45

| Time | Shot |
| --- | --- |
| 0:00–0:10 | Cold open on the synthetic replay reaching a 10-second gap. Keep the “Synthetic replay” label in frame. |
| 0:10–0:30 | Show both NIAAA breathing signs. Say to call immediately if an overdose is suspected. |
| 0:30–1:15 | A consenting sober adult sets up the phone. Film a real rollover if the phone path has been verified. Show the hold and two-phone escalation only with measured device footage, or label an isolated replay or sandbox demonstration. |
| 1:15–1:45 | Explain 19 kHz sonar, local I/Q demodulation and mattress mode. Use the architecture diagram. |
| 1:45–2:20 | Show the lab report. Explain what failed in the white-noise test and the change made. Include physical measurements only if recorded. |
| 2:20–2:45 | Show the caretaker view and missing-heartbeat behavior. Close on the supervised adult practice scope, prior work, and emergency call link. |

## Gallery checklist

- [x] [Red-state monitor screenshot](docs/media/synthetic-monitor.jpg) from the first demo build, with the synthetic practice label visible.
- [ ] Real caretaker push screenshot after the two-phone pass.
- [x] [Lab report graphic](docs/media/synthetic-results.png) with synthetic dataset name visible.
- [x] [Architecture diagram](docs/media/architecture.png).
- [x] [Thumbnail](docs/media/thumbnail.png) with “10 s gap” and a synthetic replay label.

## Final checklist

- [x] Open the public practice app and replay without signing in.
- [x] Verify the desktop replay reaches the 10-second gap threshold.
- [x] Pair a monitor and caretaker browser tab on the hosted app, run the synthetic gap test, acknowledge the alert, and end the session.
- [ ] Verify the replay on a physical phone.
- [ ] Verify Web Push delivery on a separate caretaker phone. The deployed API reports that Push is enabled.
- [x] Confirm remote CI passes. [Redesign verification](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49715415720)
- [x] Check the published source revision for credentials.
- [x] Audit claims against sources and measured results.
- [ ] Upload a public or unlisted video under three minutes and check the backup link.
- [ ] Submit in Devpost before the event deadline.
