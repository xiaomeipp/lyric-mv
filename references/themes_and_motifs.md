# Themes, Motifs & `song_config.js` Schema

## 6 Visual Themes (`CFG.theme`)

| Theme ID | Mood / Best For | Palette (Dark / Alt / Accent) | Typography & Background |
| :--- | :--- | :--- | :--- |
| `electric_blue` | Upbeat pop, light rock | `#000000` / `#1B89FF` / `#38B6FF` | Oblique sans, `+×○△` & play circles, night ocean intro |
| `cyber_neon` | Electronic, synthwave, dance | `#090314` / `#FF2A85` / `#00F0FF` | Oblique sans, neon perspective grid & scanlines |
| `warm_folk` | Acoustic, campus folk, ballad | `#161310` / `#D98A1C` / `#F5A623` | Soft slant, golden bokeh & dusk horizon |
| `crimson_rock` | Rock, hip-hop, high-energy | `#050505` / `#E61E2A` / `#FF2233` | Steep oblique, diagonal hazard stripes & red spotlight |
| `mint_soda` | Bright summer, sweet pop | `#F4FBF8` / `#00B894` / `#0984E3` | Light-mode mint cream, floating bubbles & pastel sky |
| `ink_guofeng` | Chinese traditional, guofeng | `#F2ECE1` / `#B8292F` / `#5A4F45` | Upright Songti serif, lattice paper, ink clouds & seal |

## 15 Animation Motifs (`shot.motif`)

- `intro_poster`: Full-brightness Frame-0 stage poster (`meta.eyebrow`, translucent 3D `meta.wireTitle`, bold `meta.title`, glowing divider, optional `meta.performerClass` + `meta.performerNames` glass pill).
- `intro_title`: Clean 3D wireframe `meta.wireTitle` + `meta.title` transition into the first verse.
- `black_pop`: Dark patterned bg + flanking stars + elastic pop-in text shifting to split accent/light colors.
- `alt_ribbon`: Accent bg + sweeping tapered calligraphic ribbon + solid/hollow crosses + bold contrast text.
- `dark_echo`: Dark bg + 3 upper & 3 lower hollow outlined echo rows fanning outward vertically.
- `alt_whip`: Accent bg + directional horizontal motion-blur whip-in.
- `dark_hold`: Dark bg + decorative crosses + subtle scale-in split-color hold.
- `alt_stack`: Accent bg + 3 stacked text rows sliced by a ribbon, flipping the middle row.
- `dark_slam`: Dark bg + tilted giant accent text slamming in with directional blur (`shot.angle`).
- `alt_spin_out`: Accent bg + upright text spinning clockwise and shrinking out with rotational blur.
- `minimal_ribbon`: Clean minimal bg + sweeping ribbon + accent→light color pop + optional `squashOut`.
- `dark_arc`: Dark bg + giant arched text (`arcRadius: 2700`) zooming in & rocking.
- `bridge_lyric`: Calm left-aligned main text + parenthetical `(echo)` + delicate Bezier underline.
- `lyric_fade`: Gentle vertical drift + smooth fade in/out for ballads and `ink_guofeng`.
- `geo_break`: Abstract geometric burst / ring transition for short musical gaps.
- `interlude_stage`: Real 36-band 72-bar circular audio spectrum driven by `CFG.interludeAudio` + `wireTitle` 3D wireframe + sweeping ribbon + subtle light streak + 4-beat countdown cues (set `meta.showInterludeCredits: true` to optionally display performer credits in the second half of the interlude; defaults to `false`).
- `outro_fade`: Smooth fade to theme dark background.

## `song_config.js` Structure

```js
window.SONG_CONFIG = {
  width: 3840,
  height: 2160,
  fps: 30,
  duration: 215.4,
  theme: 'electric_blue',
  meta: {
    title: 'Starlight',
    wireTitle: 'STARLIGHT',
    eyebrow: 'LIVE STAGE  ·  LYRIC MV',
    performerClass: 'Live Session',
    performerNames: 'Alex & Sam',
    showInterludeCredits: false
  },
  timeline: [
    { s: 0.0, e: 12.6, motif: 'intro_poster' },
    { s: 12.6, e: 16.0, motif: 'intro_title' },
    { s: 16.0, e: 19.2, motif: 'black_pop', text: 'Under the midnight sky', size: 240 }
  ],
  interludeAudio: [
    { tStart: 82.5, fps: 30, frames: [ { b: 0.45, m: 0.51, s: [/* 36 floats */] } ] }
  ]
};
```
