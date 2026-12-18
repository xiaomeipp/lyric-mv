#!/usr/bin/env node
/**
 * render_engine.mjs — Multi-worker headless Chrome -> FFmpeg 4K renderer
 * Modes:
 *   --preview [dir]         Render frame_0.png, preview_3x3.png, glyph_zoom.png
 *   --sample <start> <dur>  Render a fast synced sample MP4 with audio slice
 *   --patch <start> <end>   Re-render only IDR-enclosed range and lossless-splice back into --out
 *   (default)               Full 4-worker parallel 4K render + audio mux
 */
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function parseArgs(argv) {
  const opts = { fps: 30, workers: 4, mode: 'full' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scene') opts.scene = path.resolve(argv[++i]);
    else if (a === '--audio') opts.audio = path.resolve(argv[++i]);
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
    else if (a === '--fps') opts.fps = Number(argv[++i]);
    else if (a === '--workers') opts.workers = Number(argv[++i]);
    else if (a === '--preview') {
      opts.mode = 'preview';
      if (argv[i + 1] && !argv[i + 1].startsWith('--')) opts.previewDir = path.resolve(argv[++i]);
    } else if (a === '--sample') {
      opts.mode = 'sample';
      opts.sampleStart = Number(argv[++i]);
      opts.sampleDur = Number(argv[++i]);
    } else if (a === '--patch') {
      opts.mode = 'patch';
      opts.patchStart = Number(argv[++i]);
      opts.patchEnd = Number(argv[++i]);
    }
  }
  if (!opts.scene || !fs.existsSync(opts.scene)) {
    throw new Error('Missing or invalid --scene <path/to/scene.html>');
  }
  return opts;
}

function findChrome() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }

  const home = os.homedir();
  const pwBases = [
    path.join(home, 'Library', 'Caches', 'ms-playwright'), // macOS
    path.join(home, '.cache', 'ms-playwright'),            // Linux
  ];
  if (process.env.LOCALAPPDATA) {
    pwBases.push(path.join(process.env.LOCALAPPDATA, 'ms-playwright')); // Windows
  }

  for (const pwDir of pwBases) {
    if (!fs.existsSync(pwDir)) continue;
    const dirs = fs.readdirSync(pwDir).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      const candidates = [
        path.join(pwDir, d, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(pwDir, d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
        path.join(pwDir, d, 'chrome-linux', 'chrome'),
        path.join(pwDir, d, 'chrome-linux64', 'chrome'),
        path.join(pwDir, d, 'chrome-win', 'chrome.exe'),
        path.join(pwDir, d, 'chrome-win64', 'chrome.exe'),
      ];
      for (const cand of candidates) {
        if (fs.existsSync(cand)) return cand;
      }
    }
  }

  const sysCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
  ];
  if (process.env.PROGRAMFILES) {
    sysCandidates.push(path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    sysCandidates.push(path.join(process.env.PROGRAMFILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  }
  if (process.env['PROGRAMFILES(X86)']) {
    sysCandidates.push(path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'));
  }

  for (const cand of sysCandidates) {
    if (fs.existsSync(cand)) return cand;
  }

  for (const cmd of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      const resolved = execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' })
        .trim()
        .split(/\r?\n/)[0];
      if (resolved && fs.existsSync(resolved)) return resolved;
    } catch {}
  }

  throw new Error(
    'No Chromium or Google Chrome binary found. Install Google Chrome, run `npx playwright install chromium`, or set CHROME_BIN.'
  );
}

const CHROME_BIN = findChrome();

function startChrome(workerId, width, height, tag) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `chrome-lrcmv-${tag}-w${workerId}-`));
  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    `--user-data-dir=${userDataDir}`,
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-pipe',
    `--window-size=${width},${height}`,
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  let buf = Buffer.alloc(0), nextId = 1;
  const pending = new Map(), waiters = new Map();

  chrome.stdio[4].on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    let idx;
    while ((idx = buf.indexOf(0)) !== -1) {
      const msg = JSON.parse(buf.subarray(0, idx).toString('utf8'));
      buf = buf.subarray(idx + 1);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && waiters.has(msg.method)) {
        const list = waiters.get(msg.method);
        waiters.delete(msg.method);
        list.forEach((fn) => fn(msg.params));
      }
    }
  });

  chrome.stderr.on('data', (d) => {
    const s = d.toString();
    if (s.includes('FATAL') || s.includes('Failed')) process.stderr.write(`[Chrome-${workerId}] ${s}`);
  });

  const send = (method, params = {}, sessionId = undefined) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      chrome.stdio[3].write(JSON.stringify(payload) + '\0');
    });

  const waitForEvent = (method) =>
    new Promise((resolve) => {
      if (!waiters.has(method)) waiters.set(method, []);
      waiters.get(method).push(resolve);
    });

  const close = () => {
    try { chrome.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  };

  return { chrome, close, send, waitForEvent };
}

