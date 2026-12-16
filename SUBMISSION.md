# Buildathon entry

Everything below is ready to paste into Devpost, in the order the form asks for it. Every result
comes from generated (synthetic) signals and browser tests, not from phones or people. The text
says so wherever a result appears.

## Name

Nightshift: a breathing signal that says when it can't be trusted

## Elevator pitch

A phone turns breathing into a signal, two published overdose warning signs become threshold
rules, and a caretaker's phone follows along. A research prototype for supervised adult practice.

## Video

Upload `build/video/nightshift-demo.mp4` (2:54) to YouTube as a public or unlisted video, with
`build/video/captions.srt` as its English captions, and paste the link. To make it again, see
[tools/video](tools/video/README.md).

## About the project

Paste everything between the two lines.

---

**Nightshift is a phone-based breathing signal research prototype for supervised adult practice
sessions.** One phone turns breathing motion into a signal with experimental sonar or its
accelerometer. Two published warning signs become threshold rules. A second phone can follow
the signal's state and acknowledge an alert.

**Suspect an overdose? Call emergency services immediately and stay with the person.** Nightshift
is not a medical device. It is tested only on generated signals so far.

![Nightshift's replay crossing the 10-second gap rule](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/05-gap-red.jpg)
_The synthetic replay, running the same engine used for live sensing: ten seconds after the last
trusted breath, the gap rule crosses the threshold, 0.15 s past the mark._

### Inspiration

- **Two signs a signal can measure.** The
  [National Institute on Alcohol Abuse and Alcoholism](https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose)
  lists slow breathing, fewer than eight breaths a minute, and gaps of ten seconds or more
  between breaths, as signs of alcohol overdose.
- **People hesitate to call.** University medical amnesty resources, such as the
  [Gordie Center at the University of Virginia](https://gordie.studenthealth.virginia.edu/learn/medical-amnesty)
  and a [Cornell study](https://health.cornell.edu/sites/health/files/docs/Safety1stcornellMedamnesty.pdf),
  describe what students weigh before calling for help.
- **A cheap signal has to be honest about itself.** We wanted to make a low-cost breathing
  monitor's behaviour visible and testable, above all when its signal degrades.

![Two published warning signs, turned into rules](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/02-signs.jpg)

### What it does

- **Senses breathing motion on one phone.** Sonar emits a 19 kHz tone and reads the echo; mattress
  mode reads the accelerometer instead. Raw microphone audio never leaves the phone.
- **Turns two warning signs into rules.** A gap rule fires 10 seconds after the last trusted
  breath. A rate rule fires below 8 breaths a minute after a full minute of signal.
- **Says when it can't tell.** Movement is reported as movement and resets the timing; it never
  counts as a breath. Noise or a weak signal keeps the state amber, not green.
- **Shares the state with a caretaker.** A private link pairs a second phone, which sees the live
  state and can acknowledge an alert.
- **Escalates if nobody answers.** The server queues a caretaker push on red, then a contact
  alert after 60 seconds of fresh, unacknowledged red. A watchdog flags a monitor that stops
  sending heartbeats for 30 seconds.
- **Replays and measures.** A replay walks through a rollover and a pause on a generated signal,
  even on a desktop without sensors. A lab compares engine peaks with an observer's taps.

![A rollover: movement, not a breath](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/04-rollover.jpg)
_A rollover in the synthetic replay. The engine reports movement, drops its timing reference and
does not turn red._

![Monitor and caretaker, both red](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/06-paired-red.jpg)
_A synthetic gap test on a paired monitor and caretaker, here two browser windows talking to the
real API. Both show the threshold crossed, and the server has queued a caretaker alert._

### How we built it

- **One deterministic engine.** TypeScript in a Web Worker detrends and smooths the signal, finds
  peaks with hysteresis and checks the rhythm with normalized autocorrelation. The replay and the
  lab run the same engine on CSV recordings.
- **Sonar in an AudioWorklet.** It demodulates the microphone echo into 20 Hz in-phase and
  quadrature samples. At 343 m/s the wavelength is about 18 mm, so a 5 mm chest movement turns
  the echo's phase by about 3.5 radians. That motivates the detector; it does not prove accuracy.
- **A server that survives restarts.** FastAPI keeps live state and notification jobs in a
  transactional outbox on PostgreSQL, leases work and retries transient delivery failures.
- **Frontend.** SvelteKit with a service worker for Web Push, Wake Lock and an installable app.

![How it works](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/09-how.jpg)

### Challenges

Movement and noise can look like breathing. Our first white-noise run was marked green at one
point and red at another: smoothing random input made it look periodic. We added a check of
smoothed against unsmoothed variation before trusting autocorrelation, and separate activity
thresholds for gaining and losing the signal
([the fix](https://github.com/rahulgunwanistudy-2005/NightShift/commit/d717ec275593f2ef8df42358dd12f807a6e27cf2e34d1f9913f9db34fb49fa7e)).
The same seeded run now stays amber after warmup.

### What we tested, and what changed

![Measured on a generated signal](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/10-tested.jpg)
_Every figure comes from the committed 126-second generated fixture. These numbers describe that
fixture only._

| | | Source |
|---|---|---|
| **marked holds detected** | **1 of 1, 0.15 s after the 10 s mark** | [TESTING.md](TESTING.md), `npm run replay` |
| rollovers that turned red | 0 of 1 | the same |
| detected peak precision / recall | 95.0% / 90.5% | the same |
| mean absolute rate error | 2 breaths/min, over the fully observed minute | the same |
| white-noise regression | amber throughout after warmup, after the fix | Vitest |
| six-hour engine soak | bounded buffers, finite output, on generated samples | Vitest |
| tests | 15 Vitest, 9 pytest including a PostgreSQL round trip | [passing CI run](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49369621622) |
| hosted pairing | monitor and caretaker paired, synthetic gap, acknowledgment, session end | [practice app](https://nightshift-practice.onrender.com/), browser workflow |

**Not measured yet:** sensing on real phones, push delivery to a separate caretaker phone,
overnight runs, handset battery and CPU, and any clinical performance.

![Shown in software, still to measure on phones](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/11-open.jpg)

### Accomplishments

A self-contained replay, a visible signal state machine, a clock-synced observation tool, and a
tested notification ladder with a restart-safe watchdog. The demo runs the same engine as the
live view.

![The watchdog notices a silent monitor](https://raw.githubusercontent.com/rahulgunwanistudy-2005/NightShift/main/docs/media/gallery/08-watchdog.jpg)
_The monitor's tab closed without stopping the session. After 30 seconds without a heartbeat, the
server logged "Monitor connection lost"._

### What's next

Record consented practice fixtures on several phone models. Measure placement sensitivity,
background suspension and real notification latency. Seek independent review before any
real-world health use.

### Try it

- [Practice app](https://nightshift-practice.onrender.com/): choose **Synthetic test**, pair a
  caretaker and run the gap test. The free host can sleep when idle; the first load may be slow.
- [Synthetic replay](https://nightshift-practice.onrender.com/demo/): runs entirely in the browser.
- Locally: `npm ci && npm run dev`, then the API from `apps/api`. The
  [README](https://github.com/rahulgunwanistudy-2005/NightShift#run-locally) has both.

### Prior work and credits

[University of Washington Second Chance](https://www.washington.edu/news/2019/01/09/smartphone-app-detects-opioid-overdose/)
and [Sleep as Android sonar](https://sleep.urbandroid.org/docs/sleep/sleep_tracking.html) came
first. Warning signs from [NIAAA](https://www.niaaa.nih.gov/publications/brochures-and-fact-sheets/understanding-dangers-of-alcohol-overdose).
IBM Plex fonts under the SIL Open Font License. The demo video's breathing illustration is
[Abdominal_breathing.webm](https://commons.wikimedia.org/wiki/File:Abdominal_breathing.webm) by
Lcporschen, CC0.

Rahul Gunwani is the sole entrant.

---

## Built with

sveltekit, svelte, typescript, vite, web-audio, audioworklet, web-workers, service-workers,
web-push, python, fastapi, postgresql, asyncpg, pywebpush, sqlite, vitest, pytest, playwright,
render, supabase, github-actions

## Try it out links

- https://nightshift-practice.onrender.com/
- https://nightshift-practice.onrender.com/demo/
- https://github.com/rahulgunwanistudy-2005/NightShift

## In the demo video

- 0:10: the two NIAAA warning signs, and "call emergency services now".
- 0:25: an illustration of breathing motion (Wikimedia Commons, labeled as not a Nightshift recording).
- 0:34: the real app's synthetic replay, on the same engine as live sensing.
- 0:42: a rollover is reported as movement and does not turn red.
- 0:52: the breathing pause; at 1:05 the gap rule crosses the threshold.
- 1:11: a monitor and a caretaker pair through the real API.
- 1:22: the synthetic gap test; at 1:35 both turn red and a caretaker alert is queued.
- 1:40: the caretaker acknowledges.
- 1:48: the monitor's tab closes; at 1:56 the watchdog logs the lost monitor (the take skips 23 s, as labeled).
- 2:06: how it works; 2:23: what we tested and the white-noise fix; 2:41: what is still unmeasured.

## Image gallery

Upload these from `docs/media/gallery`, in order, with their captions. Use `thumbnail.jpg` as the
project thumbnail.

| File | Caption |
|---|---|
| 01-title.jpg | Nightshift turns a phone into a breathing signal you can watch, test and share with a caretaker. A research prototype, not a medical device. |
| 02-signs.jpg | NIAAA lists two quantitative signs of alcohol overdose. Nightshift turns both into threshold rules. Suspect an overdose? Call emergency services now. |
| 03-replay.jpg | The synthetic replay runs a labeled generated signal through the same engine used for live sensing. |
| 04-rollover.jpg | A rollover is reported as movement. It resets the timing and does not turn red. |
| 05-gap-red.jpg | Ten seconds after the last trusted breath, the gap rule crosses the threshold, 0.15 s past the mark. Generated signal. |
| 06-paired-red.jpg | A synthetic gap test on a paired monitor and caretaker. Both show the threshold crossed; the server queued a caretaker alert. |
| 07-acknowledged.jpg | The caretaker acknowledges the test alert, and the session timeline records it. |
| 08-watchdog.jpg | The monitor's tab closed without stopping. After 30 s without a heartbeat, the server logged the lost monitor. |
| 09-how.jpg | Sonar or motion, demodulated on the phone, one deterministic engine, and a server with an alert outbox. |
| 10-tested.jpg | Measured on a 126-second generated signal, including the white-noise failure and its fix. |
| 11-open.jpg | Shown in software. Real-phone sensing, push to a second phone and overnight runs are still to measure. |

## Before you submit

- [x] Open the public practice app and replay without signing in.
- [x] Verify the desktop replay reaches the 10-second gap threshold.
- [x] Pair a monitor and caretaker browser tab on the hosted app, run the synthetic gap test,
      acknowledge the alert, and end the session.
- [x] Confirm remote CI passes. [Passing workflow](https://github.com/rahulgunwanistudy-2005/NightShift/actions/runs/49369621622).
- [x] Check the published source revision for credentials.
- [x] Audit claims against sources and measured results.
- [ ] Push `docs/media/gallery` to `main` on GitHub, so the images above load.
- [ ] Watch `build/video/nightshift-demo.mp4` once, then upload it to YouTube with
      `build/video/captions.srt` as captions, and check the link.
- [ ] Verify the replay on a physical phone.
- [ ] Verify Web Push delivery on a separate caretaker phone.
- [ ] Fill in Devpost from this page, with the YouTube link, and submit before the deadline.
