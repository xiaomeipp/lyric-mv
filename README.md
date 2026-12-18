English | [简体中文](./README.zh-CN.md)

# lyric-mv

> Procedurally generate watermark-free **4K (`16:9` / `9:16`)** kinetic-typography & motion-graphics lyric videos from a song title, artist, or local audio file — built as an open [Agent Skill](https://agentskills.io) and standalone CLI pipeline.

---

## Demo Clips

> Rendered natively at **4K (`3840×2160` @ 30 fps)** using the `electric_blue` theme and lossless accompaniment audio (downscaled below for fast README preview; click any MP4 link to watch/download with audio).

| Segment | Inline Preview | Highlights & Audio Clip |
| :--- | :---: | :--- |
| **Intro Title → Verse 1** | ![Intro to Verse 1](./assets/demo_intro_verse.gif) | 3D wireframe `intro_title` transitioning into kinetic `black_pop`, `alt_ribbon`, `dark_hold`, and `alt_spin_out` lyric cuts.<br>[🎬 Watch / Download 720p MP4 (1.5 MB)](./assets/demo_intro_verse.mp4) |
| **Chorus Multi-Motif Combo** | ![Chorus Combo](./assets/demo_chorus.gif) | High-energy rapid motif switches synced to chorus beats (`black_pop` → `alt_ribbon` → `dark_echo` → `alt_stack` → `minimal_ribbon`).<br>[🎬 Watch / Download 720p MP4 (1.5 MB)](./assets/demo_chorus.mp4) |
| **36-Band Interlude → Verse 2** | ![36-Band Interlude](./assets/demo_interlude.gif) | Real 36-band 72-bar circular DFT audio visualizer (`interlude_stage`), sweeping ribbon, 4-beat countdown cues, and seamless drop into Verse 2.<br>[🎬 Watch / Download 720p MP4 (2.3 MB)](./assets/demo_interlude.mp4) |

---

## Features

- **Zero Watermarks & Native 4K Vector Canvas**: Renders sharp `3840×2160` (16:9 landscape) or `2160×3840` (9:16 portrait) frames directly via HTML5 Canvas + Headless Chrome — never re-upscaling blurry footage.
- **Accompaniment-First Audio Acquisition**: Automatically searches and downloads instrumental/KTV backing tracks first via `yt-dlp`, with transparent fallback to original audio when no accompaniment is found (or pass your own `--local-audio`).
- **Synced Lyrics + Real 36-Band DFT Spectrum**: Fetches timestamped `.lrc` lyrics via [LRCLIB](https://lrclib.net/) (or accepts local `.lrc` files), computes energy curves, and extracts a real 36-band 72-bar circular audio visualizer for instrumental interludes.
- **Crisp CJK & Latin Typography**: Pure filled vector glyphs without outer outline bloat, preventing stroke-merging artifacts on dense Chinese characters.
- **6 Visual Themes × 15 Animation Motifs**: Automatically selects a theme based on song keywords and audio energy, or lets you pick/customize `song_config.js` freely.
- **Parallel Rendering & Lossless GOP Hot-Patching**: 4 parallel headless Chrome workers piped into FFmpeg (`libx264` + lossless AAC audio mux), plus `--patch <start> <end>` to re-render only IDR-enclosed ranges when tweaking an intro or interlude.

---

## Architecture

```text
Song Title / Local Audio (+ Optional LRC)
                 │
                 ▼
     [ scripts/fetch_song.py ]
       ├─ yt-dlp (accompaniment-first) + LRCLIB synced lyrics
       ├─ 16 kHz PCM RMS energy + 36-band DFT interlude spectrum
       └─ Generates ./mv_build/song_config.js + ./mv_build/scene.html
                 │
                 ▼
     [ scripts/render_engine.mjs ]
       ├─ --preview   → frame_0.png, glyph_zoom.png, preview_3x3.png
       ├─ --sample    → quick synced 15–20s verification clip
       ├─ (default)   → 4 parallel Chrome workers → FFmpeg libx264 4K MP4
       └─ --patch     → IDR-aligned lossless splice for fast edits
```

---

## Visual Themes & Motifs

| Theme ID | Mood / Best For | Palette (Dark / Alt / Accent) |
| :--- | :--- | :--- |
| `electric_blue` | Upbeat pop, light rock | `#000000` / `#1B89FF` / `#38B6FF` |
| `cyber_neon` | Electronic, synthwave, dance | `#090314` / `#FF2A85` / `#00F0FF` |
| `warm_folk` | Acoustic, campus folk, ballad | `#161310` / `#D98A1C` / `#F5A623` |
| `crimson_rock` | Rock, hip-hop, high-energy | `#050505` / `#E61E2A` / `#FF2233` |
| `mint_soda` | Bright summer, sweet pop | `#F4FBF8` / `#00B894` / `#0984E3` |
| `ink_guofeng` | Chinese traditional, guofeng | `#F2ECE1` / `#B8292F` / `#5A4F45` |

Includes 15+ timeline motifs (`intro_poster`, `intro_title`, `black_pop`, `alt_ribbon`, `dark_echo`, `alt_whip`, `dark_hold`, `alt_stack`, `dark_slam`, `alt_spin_out`, `minimal_ribbon`, `dark_arc`, `bridge_lyric`, `lyric_fade`, `geo_break`, `interlude_stage`, `outro_fade`). See [references/themes_and_motifs.md](./references/themes_and_motifs.md) for details.

---

## Prerequisites

Make sure the following runtime tools are installed and available on your `PATH`:

- **Node.js** `>= 18`
- **Python** `>= 3.9` (standard library only, no `pip install` needed for core scripts)
- **FFmpeg & FFprobe**
- **yt-dlp** (required only when searching/downloading online audio; optional if using `--local-audio`)
- **Google Chrome / Chromium** (or Playwright's Chromium binary via `npx playwright install chromium`; or set `CHROME_BIN`)

<details>
<summary>Quick Install Commands by OS (macOS / Linux / Windows)</summary>

**macOS (Homebrew):**
```bash
brew install node python ffmpeg yt-dlp
brew install --cask google-chrome   # or: npx playwright install chromium
```

**Ubuntu / Debian:**
```bash
sudo apt-get update
sudo apt-get install -y nodejs npm python3 ffmpeg chromium-browser
python3 -m pip install --user yt-dlp
```

**Windows (winget):**
```powershell
winget install OpenJS.NodeJS.LTS Python.Python.3.12 Gyan.FFmpeg yt-dlp.yt-dlp Google.Chrome
```

</details>

---

## Installation for AI Agents

### Option 1: Universal Skills CLI (Recommended)

Works with Antigravity, Claude Code, Codex, Cursor, Gemini CLI, OpenCode, Windsurf, and other Agent Skills-compatible tools:

```bash
# Interactive install (choose agents & project/global scope)
npx skills add xiaomeipp/lyric-mv

# Install globally for supported agents without prompts
npx skills add xiaomeipp/lyric-mv -g -y
```

### Option 2: Manual / Git Clone Installation per Agent

Clone directly into your preferred agent's **global** or **project-local** skills directory:

| Agent | Global Install Path (All Projects) | Project-Local Path (Current Repo) |
| :--- | :--- | :--- |
| **Antigravity** | `~/.gemini/config/skills/lyric-mv` | `.agents/skills/lyric-mv` |
| **Claude Code** | `~/.claude/skills/lyric-mv` | `.claude/skills/lyric-mv` |
| **OpenAI Codex CLI** | `~/.codex/skills/lyric-mv` *(or `~/.agents/skills/lyric-mv`)* | `.agents/skills/lyric-mv` |
| **Cursor** | `~/.cursor/skills/lyric-mv` | `.cursor/skills/lyric-mv` |
| **Gemini CLI** | `~/.gemini/skills/lyric-mv` | `.gemini/skills/lyric-mv` |
| **OpenCode / Windsurf / Cline / Agent Skills Standard** | `~/.agents/skills/lyric-mv` | `.agents/skills/lyric-mv` |

Example manual commands:

```bash
# Antigravity (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.gemini/config/skills/lyric-mv

# Claude Code (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.claude/skills/lyric-mv

# Codex CLI (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.codex/skills/lyric-mv

# Cursor (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.cursor/skills/lyric-mv

# Gemini CLI (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.gemini/skills/lyric-mv

# OpenCode / Windsurf / Cline / Universal .agents standard (global)
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.agents/skills/lyric-mv

# Any project-local workspace (e.g. .agents/skills/lyric-mv)
git clone https://github.com/xiaomeipp/lyric-mv.git .agents/skills/lyric-mv
```

After cloning, start a new session in your agent (or reload skills) — `lyric-mv` will be discovered automatically via `SKILL.md`.

---

## Using with Any AI Agent (Example Prompts)

Just talk to your agent in natural language:

- **By song title (accompaniment-first, auto theme):**
  - *"Use `lyric-mv` to generate a 4K lyric MV for 'First Day' by Stefanie Sun."*
  - *"帮我用 `lyric-mv` 做一个《晴天》的 4K 歌词 MV，优先找伴奏版。"*
- **Custom visual theme & portrait 9:16:**
  - *"Create a 9:16 vertical lyric MV for 'Starlight' using the `cyber_neon` theme."*
  - *"生成一个竖屏 9:16 4K 版本的《青花瓷》歌词视频，用国风 `ink_guofeng` 主题。"*
- **Stage performance credits on the Frame-0 poster:**
  - *"Make a 4K accompaniment MV for 'Counting Stars', eyebrow 'ANNUAL GALA 2026', performer 'Class 3 · Alex & Sam'."*
- **Using local audio & lyrics files:**
  - *"Generate a 4K `warm_folk` MV from `./demo.m4a` and `./demo.lrc`."*
- **Fast hot-patch after the full video is rendered:**
  - *"Update only the Frame-0 title card in the generated 4K video without re-rendering the whole song."*

---

## Standalone CLI Usage (Without an Agent)

You can also run the pipeline directly from any terminal:

### 1. Fetch Audio, Synced Lyrics & Build Scene

```bash
python3 /path/to/lyric-mv/scripts/fetch_song.py \
  --query "Starlight" \
  --artist "Muse" \
  --prefer accompaniment \
  --theme auto \
  --aspect 16:9 \
  --out-dir "./mv_build"
```

Common flags:
- `--local-audio <file>` / `--lrc <file>` — Use local media or local `.lrc` instead of online lookup
- `--lrc-offset <sec>` — Shift all LRC timestamps (e.g. `1.5` or `-0.8`)
- `--theme <id>` — `auto`, `electric_blue`, `cyber_neon`, `warm_folk`, `crimson_rock`, `mint_soda`, `ink_guofeng`
- `--aspect <ratio>` — `16:9` (`3840×2160`) or `9:16` (`2160×3840`)
- `--eyebrow`, `--wire-title`, `--performer-class`, `--performer-names`, `--show-interlude-credits`

### 2. Inspect Keyframes (`--preview`)

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --preview "./mv_build/preview"
```

Generates `frame_0.png`, `glyph_zoom.png` (1:1 native 4K crop to verify CJK glyph clarity), and `preview_3x3.png`.

### 3. Optional Sync Check (`--sample`)

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./mv_build/sample.mp4" \
  --sample 20 18
```

### 4. Full 4K Render

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./Starlight_4K.mp4"
```

### 5. Fast Lossless Hot-Patch (`--patch`)

After editing `./mv_build/song_config.js` or `./mv_build/scene.html`, re-render only the edited seconds and splice losslessly at IDR boundaries:

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./Starlight_4K.mp4" \
  --patch 0 18
```

---

## Notice & License

- **Audio & Lyrics Copyright**: This tool automates local rendering using publicly queried metadata (`LRCLIB`) and user-specified audio (`yt-dlp` or local files). Please ensure you hold appropriate rights or permissions for any audio/lyrics you process or distribute, and use generated outputs in compliance with local copyright laws (e.g., personal study, offline stage backing, or licensed works).
- **License**: Released under the [MIT License](./LICENSE).