async function initPage(sceneUrl, workerId, width, height, tag) {
  const { chrome, close, send, waitForEvent } = startChrome(workerId, width, height, tag);
  const { targetInfos } = await send('Target.getTargets');
  const page = targetInfos.find((t) => t.type === 'page');
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });

  await send('Page.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);

  const loadPromise = waitForEvent('Page.loadEventFired');
  await send('Page.navigate', { url: sceneUrl }, sessionId);
  await loadPromise;

  const infoRes = await send('Runtime.evaluate', {
    expression: `window.__HEADLESS_RENDER__ = true; document.fonts.ready.then(() => window.getEngineInfo());`,
    awaitPromise: true,
    returnByValue: true
  }, sessionId);

  async function renderJpgBuffer(t) {
    const res = await send('Runtime.evaluate', {
      expression: `window.renderFrameJpg(${t.toFixed(6)})`,
      returnByValue: true
    }, sessionId);
    return Buffer.from(res.result.value.slice('data:image/jpeg;base64,'.length), 'base64');
  }

  async function renderPngBuffer(t) {
    const res = await send('Runtime.evaluate', {
      expression: `window.renderFramePng(${t.toFixed(6)})`,
      returnByValue: true
    }, sessionId);
    return Buffer.from(res.result.value.slice('data:image/png;base64,'.length), 'base64');
  }

  return { chrome, close, info: infoRes.result.value, renderJpgBuffer, renderPngBuffer };
}

async function runPreview(opts) {
  const previewDir = opts.previewDir || path.join(path.dirname(opts.scene), 'preview');
  fs.mkdirSync(previewDir, { recursive: true });
  const sceneUrl = pathToFileURL(opts.scene).href;

  // Probe engine dimensions & timeline
  const probe = await initPage(sceneUrl, 'probe', 3840, 2160, 'prev');
  const { width, height, duration, timeline } = probe.info;
  probe.close();

  const { close, renderPngBuffer } = await initPage(sceneUrl, 'prev', width, height, 'prev');
  try {
    // 1. Frame 0
    const png0 = await renderPngBuffer(0.0);
    const raw0 = path.join(previewDir, 'frame_0_raw.png');
    const out0 = path.join(previewDir, 'frame_0.png');
    fs.writeFileSync(raw0, png0);
    const scaleW = width >= height ? 1920 : 1080;
    execFileSync('ffmpeg', ['-v', 'error', '-i', raw0, '-vf', `scale=${scaleW}:-2`, '-y', out0]);
    fs.unlinkSync(raw0);

    // 2. First lyric glyph 1:1 native 4K crop (checks stroke separation)
    const firstLyric = timeline.find((it) => it.text && !String(it.motif).startsWith('intro')) || { s: 1.0, e: 2.0 };
    const lyricT = firstLyric.s + Math.min(0.45, (firstLyric.e - firstLyric.s) * 0.5);
    const lyricPng = await renderPngBuffer(lyricT);
    const rawLyric = path.join(previewDir, 'lyric_raw.png');
    const glyphZoom = path.join(previewDir, 'glyph_zoom.png');
    fs.writeFileSync(rawLyric, lyricPng);
    const cw = Math.min(1200, width), ch = Math.min(680, height);
    execFileSync('ffmpeg', [
      '-v', 'error', '-i', rawLyric,
      '-vf', `crop=${cw}:${ch}:${Math.round((width - cw) / 2)}:${Math.round((height - ch) / 2)}`,
      '-y', glyphZoom
    ]);
    fs.unlinkSync(rawLyric);

    // 3. 9 representative keyframes across full timeline
    const stamps = [0.0];
    const interludeItem = timeline.find((it) => it.motif === 'interlude_stage');
    for (let k = 1; k <= 7; k++) stamps.push(Number(((duration * k) / 8.5).toFixed(2)));
    if (interludeItem) stamps[5] = Number((interludeItem.s + (interludeItem.e - interludeItem.s) * 0.6).toFixed(2));
    stamps.push(Number(Math.max(0.5, duration - 3.5).toFixed(2)));

    const files = [];
    for (let i = 0; i < 9; i++) {
      const p = await renderPngBuffer(stamps[i]);
      const fp = path.join(previewDir, `kf_${i}.png`);
      fs.writeFileSync(fp, p);
      files.push(fp);
    }

    const tileW = width >= height ? 960 : 540;
    const tileH = width >= height ? 540 : 960;
    const gridOut = path.join(previewDir, 'preview_3x3.png');
    const args = ['-v', 'error'];
    for (const f of files) args.push('-i', f);
    args.push(
      '-filter_complex',
      `[0:v]scale=${tileW}:${tileH}[k0];[1:v]scale=${tileW}:${tileH}[k1];[2:v]scale=${tileW}:${tileH}[k2];` +
      `[3:v]scale=${tileW}:${tileH}[k3];[4:v]scale=${tileW}:${tileH}[k4];[5:v]scale=${tileW}:${tileH}[k5];` +
      `[6:v]scale=${tileW}:${tileH}[k6];[7:v]scale=${tileW}:${tileH}[k7];[8:v]scale=${tileW}:${tileH}[k8];` +
      `[k0][k1][k2]hstack=3[r0];[k3][k4][k5]hstack=3[r1];[k6][k7][k8]hstack=3[r2];` +
      `[r0][r1][r2]vstack=3`,
      '-y', gridOut
    );
    execFileSync('ffmpeg', args);
    for (const f of files) fs.unlinkSync(f);

    console.log(`PREVIEW_FRAME_0=${out0}`);
    console.log(`PREVIEW_GLYPH_ZOOM=${glyphZoom}`);
    console.log(`PREVIEW_GRID=${gridOut}`);
  } finally {
    close();
  }
}

