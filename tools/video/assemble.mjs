// assemble.mjs - build the demo video from script.json, the rendered slides, the illustration and the take.
// Usage: node assemble.mjs [build folder]. Run render-slides.mjs and record.mjs first.
// Writes nightshift-demo.mp4, and captions.srt for YouTube. A live segment's "clip" names two
// marks from marks.json, each with an optional offset in seconds ("red-1"), or gives times.
// Live segments are cut from the take in order and never sped up or slowed down; where the
// take skips ahead, the segment carries an on-screen tag saying so.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const build = process.argv[2] ?? new URL('../../build/video', import.meta.url).pathname;
const VOICE = 'Ava (Premium)';
const RATE = '182'; // words a minute
const LEAD = 0.3; // seconds of quiet before a slide's narration
const TAIL = 0.6; // and after it
const CLIP_LEAD = 0.25; // narration starts this long into a live clip
const TAG_SECONDS = 3.5;
const FPS = 30;
const CAPTION_CHARS = 56;
// The illustration: Abdominal_breathing.webm by Lcporschen, Wikimedia Commons, CC0.
const VIDEOS = { motion: process.env.MOTION_VIDEO ?? `${process.env.HOME}/Downloads/Abdominal_breathing.webm` };

const segments = JSON.parse(readFileSync(new URL('script.json', import.meta.url), 'utf8'));
const marks = JSON.parse(readFileSync(`${build}/live/marks.json`, 'utf8'));
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] }).toString();
const ffmpeg = (args) => run('ffmpeg', ['-v', 'error', '-y', ...args]);
const duration = (file) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
// Spell out what the voice would otherwise misread.
const spoken = (text) => text.replace(/NIAAA/g, 'N I A A A').replace(/0\.15/g, 'zero point one five')
  .replace(/millimetres/g, 'millimeters').replace(/white-noise/g, 'white noise');
const x264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS)];
function at(ref) {
  if (typeof ref === 'number') return ref;
  const [, id, offset] = ref.match(/^(.*?)([+-]\d+(?:\.\d+)?)?$/);
  const mark = marks.find((m) => m.id === id);
  if (!mark) throw new Error(`No mark "${id}" in marks.json`);
  return mark.at + Number(offset ?? 0);
}

mkdirSync(`${build}/voice`, { recursive: true });
mkdirSync(`${build}/segments`, { recursive: true });

// 1. The voice, and where each segment sits on the timeline.
let clock = 0;
let takeAt = null; // where the previous live segment ended in the take
for (const s of segments) {
  s.voice = `${build}/voice/${s.id}.aiff`;
  run('say', ['-v', VOICE, '-r', RATE, '-o', s.voice, spoken(s.say)]);
  s.spoken = duration(s.voice);
  if (s.clip) {
    s.from = at(s.clip[0]);
    s.length = at(s.clip[1]) - s.from;
    if (takeAt !== null && s.from < takeAt - 0.01) throw new Error(`${s.id}: clips must not overlap or go back in the take`);
    if (s.tag) s.tag = s.tag.replace('{skip}', String(Math.round(s.from - takeAt)));
    takeAt = s.from + s.length;
    s.voiceAt = clock + CLIP_LEAD;
    if (CLIP_LEAD + s.spoken > s.length) console.warn(`${s.id}: narration ${s.spoken.toFixed(1)} s runs past its ${s.length.toFixed(1)} s clip`);
  } else {
    s.length = LEAD + s.spoken + TAIL;
    s.voiceAt = clock + LEAD;
  }
  s.start = clock;
  clock += s.length;
}
const total = clock;

// 2. The recorded take, at a steady frame rate. Frames arrive only when the picture changes,
// so the last one is held until the final mark.
const frames = JSON.parse(readFileSync(`${build}/live/frames.json`, 'utf8'));
const last = Math.max(frames.at(-1).t + 1 / FPS, marks.at(-1).at);
const list = frames.map((f, i) => `file 'frames/${f.file}'\nduration ${((frames[i + 1]?.t ?? last) - f.t).toFixed(4)}`).join('\n');
writeFileSync(`${build}/live/frames.txt`, `${list}\nfile 'frames/${frames.at(-1).file}'\n`);
ffmpeg(['-f', 'concat', '-safe', '0', '-i', `${build}/live/frames.txt`, '-vf', `fps=${FPS}`, ...x264, `${build}/live/take.mp4`]);

