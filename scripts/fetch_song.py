#!/usr/bin/env python3
"""
fetch_song.py — Acquire accompaniment-first audio, synced LRC lyrics,
real 36-band interlude audio spectrum, and generate a themed 4K MG song_config.js + scene.html.
"""
import argparse
import json
import math
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

SKILL_ROOT = Path(__file__).resolve().parent.parent
ENGINE_TEMPLATE = SKILL_ROOT / "resources" / "engine_template.html"

LRC_LINE_RE = re.compile(r"((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)")
LRC_TAG_RE = re.compile(r"\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]")
CREDIT_RE = re.compile(r"^(作词|作曲|编曲|制作人|混音|母带|吉他|贝斯|鼓|和声|录音|监制|词|曲)\s*[:：]")

ACCOMP_KEYWORDS = ("伴奏", "ktv", "消音", "karaoke", "instrumental", "off vocal", "backing track", "纯音乐")


def find_ytdlp() -> str:
    candidates = [
        os.environ.get("YTDLP_BIN"),
        shutil.which("yt-dlp"),
        os.path.expanduser("~/.local/bin/yt-dlp"),
        "/opt/homebrew/bin/yt-dlp",
        "/usr/local/bin/yt-dlp",
    ]
    for cand in candidates:
        if cand and os.path.isfile(cand):
            return cand
    raise RuntimeError(
        "yt-dlp not found. Install it via `brew install yt-dlp`, `pipx install yt-dlp`, "
        "`winget install yt-dlp.yt-dlp`, or set YTDLP_BIN=/path/to/yt-dlp."
    )


