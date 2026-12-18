---
name: lyric-mv
description: >-
  Generate watermark-free 4K (16:9 or 9:16) kinetic-typography / motion-graphics
  lyric MVs from a song title, artist, or local audio file. Automatically searches
  for accompaniment-first audio via yt-dlp, fetches synced LRC lyrics, extracts real
  36-band audio spectrum for instrumental interludes, renders multi-theme vector
  typography (6 distinct visual themes, 15 motifs, stage-ready Frame-0 poster) via
  parallel headless Chrome + FFmpeg, and supports fast lossless GOP patching.
---

# Lyric MV

Procedurally generate native 4K vector kinetic-typography lyric videos with zero watermarks, zero stroke-overlap artifacts, and frame-accurate music synchronization.

> **Path note**: Resolve all relative paths below (such as `scripts/fetch_song.py`) relative to this skill's directory (the folder containing this `SKILL.md`). For example, set `SKILL_DIR` to the installed path of `lyric-mv` (e.g., `~/.agents/skills/lyric-mv`, `~/.claude/skills/lyric-mv`, `~/.codex/skills/lyric-mv`, `~/.gemini/config/skills/lyric-mv`, etc.).

## Resources & Scripts

- [scripts/fetch_song.py](./scripts/fetch_song.py) — Downloads accompaniment-first audio (`yt-dlp`), fetches synced LRC (`LRCLIB`), extracts 36-band DFT interlude spectrum, and generates `song_config.js` + `scene.html`.
- [scripts/render_engine.mjs](./scripts/render_engine.mjs) — Drives parallel headless Chrome workers + FFmpeg (`--preview`, `--sample`, `--patch`, or full 4K render).
- [resources/engine_template.html](./resources/engine_template.html) — Multi-theme HTML5 Canvas 4K kinetic-typography engine.
- [references/themes_and_motifs.md](./references/themes_and_motifs.md) — Reference for the 6 visual themes, 15 animation motifs, and `song_config.js` schema.

## Workflow

### 1. Gather Inputs (Only Ask What's Missing)
- **Required**: Song name (`--query`) or local audio (`--local-audio`).
- **Defaults** (do not over-ask): `--prefer accompaniment`, `--aspect 16:9` (`3840x2160`), `--theme auto`, `--fps 30`.
- **Optional stage credits**: `--performer-class`, `--performer-names`, `--eyebrow`, `--wire-title`, `--show-interlude-credits`.

### 2. Fetch Audio, Synced Lyrics & Audio Spectrum
Create a working subdirectory (e.g., `./mv_build/`) in the current project and run `fetch_song.py`:

```bash
python3 "$SKILL_DIR/scripts/fetch_song.py" \
  --query "<song>" \
  --artist "<artist>" \
  --prefer accompaniment \
  --theme auto \
  --aspect 16:9 \
  --out-dir "./mv_build"
```

- **Local files**: Pass `--local-audio <path>` and/or `--lrc <path>` if you already have an audio/video track or local `.lrc` file.
- **Audio fallback check**: Inspect stdout for `AUDIO_SOURCE_TYPE`:
  - `accompaniment`: Found instrumental/KTV track. Check `LRC_MATCH` `delta` (seconds). If `|delta| > 2.5s`, run a quick 15–18s `--sample` to verify whether `--lrc-offset` is needed.
  - `original_fallback`: No clean accompaniment was found online; inform the user transparently that the original vocal track was used (or ask if they have a local accompaniment file to pass via `--local-audio`).

### 3. Visual Inspection Gate (Mandatory Before Full Render)
Run the fast keyframe preview:

```bash
node "$SKILL_DIR/scripts/render_engine.mjs" \
  --scene "./mv_build/scene.html" \
  --preview "./mv_build/preview"
```

Inspect all 3 generated images before launching a full render:
1. `frame_0.png` — Verify Frame 0 is full-brightness (never faded out), centered, and shows the song title and optional performer badge cleanly.
2. `glyph_zoom.png` — Verify 1:1 native-4K strokes are cleanly separated with zero overlap on dense CJK glyphs and rare characters.
3. `preview_3x3.png` — Verify theme contrast, margins, no text clipping, and interlude spectrum layout.

Optionally, if timing alignment is uncertain (e.g. accompaniment vs. original LRC), render a short 15–20s synced sample clip first:

```bash
node "$SKILL_DIR/scripts/render_engine.mjs" \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./mv_build/sample.mp4" \
  --sample <first_lyric_sec> 18
```

### 4. Customize Theme or Choreography (Optional)
If the user requests a different mood/palette, or tweaks to specific lines/timings:
- Edit `./mv_build/song_config.js` (`theme`, `meta`, or individual `timeline` entries — see [references/themes_and_motifs.md](./references/themes_and_motifs.md)).
- Re-run `--preview` to confirm the updated look.

### 5. Full 4K Render (Parallel Workers)
Run the full 4K render (4 parallel headless Chrome workers piped into `libx264` + audio mux):

```bash
node "$SKILL_DIR/scripts/render_engine.mjs" \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./<song>_4K.mp4"
```

### 6. Fast Lossless Hot-Patching (For Follow-up Edits)
When the user asks to change only the intro, Frame 0, or an interlude after the full video exists, edit `song_config.js` (or `scene.html`) and run `--patch <startSec> <endSec>` to re-render only the IDR-enclosed range and losslessly splice it back in:

```bash
node "$SKILL_DIR/scripts/render_engine.mjs" \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./<song>_4K.mp4" \
  --patch <startSec> <endSec>
```

### 7. Final Verification
Always verify the final output before reporting:
1. Run `ffprobe -v error -show_format -show_streams "./<song>_4K.mp4"` and `ls -lh "./<song>_4K.mp4"` to confirm `3840x2160` (or `2160x3840`), `30 fps`, matching video/audio durations, and AAC stereo audio.
2. Visually spot-check Frame 0 and 2–3 timestamps from the final MP4, and share paths to both the final MP4 and `scene.html`.
