# Nightshift testing

## Results from generated inputs

The committed fixture is a 126-second deterministic synthetic signal with one wideband movement burst and one marked 14-second pause. It makes the engine replayable without sensor permissions. These numbers describe this fixture only.

| Metric | Measured result |
| --- | ---: |
| Sample rate | 20 Hz |
| Holds detected | 1 of 1 |
| Red state entry | 100.15 s into the replay |
| Detection delay after the 10 s threshold | 0.15 s |
| Rollovers that triggered red | 0 of 1 |
| Detected peak precision | 95.0% |
| Detected peak recall | 90.5% |
| Mean absolute rate error | 2 breaths/min |
| False red events | 0 |

A separate test replaces the final two seconds of the synthetic pause and verifies the 12-second hold gate. Replay metrics match peaks to labeled events within ±1.5 seconds after warmup. Rate error uses fully observed 60-second windows after the 20-second warmup.

### A signal-quality failure and its fix

The first white-noise run produced amber, green and red. Maximum autocorrelation across many lags could look periodic after smoothing a random input. The [revised engine](https://github.com/rahulgunwanistudy-2005/NightShift/commit/d717ec275593f2ef8df42358dd12f807a6e27cf2e34d1f9913f9db34fb49fa7e) checks the ratio of smoothed variation to unsmoothed variation before accepting autocorrelation, and uses separate activity thresholds for signal acquisition and loss. The same seeded white-noise regression then remained amber throughout the post-warmup period. The same rollover-and-hold fixture still crossed red at 100.15 seconds.

The six-hour software test advances the engine through generated three-axis inputs. It checks that the buffers retain their capacity and the engine preserves finite output. It is a simulation, with no measured handset CPU or battery usage.

## Automated verification

- Vitest: 15 passing tests, including a replay snapshot, noise, silence, rates, rollover and six hours of simulated samples.
- Pytest: nine passing local tests, covering capability roles, red re-entry, the caretaker stream, acknowledgment, persistence, escalation and watchdog timing. GitHub Actions also passed the PostgreSQL round trip and a two-tab browser test of the synthetic alert, acknowledgment and session closure. [Redesign verification](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49715415720)
- The production static build, Svelte and TypeScript check, and ESLint pass locally.

## Physical verification still open

| Check | Status |
| --- | --- |
| Sonar and mattress on a real phone | Pending |
| v0 baseline and v1 on fresh, consenting sober adult testers | Pending |
| Push from monitor phone to separate caretaker phone within 3 s | Pending |
| Six-hour handset performance and power measurements | Pending |
| Overnight run | No run measured |
| Real recording in the public replay | Pending a consented fixture |

## Practice protocol

Use sober adults, explicit consent, and an awake observer. Test regular breathing, normal position changes and a blanket. Pair the observer, sync the clocks, start the recording, and tap each reference breath or rollover. Use the synthetic replay for deliberately prolonged breathing gaps. Only count a real pause test if it was performed voluntarily and stopped immediately if the tester felt uncomfortable. Never use intoxication, medication, or a suspected overdose as test conditions.

1. On each phone record the model, browser and sensing mode. Open the HTTPS route in the foreground and keep sampling.
2. Record two minutes of regular breathing, two rollovers and a minute under a blanket. Repeat for each supported sensing mode.
3. Export the anonymized CSV to the lab. Check breath precision and recall, 60-second rate error, false reds during rollovers, and amber fraction. Preserve the baseline and use new volunteers after changes.
4. With a configured HTTPS API, select **Synthetic test** on the monitor and pair a second phone. Enable notifications on the caretaker screen, run the gap test, measure the time from red state to the phone notification, and acknowledge it. Time provider acceptance separately from phone delivery.
5. Close or disable the monitoring tab during a paired practice session. Record the time to receive the watchdog message. Reconnect and confirm the caretaker view shows recovery.
6. For a lengthy device soak, use a stand with a repeatable generated motion source and record false alarms per hour, screen suspend behavior, remaining battery, and CPU observations.

Only opt-in, non-identifying projected signals belong in `fixtures/`. Label the dataset and mode. Do not commit names, media, location or capability tokens.
