# The demo video

These scripts make `build/video/nightshift-demo.mp4` (about 2:54): slides, a short labeled
illustration, one take of the real app, a spoken narration and burned-in captions. The words
and the cut points are in [script.json](script.json).

The live part is the production build of this repository running locally, with the FastAPI
server behind it. Headless Chrome films two windows of the app: the replay, then a monitor and a
caretaker paired through the API. Every control is operated in the app; the signal is the app's
own synthetic fixture, and each window says so on screen. Nothing in the take is a phone sensor
recording. The take is never sped up, slowed down or reordered. `assemble.mjs` cuts it into
consecutive pieces at the marks named in `script.json`; where it leaves out more than a few
seconds (the wait for the 30-second watchdog), the picture carries a tag saying how much.

The illustration is [Abdominal_breathing.webm](https://commons.wikimedia.org/wiki/File:Abdominal_breathing.webm)
by Lcporschen, Wikimedia Commons, CC0. It is labeled on screen as not a Nightshift recording.

You need a Mac with Google Chrome, ffmpeg and the "Ava (Premium)" voice (System Settings,
Accessibility, Spoken Content), `npm ci` at the repository root, and the API's Python
requirements. Pick a free port for the API (8765 below) and build the frontend against it:

```sh
PUBLIC_API_URL=http://localhost:8765 npm run build
(cd apps/api && DATABASE_URL=sqlite:///video.sqlite3 WEB_ORIGIN=http://localhost:4173 \
  VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.org \
  uvicorn app.main:app --port 8765 --no-access-log) &
(cd apps/web && npx vite preview --port 4173 --strictPort) &
cd tools/video
node render-slides.mjs     # slides.html to build/video/slides/*.png, and the thumbnail
node record.mjs            # the live take, about two minutes
node assemble.mjs          # build/video/nightshift-demo.mp4 and captions.srt
```

`node tools/vapid.mjs` makes disposable push keys; keep the private key out of Git. The
illustration is read from `~/Downloads/Abdominal_breathing.webm`; set `MOTION_VIDEO` to use
another path. `record.mjs` writes `marks.json`, the time of each step in the take. If a
narration line runs past its clip, `assemble.mjs` says so; move the marks or offsets in
`script.json`.