def download_audio(query: str, artist: str, prefer: str, out_dir: Path) -> tuple[Path, str]:
    ytdlp = find_ytdlp()
    base = f"{query} {artist}".strip()

    if prefer == "accompaniment":
        searches = [
            (f"ytsearch5:{base} 伴奏 KTV", "accompaniment"),
            (f"ytsearch5:{base} instrumental karaoke", "accompaniment"),
            (f"ytsearch3:{base}", "original_fallback"),
        ]
    else:
        searches = [
            (f"ytsearch5:{base}", "original"),
            (f"ytsearch3:{base} official audio", "original"),
        ]

    chosen_url = None
    chosen_title = ""
    chosen_type = "original"

    for search_expr, mode_tag in searches:
        cmd = [ytdlp, "--dump-json", "--flat-playlist", "--no-warnings", search_expr]
        proc = subprocess.run(cmd, capture_output=True, text=True)
        if proc.returncode != 0 or not proc.stdout.strip():
            continue
        candidates = []
        for line in proc.stdout.strip().splitlines():
            try:
                info = json.loads(line)
            except json.JSONDecodeError:
                continue
            dur = info.get("duration") or 0
            if dur and (dur < 60 or dur > 600):
                continue
            title = info.get("title") or ""
            url = info.get("url") or info.get("webpage_url") or (
                f"https://www.youtube.com/watch?v={info['id']}" if info.get("id") else None
            )
            if not url:
                continue
            title_l = title.lower()
            score = 0
            if mode_tag == "accompaniment":
                if any(k in title_l for k in ACCOMP_KEYWORDS):
                    score += 10
                if query.lower() in title_l:
                    score += 4
                if artist and artist.lower() in title_l:
                    score += 2
            else:
                if query.lower() in title_l:
                    score += 4
                if artist and artist.lower() in title_l:
                    score += 3
                if any(k in title_l for k in ACCOMP_KEYWORDS):
                    score -= 3
            candidates.append((score, dur, title, url))

        if candidates:
            candidates.sort(key=lambda x: x[0], reverse=True)
            best_score, _, chosen_title, chosen_url = candidates[0]
            # If searching accompaniment failed to match any accomp keyword, keep trying next search before fallback
            if mode_tag == "accompaniment" and best_score < 10:
                continue
            chosen_type = mode_tag
            break

    if not chosen_url:
        raise RuntimeError(f"No suitable audio found on yt-dlp for query: {base}")

    out_tmpl = str(out_dir / "audio.%(ext)s")
    dl_cmd = [
        ytdlp,
        "-f", "bestaudio[ext=m4a]/bestaudio",
        "-x", "--audio-format", "m4a", "--audio-quality", "0",
        "--no-playlist", "--no-warnings",
        "-o", out_tmpl,
        chosen_url,
    ]
    subprocess.check_call(dl_cmd)
    audio_files = sorted(out_dir.glob("audio.*"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not audio_files:
        raise RuntimeError("yt-dlp finished but no audio.* file was produced")
    print(f"AUDIO_SOURCE_TYPE={chosen_type}")
    print(f"AUDIO_TITLE={chosen_title}")
    return audio_files[0], chosen_type


def fetch_lrc_lrclib(query: str, artist: str, target_dur: float, out_dir: Path) -> Path | None:
    q = urllib.parse.quote(f"{query} {artist}".strip())
    url = f"https://lrclib.net/api/search?q={q}"
    req = urllib.request.Request(url, headers={"User-Agent": "LyricMV/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            items = json.loads(resp.read().decode("utf-8"))
    except Exception as e:
        print(f"WARN: LRCLIB lookup failed: {e}", file=sys.stderr)
        return None

    synced = [it for it in items if it.get("syncedLyrics")]
    if not synced:
        return None

    # Prefer closest duration match to our audio
    synced.sort(key=lambda it: abs((it.get("duration") or target_dur) - target_dur))
    best = synced[0]
    lrc_dur = best.get("duration") or 0
    print(f"LRC_MATCH={best.get('trackName')} - {best.get('artistName')} (lrc_dur={lrc_dur}s, delta={lrc_dur - target_dur:+.1f}s)")
    lrc_path = out_dir / "lyrics.lrc"
    lrc_path.write_text(best["syncedLyrics"], encoding="utf-8")
    return lrc_path


def parse_lrc(lrc_path: Path, offset_sec: float, total_dur: float) -> list[dict]:
    entries = []
    for raw_line in lrc_path.read_text(encoding="utf-8", errors="ignore").splitlines():
        m = LRC_LINE_RE.match(raw_line.strip())
        if not m:
            continue
        tags_str, text = m.group(1), m.group(2).strip()
        if not text or CREDIT_RE.match(text):
            continue
        for tm in LRC_TAG_RE.finditer(tags_str):
            mins = int(tm.group(1))
            secs = int(tm.group(2))
            frac_raw = tm.group(3) or "0"
            frac = int(frac_raw) / (10 ** len(frac_raw))
            t = mins * 60.0 + secs + frac + offset_sec
            if 0.0 <= t < total_dur - 0.3:
                entries.append({"s": round(t, 3), "text": text})

    entries.sort(key=lambda x: x["s"])
    # Deduplicate identical timestamps
    dedup = []
    for e in entries:
        if dedup and abs(e["s"] - dedup[-1]["s"]) < 0.08:
            continue
        dedup.append(e)

    for i, e in enumerate(dedup):
        nxt = dedup[i + 1]["s"] if i + 1 < len(dedup) else min(total_dur - 1.5, e["s"] + 4.5)
        e["e"] = round(min(nxt, e["s"] + 6.5), 3)
        e["next_s"] = round(nxt, 3)
    return dedup


def probe_duration(media_path: Path) -> float:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", str(media_path)
    ], text=True).strip()
    return float(out)


def decode_pcm_16k(media_path: Path) -> list[float]:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(media_path),
        "-ac", "1", "-ar", "16000", "-f", "s16le", "-"
    ])
    samples = struct.unpack(f"<{len(raw) // 2}h", raw)
    return [s / 32768.0 for s in samples]


def compute_rms_curve(pcm: list[float], step_sec: float = 0.5, sr: int = 16000) -> list[float]:
    win = int(step_sec * sr)
    rms_list = []
    for i in range(0, len(pcm), win):
        seg = pcm[i:i + win]
        if not seg:
            break
        rms_list.append(math.sqrt(sum(s * s for s in seg) / len(seg)))
    return rms_list