// 3. One piece of picture per segment, then all of them in order.
for (const s of segments) {
  const out = `${build}/segments/${s.id}.mp4`;
  if (s.clip) {
    ffmpeg(['-ss', s.from.toFixed(3), '-t', s.length.toFixed(3), '-i', `${build}/live/take.mp4`, ...x264, out]);
  } else if (s.video) {
    ffmpeg(['-stream_loop', '-1', '-t', s.length.toFixed(3), '-i', VIDEOS[s.video], '-an',
      '-vf', 'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080', ...x264, out]);
  } else {
    ffmpeg(['-loop', '1', '-t', s.length.toFixed(3), '-i', `${build}/slides/${s.slide}.png`, ...x264, out]);
  }
}
writeFileSync(`${build}/segments/list.txt`, segments.map((s) => `file '${s.id}.mp4'`).join('\n') + '\n');
ffmpeg(['-f', 'concat', '-safe', '0', '-i', `${build}/segments/list.txt`, '-c', 'copy', `${build}/picture.mp4`]);

// 4. The narration, each part at its place.
const inputs = segments.flatMap((s) => ['-i', s.voice]);
const delays = segments.map((s, i) => `[${i}]adelay=${Math.round(s.voiceAt * 1000)}:all=1[a${i}]`);
const mix = `${segments.map((_, i) => `[a${i}]`).join('')}amix=inputs=${segments.length}:normalize=0,apad=whole_dur=${total.toFixed(3)}`;
ffmpeg([...inputs, '-filter_complex', `${delays.join(';')};${mix}`, '-c:a', 'aac', '-b:a', '192k', `${build}/voice.m4a`]);

// 5. Captions: short lines, timed by their share of each segment's narration. Tags sit at the top.
function lines(text) {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && (line.length + 1 + word.length > CAPTION_CHARS || /[.?!]$/.test(line) || (/[,:;]$/.test(line) && line.length > 30))) {
      out.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  return [...out, line];
}
const cues = segments.flatMap((s) => {
  const parts = lines(s.say);
  const chars = parts.reduce((n, p) => n + p.length, 0);
  let t = s.voiceAt;
  return parts.map((text) => {
    const end = t + (s.spoken * text.length) / chars;
    const cue = { start: t, end, text };
    t = end;
    return cue;
  });
});
const tags = segments.filter((s) => s.tag).map((s) => ({ start: s.start, end: s.start + (s.video ? s.length : TAG_SECONDS), text: s.tag }));
const stamp = (t, sep) => {
  const ms = Math.round(t * 1000);
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return sep === '.' ? `${h}:${pad(m)}:${pad(s)}.${pad(Math.floor((ms % 1000) / 10))}` : `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
};
writeFileSync(`${build}/captions.srt`, cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n'));
writeFileSync(`${build}/captions.ass`, `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Avenir Next Condensed,42,&H00FFFFFF,&H00FFFFFF,&H281F2A14,&H281F2A14,1,0,0,0,100,100,0,0,3,10,0,2,40,40,26,1
Style: Tag,Avenir Next Condensed,32,&H00FFFFFF,&H00FFFFFF,&H281F2A14,&H281F2A14,1,0,0,0,100,100,0,0,3,9,0,8,40,40,92,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${[...cues.map((c) => ['Caption', c]), ...tags.map((c) => ['Tag', c])]
    .map(([style, c]) => `Dialogue: 0,${stamp(c.start, '.')},${stamp(c.end, '.')},${style},,0,0,0,,${c.text}`).join('\n')}
`);

// 6. Picture, voice and captions together.
ffmpeg(['-i', `${build}/picture.mp4`, '-i', `${build}/voice.m4a`, '-vf', `ass=${build}/captions.ass`,
  '-af', 'loudnorm=I=-16:TP=-1.5', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-shortest', `${build}/nightshift-demo.mp4`]);
console.log(`${build}/nightshift-demo.mp4: ${total.toFixed(1)} s`);
