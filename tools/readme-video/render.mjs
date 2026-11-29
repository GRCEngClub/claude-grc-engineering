#!/usr/bin/env node
// Renders tools/readme-video/index.html to an MP4, one frame at a time.
//
// Uses only Node built-ins: it starts a headless Chrome, drives it over the
// DevTools protocol, and pipes screenshots to ffmpeg. The soundtrack is synthesized
// by audio.mjs from the page's own timeline and muxed in.
//
//   node tools/readme-video/render.mjs [--out=readme-video.mp4] [--fps=60] [--from=0] [--to=28]
//   node tools/readme-video/render.mjs --still=12.5 --out=frame.png
//   node tools/readme-video/render.mjs --audio-only --out=soundtrack.wav
//
// Needs Chrome or Chromium (set CHROME_PATH if it is not found) and ffmpeg on PATH.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { synth } from './audio.mjs';

const HELP = `Render the README video.

Usage:
  node tools/readme-video/render.mjs [options]

Options:
  --out=<file>     Output file (default: readme-video.mp4 in the current directory)
  --fps=<n>        Frames per second (default: 60)
  --from=<s>       Start time in seconds (default: 0)
  --to=<s>         End time in seconds (default: the page's duration)
  --still=<s>      Write one PNG frame at this time instead of a video
  --audio-only     Write only the soundtrack, as a WAV
  --no-audio       Leave the soundtrack out (a partial --from/--to render never has one)
  --help           Show this help

Needs Chrome or Chromium (CHROME_PATH overrides detection) and ffmpeg on PATH.`;

const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] ?? true] : [a, true];
}));
if (args.help) { console.log(HELP); process.exit(0); }

const here = dirname(fileURLToPath(import.meta.url));
const W = 1920, H = 1080;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ];
  const pw = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(pw)) {
    for (const d of readdirSync(pw).filter(d => d.startsWith('chromium-')).sort().reverse()) {
      candidates.push(join(pw, d, 'chrome-linux64', 'chrome'), join(pw, d, 'chrome-linux', 'chrome'));
    }
  }
  const found = candidates.find(existsSync);
  if (!found) throw new Error('Chrome not found. Set CHROME_PATH to a Chrome or Chromium binary.');
  return found;
}

const profile = mkdtempSync(join(tmpdir(), 'readme-video-'));
const chrome = spawn(findChrome(), [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1',
  '--force-color-profile=srgb', '--allow-file-access-from-files', `--window-size=${W},${H}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

// Stop the child processes and remove the temporary profile however the run ends. A signal does
// not fire 'exit' by default, so turn Ctrl-C and SIGTERM into a normal exit first.
const children = [chrome];
const cleanup = () => {
  for (const child of children) { try { child.kill('SIGKILL'); } catch {} }
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

const port = await new Promise((ok, fail) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//); if (m) ok(m[1]); });
  chrome.on('exit', c => fail(new Error(`Chrome exited (${c}) before it was ready:\n${buf}`)));
  setTimeout(() => fail(new Error('Timed out waiting for Chrome')), 20000);
});

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });

let seq = 0;
const pending = new Map(), waiters = new Map();
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { ok, fail } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
  } else if (msg.method && waiters.has(msg.method)) { waiters.get(msg.method)(msg.params); waiters.delete(msg.method); }
};
const send = (method, params = {}) => new Promise((ok, fail) => { const id = ++seq; pending.set(id, { ok, fail }); ws.send(JSON.stringify({ id, method, params })); });
const once = method => new Promise(ok => waiters.set(method, ok));
const evaluate = async expression => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
const loaded = once('Page.loadEventFired');
await send('Page.navigate', { url: pathToFileURL(join(here, 'index.html')).href + '?render=1' });
await loaded;
await evaluate('window.ready');
const duration = await evaluate('window.DURATION');
const shot = async t => {
  await evaluate(`window.seek(${t})`);
  return Buffer.from((await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data, 'base64');
};

const soundtrack = async () => synth(await evaluate('window.cues()'), duration);
if (args['audio-only']) {
  const out = resolve(args.out || 'readme-video.wav');
  writeFileSync(out, await soundtrack());
  console.log(out);
  process.exit(0);
}

if (args.still !== undefined) {
  const out = resolve(args.out || 'readme-video-frame.png');
  writeFileSync(out, await shot(+args.still));
  console.log(out);
  process.exit(0);
}

const fps = +(args.fps || 60), from = +(args.from || 0), to = +(args.to || duration);
const out = resolve(args.out || 'readme-video.mp4');
const sound = !args['no-audio'] && from === 0 && to === duration ? join(profile, 'soundtrack.wav') : null;
if (sound) writeFileSync(sound, await soundtrack());
const ffmpeg = spawn('ffmpeg', [
  '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
  ...(sound ? ['-i', sound, '-c:a', 'aac', '-b:a', '192k'] : []),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out,
], { stdio: ['pipe', 'inherit', 'inherit'] });
children.push(ffmpeg);
const done = new Promise((ok, fail) => ffmpeg.on('exit', c => c === 0 ? ok() : fail(new Error(`ffmpeg exited ${c}`))));

const total = Math.round((to - from) * fps);
const started = Date.now();
for (let i = 0; i < total; i++) {
  const png = await shot(from + i / fps);
  if (!ffmpeg.stdin.write(png)) await new Promise(r => ffmpeg.stdin.once('drain', r));
  if (i % fps === 0) process.stderr.write(`\r${i}/${total} frames`);
}
ffmpeg.stdin.end();
await done;
process.stderr.write(`\r${total}/${total} frames in ${((Date.now() - started) / 1000).toFixed(0)}s\n`);
console.log(out);
process.exit(0);