def extract_interlude_spectrum(pcm: list[float], t_start: float, dur: float, fps: int = 30, sr: int = 16000) -> dict:
    n_frames = max(1, int(round(dur * fps)))
    n_win = 512
    n_bands = 36
    hann = [0.5 * (1.0 - math.cos(2.0 * math.pi * n / (n_win - 1))) for n in range(n_win)]
    freqs = [60.0 * ((5800.0 / 60.0) ** (b / (n_bands - 1))) for b in range(n_bands)]
    cos_tab = [[math.cos(2.0 * math.pi * f * n / sr) for n in range(n_win)] for f in freqs]
    sin_tab = [[math.sin(2.0 * math.pi * f * n / sr) for n in range(n_win)] for f in freqs]

    raw_frames = []
    for k in range(n_frames):
        t = t_start + k / fps
        center = int(round(t * sr))
        start = max(0, min(len(pcm) - n_win, center - n_win // 2))
        win = [pcm[start + n] * hann[n] for n in range(n_win)]
        spec = []
        for b in range(n_bands):
            ct, st = cos_tab[b], sin_tab[b]
            re_v = sum(win[n] * ct[n] for n in range(n_win))
            im_v = sum(win[n] * st[n] for n in range(n_win))
            mag = math.hypot(re_v, im_v) / n_win
            spec.append(math.log1p(mag * (45.0 + b * 2.2)))
        raw_frames.append({"b": sum(spec[:7]) / 7.0, "m": sum(spec[7:24]) / 17.0, "s": spec})

    def norm_smooth(vals):
        s = sorted(vals)
        lo = s[int(len(s) * 0.05)]
        hi = max(lo + 1e-6, s[int(len(s) * 0.98)])
        normed = [min(1.0, max(0.0, (v - lo) / (hi - lo))) for v in vals]
        out = [normed[0]]
        for i in range(1, len(normed)):
            a = 0.75 if normed[i] >= out[-1] else 0.25
            out.append(out[-1] + a * (normed[i] - out[-1]))
        return [round(v, 3) for v in out]

    b_sm = norm_smooth([f["b"] for f in raw_frames])
    m_sm = norm_smooth([f["m"] for f in raw_frames])
    s_sms = [norm_smooth([f["s"][b] for f in raw_frames]) for b in range(n_bands)]

    return {
        "tStart": round(t_start, 6),
        "fps": fps,
        "frames": [{"b": b_sm[k], "m": m_sm[k], "s": [s_sms[b][k] for b in range(n_bands)]} for k in range(n_frames)],
    }


def auto_pick_theme(query: str, rms_curve: list[float]) -> str:
    q = query.lower()
    if any(k in q for k in ("青花瓷", "兰亭序", "东风破", "红尘", "赤伶", "长安", "山水", "醉", "雪")):
        return "ink_guofeng"
    if any(k in q for k in ("霓虹", "夜", "电", "星", "未来", "disco", "cyber")):
        return "cyber_neon"
    if any(k in q for k in ("晴天", "七里香", "稻香", "民谣", "成都", "童年", "小幸运", "温柔")):
        return "warm_folk"
    if any(k in q for k in ("夏天", "汽水", "海", "风", "青春", "柠檬", "甜")):
        return "mint_soda"

    mean_rms = sum(rms_curve) / max(1, len(rms_curve))
    p85 = sorted(rms_curve)[int(len(rms_curve) * 0.85)] if rms_curve else 0.1
    if p85 > 0.20:
        return "crimson_rock"
    if mean_rms > 0.10:
        return "electric_blue"
    return "warm_folk"


def size_for_text(text: str) -> int:
    n = len(text.replace(" ", ""))
    if n <= 2:
        return 480
    if n <= 4:
        return 410
    if n <= 6:
        return 355
    if n <= 9:
        return 290
    return 240


def build_timeline(lyrics: list[dict], rms_curve: list[float], pcm: list[float], total_dur: float, theme: str, fps: int):
    timeline = []
    interlude_blocks = []
    p70_rms = sorted(rms_curve)[int(len(rms_curve) * 0.70)] if rms_curve else 0.12
    is_ballad = theme in ("warm_folk", "ink_guofeng")

    # 1. Intro
    first_s = lyrics[0]["s"] if lyrics else 8.0
    if first_s >= 7.0:
        split_t = round(first_s - 3.4, 3)
        timeline.append({"s": 0.0, "e": split_t, "motif": "intro_poster"})
        timeline.append({"s": split_t, "e": round(first_s, 3), "motif": "intro_title"})
    elif first_s > 0.2:
        timeline.append({"s": 0.0, "e": round(first_s, 3), "motif": "intro_poster"})

    # 2. Lyrics + Instrumental Interludes
    ribbons = ["arc", "low", "s_curve"]
    for idx, item in enumerate(lyrics):
        s, e, nxt, text = item["s"], item["e"], item["next_s"], item["text"]
        dur = e - s
        sz = size_for_text(text)

        # Energy at midpoint
        r_idx = min(len(rms_curve) - 1, max(0, int(((s + e) * 0.5) / 0.5)))
        energetic = (rms_curve[r_idx] >= p70_rms) if rms_curve else True

        if is_ballad:
            # Smoother choreography for folk / guofeng
            cycle = idx % 4
            if cycle == 0:
                timeline.append({"s": s, "e": e, "motif": "lyric_fade", "text": text, "size": sz})
            elif cycle == 1:
                timeline.append({"s": s, "e": e, "motif": "bridge_lyric", "text": text, "echo": f"({text})"})
            elif cycle == 2:
                timeline.append({"s": s, "e": e, "motif": "minimal_ribbon", "text": text, "size": sz, "ribbonVariant": ribbons[idx % 3]})
            else:
                timeline.append({"s": s, "e": e, "motif": "black_pop", "text": text, "size": sz})
        else:
            # Energetic kinetic typography combos
            pattern = idx % 5
            if energetic and dur >= 1.35 and pattern in (1, 3):
                # 3-shot rapid combo (whip -> hold -> stack OR ribbon -> echo -> spin)
                if pattern == 1:
                    t1 = round(s + dur * 0.28, 3)
                    t2 = round(s + dur * 0.62, 3)
                    timeline.append({"s": s, "e": t1, "motif": "alt_whip", "text": text, "size": sz})
                    timeline.append({"s": t1, "e": t2, "motif": "dark_hold", "text": text, "size": sz})
                    timeline.append({"s": t2, "e": e, "motif": "alt_stack", "text": text, "size": int(sz * 0.88)})
                else:
                    t1 = round(s + dur * 0.42, 3)
                    timeline.append({"s": s, "e": t1, "motif": "alt_ribbon", "text": text, "size": sz, "ribbonVariant": ribbons[idx % 3]})
                    timeline.append({"s": t1, "e": e, "motif": "dark_echo", "text": text, "size": int(sz * 0.92)})
            elif dur >= 1.15 and pattern == 2:
                t1 = round(s + min(0.32, dur * 0.28), 3)
                timeline.append({"s": s, "e": t1, "motif": "dark_slam", "text": text, "size": int(sz * 1.04), "angle": -12 if idx % 2 == 0 else -14})
                timeline.append({"s": t1, "e": e, "motif": "alt_spin_out", "text": text, "size": sz})
            elif pattern == 0:
                timeline.append({"s": s, "e": e, "motif": "black_pop", "text": text, "size": sz, "rotSpeed": 8 if energetic else 0})
            elif pattern == 4 and len(text.replace(" ", "")) >= 4:
                timeline.append({"s": s, "e": e, "motif": "dark_arc", "text": text, "size": sz})
            else:
                timeline.append({"s": s, "e": e, "motif": "minimal_ribbon", "text": text, "size": sz, "squashOut": True, "ribbonVariant": ribbons[idx % 3]})

        # Check gap to next lyric for instrumental interlude
        gap = nxt - e
        if gap >= 5.5:
            blk = extract_interlude_spectrum(pcm, e, gap, fps=fps)
            interlude_blocks.append(blk)
            timeline.append({"s": e, "e": nxt, "motif": "interlude_stage"})
        elif gap > 0.05:
            timeline.append({"s": e, "e": nxt, "motif": "geo_break" if energetic else "lyric_fade", "text": text, "size": sz, "stage": (idx % 4) + 1})

    # 3. Outro
    last_e = timeline[-1]["e"] if timeline else 0.0
    if total_dur - last_e > 0.1:
        timeline.append({"s": round(last_e, 3), "e": round(total_dur, 3), "motif": "outro_fade"})

    return timeline, interlude_blocks


def main():
    ap = argparse.ArgumentParser(description="Fetch song audio & lyrics and generate 4K MG config.")
    ap.add_argument("--query", required=True, help="Song title")
    ap.add_argument("--artist", default="", help="Optional artist name")
    ap.add_argument("--prefer", choices=["accompaniment", "original"], default="accompaniment")
    ap.add_argument("--local-audio", default="", help="Use an existing local audio/video file instead of downloading")
    ap.add_argument("--lrc", default="", help="Use an existing local .lrc file instead of LRCLIB")
    ap.add_argument("--lrc-offset", type=float, default=0.0, help="Time offset (seconds) added to LRC timestamps")
    ap.add_argument("--theme", default="auto", choices=["auto", "electric_blue", "cyber_neon", "warm_folk", "crimson_rock", "mint_soda", "ink_guofeng"])
    ap.add_argument("--aspect", default="16:9", choices=["16:9", "9:16"])
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--eyebrow", default="LIVE STAGE  ·  LYRIC MV")
    ap.add_argument("--wire-title", default="")
    ap.add_argument("--performer-class", default="")
    ap.add_argument("--performer-names", default="")
    ap.add_argument("--show-interlude-credits", action="store_true", help="Show performer credits again in the second half of instrumental interludes")
    ap.add_argument("--out-dir", required=True, help="Project working directory")
    args = ap.parse_args()

    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if args.local_audio:
        audio_path = Path(args.local_audio).resolve()
        if not audio_path.exists():
            raise FileNotFoundError(f"Local audio not found: {audio_path}")
        print("AUDIO_SOURCE_TYPE=local")
    else:
        audio_path, _ = download_audio(args.query, args.artist, args.prefer, out_dir)

    total_dur = probe_duration(audio_path)
    print(f"AUDIO_PATH={audio_path}")
    print(f"AUDIO_DURATION={total_dur:.3f}")

    if args.lrc:
        lrc_path = Path(args.lrc).resolve()
    else:
        lrc_path = fetch_lrc_lrclib(args.query, args.artist, total_dur, out_dir)
        if not lrc_path:
            raise RuntimeError("No synced LRC found on LRCLIB; provide --lrc <path> manually.")

    lyrics = parse_lrc(lrc_path, args.lrc_offset, total_dur)
    if not lyrics:
        raise RuntimeError(f"Parsed 0 valid lyric lines from {lrc_path}")
    print(f"LYRIC_LINES={len(lyrics)} (first={lyrics[0]['s']}s '{lyrics[0]['text']}', last={lyrics[-1]['s']}s)")

    pcm = decode_pcm_16k(audio_path)
    rms_curve = compute_rms_curve(pcm, step_sec=0.5)
    theme = auto_pick_theme(args.query, rms_curve) if args.theme == "auto" else args.theme
    print(f"SELECTED_THEME={theme}")

    width, height = (3840, 2160) if args.aspect == "16:9" else (2160, 3840)
    timeline, interlude_blocks = build_timeline(lyrics, rms_curve, pcm, total_dur, theme, args.fps)

    cfg = {
        "width": width,
        "height": height,
        "fps": args.fps,
        "duration": round(total_dur, 3),
        "theme": theme,
        "meta": {
            "title": args.query,
            "wireTitle": args.wire_title or args.query,
            "eyebrow": args.eyebrow,
            "performerClass": args.performer_class,
            "performerNames": args.performer_names,
            "showInterludeCredits": bool(args.show_interlude_credits),
        },
        "timeline": timeline,
        "interludeAudio": interlude_blocks,
    }

    cfg_path = out_dir / "song_config.js"
    cfg_path.write_text("window.SONG_CONFIG = " + json.dumps(cfg, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")

    scene_dst = out_dir / "scene.html"
    shutil.copy2(ENGINE_TEMPLATE, scene_dst)
    print(f"SCENE_HTML={scene_dst}")
    print(f"SONG_CONFIG={cfg_path}")
    print(f"TIMELINE_SHOTS={len(timeline)}, INTERLUDE_BLOCKS={len(interlude_blocks)}")


if __name__ == "__main__":
    main()
