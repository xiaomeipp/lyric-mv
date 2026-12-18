[English](./README.md) | 简体中文

# lyric-mv

> 只需输入歌名或提供本地音频，即可全自动生成 **4K（`16:9` / `9:16`）无水印**动态排版（Kinetic Typography）歌词 MV —— 原生适配 [Agent Skills](https://agentskills.io) 规范，也支持命令行独立运行。

---

## 示例片段预览

> 以下片段截取自基于本技能生成的 **4K 原生矢量伴奏 MV**（主题：`electric_blue`，为方便 GitHub 页面快速预览已压缩为 GIF 动图；点击对应链接可查看/下载带伴奏音轨的 720p MP4 片段）。

| 片段 | 动图预览 | 效果说明与音频视频 |
| :--- | :---: | :--- |
| **片头标题 → 主歌 1** | ![片头转场到主歌](./assets/demo_intro_verse.gif) | 3D 线框标题过渡（`intro_title`）无缝衔接高对比快切卡点歌词（`black_pop`、`alt_ribbon`、`dark_hold`、`alt_spin_out`）。<br>[🎬 查看 / 下载带伴奏音轨的 720p MP4（1.5 MB）](./assets/demo_intro_verse.mp4) |
| **副歌高燃多镜头连切** | ![副歌快切组合](./assets/demo_chorus.gif) | 随副歌鼓点自动切换多种动效模板（`black_pop` → `alt_ribbon` → `dark_echo` → `alt_stack` → `minimal_ribbon`）。<br>[🎬 查看 / 下载带伴奏音轨的 720p MP4（1.5 MB）](./assets/demo_chorus.mp4) |
| **36 频段间奏频谱 → 主歌 2** | ![间奏36频段环形频谱](./assets/demo_interlude.gif) | 真实 36 频段 72 柱环形音频频谱（`interlude_stage`）、掠过丝带、进歌前 4 拍倒计时提示点与主歌衔接。<br>[🎬 查看 / 下载带伴奏音轨的 720p MP4（2.3 MB）](./assets/demo_interlude.mp4) |

---

## 核心特性

- **无水印原生 4K 矢量渲染**：通过 HTML5 Canvas + Headless Chrome 直接渲染原生 `3840×2160`（横屏 16:9）或 `2160×3840`（竖屏 9:16）帧画面，拒绝低清画面放大与模糊水印。
- **伴奏优先音频检索**：通过 `yt-dlp` 优先检索并下载伴奏 / KTV / 消音版本，未找到合适伴奏时透明回退原唱（也支持通过 `--local-audio` 直接传入本地音频或视频）。
- **卡点歌词 + 真实 36 频段间奏频谱**：从 [LRCLIB](https://lrclib.net/) 获取时间轴同步 `.lrc` 歌词（或导入本地 `.lrc`），自动计算音频 RMS 能量曲线，并为纯音乐间奏提取真实的 36 频段 72 柱环形音频频谱。
- **中文高频字零重影排版**：采用纯实心矢量字形渲染，消除常规外描边导致的笔画粘连问题（「夏」「醒」等复杂汉字清晰锐利）。
- **6 套视觉主题 × 15 种动效镜头**：按歌名关键词与音频能量自动匹配风格，也可以随时通过 `song_config.js` 自定义配色、字体与任意一句歌词的卡点动效。
- **4 进程并行渲染 + 毫秒级无损局部热修复**：4 个 Chrome Worker 并行渲染并通过管道直出 FFmpeg（`libx264` + 原音轨无损复用）；后续只需改片头或间奏时，可用 `--patch <start> <end>` 仅重绘 IDR 关键帧区间并无损拼接。

---

## 工作流架构

```text
歌名 / 本地音频（+ 可选本地 LRC）
                 │
                 ▼
     [ scripts/fetch_song.py ]
       ├─ yt-dlp（伴奏优先）+ LRCLIB 同步歌词
       ├─ 16 kHz PCM 能量曲线 + 36 频段 DFT 间奏频谱提取
       └─ 生成 ./mv_build/song_config.js + ./mv_build/scene.html
                 │
                 ▼
     [ scripts/render_engine.mjs ]
       ├─ --preview   → 生成 frame_0.png / glyph_zoom.png / preview_3x3.png
       ├─ --sample    → 截取 15–20 秒带音频样片快速校对卡点
       ├─ (默认模式)   → 4 路并行 Chrome + FFmpeg 输出 4K MP4
       └─ --patch     → 按 IDR 关键帧对齐重绘并无损拼接热更新
```

---

## 视觉主题与动效体系

| 主题 ID | 适用曲风 / 氛围 | 主色调（暗底 / 亮底 / 强调色） |
| :--- | :--- | :--- |
| `electric_blue` | 轻快流行、轻摇滚、舞台现场 | `#000000` / `#1B89FF` / `#38B6FF` |
| `cyber_neon` | 电子、Synthwave、舞曲 | `#090314` / `#FF2A85` / `#00F0FF` |
| `warm_folk` | 民谣、吉他弹唱、抒情 | `#161310` / `#D98A1C` / `#F5A623` |
| `crimson_rock` | 摇滚、说唱、高燃舞台 | `#050505` / `#E61E2A` / `#FF2233` |
| `mint_soda` | 欢快夏日、甜系流行 | `#F4FBF8` / `#00B894` / `#0984E3` |
| `ink_guofeng` | 国风、古风、戏腔 | `#F2ECE1` / `#B8292F` / `#5A4F45` |

内置 15+ 动效镜头模板（`intro_poster`、`intro_title`、`black_pop`、`alt_ribbon`、`dark_echo`、`alt_whip`、`dark_hold`、`alt_stack`、`dark_slam`、`alt_spin_out`、`minimal_ribbon`、`dark_arc`、`bridge_lyric`、`lyric_fade`、`geo_break`、`interlude_stage`、`outro_fade`），详见 [references/themes_and_motifs.md](./references/themes_and_motifs.md)。

---

## 环境依赖

请确保以下工具已安装并位于系统 `PATH` 中：

- **Node.js** `>= 18`
- **Python** `>= 3.9`（仅使用标准库，无需额外 `pip` 依赖）
- **FFmpeg & FFprobe**
- **yt-dlp**（仅在线检索音频时需要；若只用 `--local-audio` 则可选）
- **Google Chrome / Chromium**（或通过 `npx playwright install chromium` 安装；也支持用环境变量 `CHROME_BIN` 指定路径）

<details>
<summary>各操作系统快速安装命令（macOS / Linux / Windows）</summary>

**macOS (Homebrew):**
```bash
brew install node python ffmpeg yt-dlp
brew install --cask google-chrome   # 或执行: npx playwright install chromium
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

## 面向各 AI Agent 的安装方法

### 方式一：使用通用 Skills CLI 一键安装（推荐）

支持 Antigravity、Claude Code、Codex、Cursor、Gemini CLI、OpenCode、Windsurf 等兼容 Agent Skills 生态的工具：

```bash
# 交互式安装（可选择目标 Agent 与全局/项目级作用域）
npx skills add xiaomeipp/lyric-mv

# 静默全局安装到已支持的 Agent
npx skills add xiaomeipp/lyric-mv -g -y
```

### 方式二：按不同 Agent 手动克隆安装

将仓库克隆到对应 Agent 的**全局目录**或**项目目录**即可：

| Agent 工具 | 全局安装路径（所有项目生效） | 项目级安装路径（当前仓库生效） |
| :--- | :--- | :--- |
| **Antigravity** | `~/.gemini/config/skills/lyric-mv` | `.agents/skills/lyric-mv` |
| **Claude Code** | `~/.claude/skills/lyric-mv` | `.claude/skills/lyric-mv` |
| **OpenAI Codex CLI** | `~/.codex/skills/lyric-mv`（或 `~/.agents/skills/lyric-mv`） | `.agents/skills/lyric-mv` |
| **Cursor** | `~/.cursor/skills/lyric-mv` | `.cursor/skills/lyric-mv` |
| **Gemini CLI** | `~/.gemini/skills/lyric-mv` | `.gemini/skills/lyric-mv` |
| **OpenCode / Windsurf / Cline / 通用标准** | `~/.agents/skills/lyric-mv` | `.agents/skills/lyric-mv` |

常用克隆命令示例：

```bash
# Antigravity（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.gemini/config/skills/lyric-mv

# Claude Code（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.claude/skills/lyric-mv

# OpenAI Codex CLI（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.codex/skills/lyric-mv

# Cursor（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.cursor/skills/lyric-mv

# Gemini CLI（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.gemini/skills/lyric-mv

# OpenCode / Windsurf / Cline / 通用 .agents 标准（全局）
git clone https://github.com/xiaomeipp/lyric-mv.git ~/.agents/skills/lyric-mv

# 仅安装到当前项目仓库
git clone https://github.com/xiaomeipp/lyric-mv.git .agents/skills/lyric-mv
```

安装完成后，在对应 Agent 中新开一个会话即可通过 `SKILL.md` 自动发现并激活 `lyric-mv`。

---

## 在 AI Agent 中的常用对话示例

安装后直接用自然语言向 Agent 提需求即可：

- **输入歌名一键生成（默认伴奏优先 + 自动匹配主题）：**
  - 「用 `lyric-mv` 帮我做一个孙燕姿《第一天》的 4K 歌词 MV，优先找伴奏版。」
  - 「Generate a 4K lyric MV for 'Counting Stars' using `lyric-mv`.」
- **指定视觉主题与竖屏比例：**
  - 「用 `lyric-mv` 生成竖屏 9:16 的《青花瓷》4K 歌词视频，风格选 `ink_guofeng`。」
  - 「用赛博霓虹主题 `cyber_neon` 做一个《Starlight》横屏 4K MV。」
- **加上演出 / 参赛署名信息（仅在片头第 0 帧海报展示）：**
  - 「生成一版《稻香》伴奏 4K MV，顶部副标题写『校园音乐节』，演唱者写『高一3班 · 小明、小红』。」
- **使用本地音频与本地歌词：**
  - 「用当前目录下的 `demo.m4a` 和 `demo.lrc`，按 `warm_folk` 主题生成 4K 歌词视频。」
- **局部快速热修复：**
  - 「只修改片头第 0 帧的标题文案，用无损 patch 更新一下刚才的 4K 视频，不要整片重渲。」

---

## 独立命令行用法（不依赖 Agent）

### 1. 拉取音频、歌词并生成工程配置

```bash
python3 /path/to/lyric-mv/scripts/fetch_song.py \
  --query "第一天" \
  --artist "孙燕姿" \
  --prefer accompaniment \
  --theme auto \
  --aspect 16:9 \
  --out-dir "./mv_build"
```

常用参数说明：
- `--local-audio <file>` / `--lrc <file>`：使用本地音视频或 `.lrc` 文件
- `--lrc-offset <sec>`：调整歌词整体时间偏移（如 `1.5` 或 `-0.8`）
- `--theme <id>`：`auto`、`electric_blue`、`cyber_neon`、`warm_folk`、`crimson_rock`、`mint_soda`、`ink_guofeng`
- `--aspect <ratio>`：`16:9`（`3840×2160`）或 `9:16`（`2160×3840`）
- `--eyebrow`、`--wire-title`、`--performer-class`、`--performer-names`、`--show-interlude-credits`

### 2. 渲染前视觉预览（`--preview`）

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --preview "./mv_build/preview"
```

会输出 `frame_0.png`（第 0 帧片头海报）、`glyph_zoom.png`（1:1 原生 4K 笔画检查图）与 `preview_3x3.png`（全片 9 宫格采样图）。

### 3. 可选样片音画同步验证（`--sample`）

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./mv_build/sample.mp4" \
  --sample 20 18
```

### 4. 全片 4K 并行渲染

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./output_4K.mp4"
```

### 5. 局部无损热更新（`--patch`）

修改 `./mv_build/song_config.js` 或 `./mv_build/scene.html` 后，仅重绘指定秒数所在的 IDR 关键帧区间并无损拼接：

```bash
node /path/to/lyric-mv/scripts/render_engine.mjs \
  --scene "./mv_build/scene.html" \
  --audio "./mv_build/audio.m4a" \
  --out "./output_4K.mp4" \
  --patch 0 18
```

---

## 版权声明与开源协议

- **音频与歌词版权**：本工具通过公开接口检索同步歌词（`LRCLIB`）及用户指定的音频来源（`yt-dlp` 或本地文件）进行本地可视化渲染。请确保您对所使用的音频与歌词拥有合法使用权，生成成果仅限个人学习、校园/线下演出自用或已获授权的场景，并遵守当地版权法规。
- **开源协议**：本项目基于 [MIT License](./LICENSE) 开源。