async function renderSegment(sceneUrl, segPath, workerId, startFrame, endFrame, fps, width, height, tag, progressArr) {
  const { close, renderJpgBuffer } = await initPage(sceneUrl, workerId, width, height, tag);
  const ff = spawn('ffmpeg', [
    '-y',
    '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p',
    '-r', String(fps), '-video_track_timescale', '15360',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-an', segPath
  ], { stdio: ['pipe', 'ignore', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr += d.toString(); });
  const ffExit = new Promise((resolve, reject) => {
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`seg_${workerId} ffmpeg code ${code}:\n${ffErr.slice(-800)}`))));
  });

  try {
    for (let f = startFrame; f < endFrame; f++) {
      const jpg = await renderJpgBuffer(f / fps);
      const ok = ff.stdin.write(jpg);
      if (!ok) await once(ff.stdin, 'drain');
      if (progressArr) progressArr[workerId] = f - startFrame + 1;
    }
    ff.stdin.end();
    await ffExit;
  } finally {
    close();
  }
}

function getAudioCodecArgs(audioPath) {
  try {
    const codec = execFileSync('ffprobe', [
      '-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name', '-of', 'default=nw=1:nk=1', audioPath
    ], { encoding: 'utf8' }).trim();
    if (codec === 'aac') return ['-c:a', 'copy'];
  } catch {}
  return ['-c:a', 'aac', '-b:a', '192k'];
}

async function runFullOrSample(opts) {
  if (!opts.audio || !opts.out) throw new Error('Both --audio and --out are required');
  const sceneUrl = pathToFileURL(opts.scene).href;
  const probe = await initPage(sceneUrl, 'probe', 3840, 2160, 'meta');
  const { width, height, duration } = probe.info;
  probe.close();

  const fps = opts.fps;
  const isSample = opts.mode === 'sample';
  const startSec = isSample ? opts.sampleStart : 0;
  const renderDur = isSample ? Math.min(opts.sampleDur, duration - startSec) : duration;
  const startFrame = Math.round(startSec * fps);
  const totalFrames = Math.round(renderDur * fps);
  const endFrame = startFrame + totalFrames;

  const segDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lrcmv-segs-'));
  const progressArr = new Array(opts.workers).fill(0);
  const t0 = Date.now();
  const perWorker = Math.ceil(totalFrames / opts.workers);

  const timer = setInterval(() => {
    const done = progressArr.reduce((a, b) => a + b, 0);
    console.log(`Progress: ${((done / totalFrames) * 100).toFixed(1)}% (${done}/${totalFrames}, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }, 10000);

  const segPaths = [];
  try {
    const tasks = [];
    for (let w = 0; w < opts.workers; w++) {
      const sf = startFrame + w * perWorker;
      const ef = Math.min(endFrame, startFrame + (w + 1) * perWorker);
      if (sf < ef) {
        const sp = path.join(segDir, `seg_${w}.mp4`);
        segPaths.push(sp);
        tasks.push(renderSegment(sceneUrl, sp, w, sf, ef, fps, width, height, isSample ? 'samp' : 'full', progressArr));
      }
    }
    await Promise.all(tasks);
  } finally {
    clearInterval(timer);
  }

  const concatTxt = path.join(segDir, 'concat.txt');
  fs.writeFileSync(concatTxt, segPaths.map((p) => `file '${p}'`).join('\n') + '\n');

  const ffArgs = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', concatTxt];
  if (isSample) {
    ffArgs.push('-ss', String(startSec), '-t', String(renderDur), '-i', opts.audio);
    ffArgs.push('-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy');
    ffArgs.push('-af', `afade=t=out:st=${Math.max(0, renderDur - 0.3).toFixed(2)}:d=0.3`, '-c:a', 'aac', '-b:a', '192k', '-shortest');
  } else {
    ffArgs.push('-i', opts.audio, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...getAudioCodecArgs(opts.audio));
  }
  ffArgs.push('-movflags', '+faststart', opts.out);

  execFileSync('ffmpeg', ffArgs);
  fs.rmSync(segDir, { recursive: true, force: true });
  console.log(`RENDER_DONE=${opts.out} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

async function runPatch(opts) {
  if (!opts.audio || !opts.out || !fs.existsSync(opts.out)) {
    throw new Error('--patch requires existing --out and --audio');
  }
  const sceneUrl = pathToFileURL(opts.scene).href;
  const probe = await initPage(sceneUrl, 'probe', 3840, 2160, 'patchmeta');
  const { width, height } = probe.info;
  probe.close();

  const fps = opts.fps;
  const origFrames = Number(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames',
    '-of', 'default=nw=1:nk=1', opts.out
  ], { encoding: 'utf8' }).trim());

  const keyframes = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-skip_frame', 'nokey',
    '-show_entries', 'frame=pts_time', '-of', 'csv=p=0', opts.out
  ], { encoding: 'utf8' }).trim().split(/\s+/).map(Number).filter((n) => !Number.isNaN(n));

  let kStart = 0;
  for (const k of keyframes) {
    if (k <= opts.patchStart + 0.001) kStart = k;
  }
  let kEnd = null;
  for (const k of keyframes) {
    if (k >= opts.patchEnd - 0.001) { kEnd = k; break; }
  }

  const startFrame = Math.round(kStart * fps);
  const endFrame = kEnd !== null ? Math.round(kEnd * fps) : origFrames;
  const patchTotal = endFrame - startFrame;
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lrcmv-patch-'));

  console.log(`Patching IDR range ${kStart.toFixed(3)}s..${(endFrame / fps).toFixed(3)}s (frames ${startFrame}..${endFrame - 1}) across ${opts.workers} workers...`);
  const perWorker = Math.ceil(patchTotal / opts.workers);
  const midSegs = [];
  const tasks = [];
  for (let w = 0; w < opts.workers; w++) {
    const sf = startFrame + w * perWorker;
    const ef = Math.min(endFrame, startFrame + (w + 1) * perWorker);
    if (sf < ef) {
      const sp = path.join(workDir, `mid_${w}.mp4`);
      midSegs.push(sp);
      tasks.push(renderSegment(sceneUrl, sp, w, sf, ef, fps, width, height, 'patch', null));
    }
  }
  await Promise.all(tasks);

  const allParts = [];
  if (startFrame > 0) {
    const partA = path.join(workDir, 'part_a.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', opts.out, '-frames:v', String(startFrame), '-c:v', 'copy', '-an', partA]);
    allParts.push(partA);
  }
  allParts.push(...midSegs);
  if (endFrame < origFrames) {
    const partB = path.join(workDir, 'part_b.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', kEnd.toFixed(6), '-i', opts.out, '-c:v', 'copy', '-an', partB]);
    allParts.push(partB);
  }

  const concatTxt = path.join(workDir, 'concat.txt');
  fs.writeFileSync(concatTxt, allParts.map((p) => `file '${p}'`).join('\n') + '\n');

  const patchedTmp = opts.out + '.patched.mp4';
  execFileSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', concatTxt,
    '-i', opts.audio, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...getAudioCodecArgs(opts.audio),
    '-movflags', '+faststart', patchedTmp
  ]);

  const newFrames = Number(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames',
    '-of', 'default=nw=1:nk=1', patchedTmp
  ], { encoding: 'utf8' }).trim());
  if (newFrames !== origFrames) {
    fs.rmSync(patchedTmp, { force: true });
    throw new Error(`Patch frame mismatch: expected ${origFrames}, got ${newFrames}`);
  }

  fs.renameSync(patchedTmp, opts.out);
  fs.rmSync(workDir, { recursive: true, force: true });
  console.log(`PATCH_DONE=${opts.out} (nb_frames=${newFrames})`);
}

const opts = parseArgs(process.argv);
if (opts.mode === 'preview') runPreview(opts).catch((e) => { console.error(e); process.exit(1); });
else if (opts.mode === 'patch') runPatch(opts).catch((e) => { console.error(e); process.exit(1); });
else runFullOrSample(opts).catch((e) => { console.error(e); process.exit(1); });
