# Excalidraw sketches and pre-rendered scenes

Use **Excalidraw sketches** for informal structure, boxes and arrows, comparisons, notes and simple 2D motion. They replace the old chalkboard renderer. Use **clips** for elaborate animations or artwork already rendered elsewhere. Keep Azure `diagram` scenes for official icons, network boundaries, automatic routing and layout checks; keep `clay` when real 3D storytelling matters.

Neither scene needs an Excalidraw account. The CLI renders artwork locally; narrated-demo supplies animation timing. Nothing joins or uploads to a collaboration room.

## Sketch steps

```js
export default {
  sketch: { theme: 'dark', colors: { accent: '#6ee7d5' } },
  steps: [
    { chapter: 'idea', say: 'A request moves from the gateway to the service.', sketch: [
      { title: 'Request flow' },
      { box: 'Gateway', id: 'gw', at: [350, 400] },
      { arrow: ['gw', 'api'] },
      { box: 'API', id: 'api', at: [1050, 400] },
    ] },
    { say: 'The service keeps the details private.', sketch: [
      { note: 'Private', at: 'api', side: 'below', reveal: 'fade' },
      { circle: 'api' },
    ] },
    { say: 'Now let us see the real application.' }, // holds the sketch
  ],
};
```

- Prefer `sketch: [...]` for new steps. Existing `draw: [...]`, `board: true`, `scene: 'board'`, `scene: 'chalkboard'` and `spec.board` remain aliases. `scene: 'sketch'` explicitly holds a sketch.
- The canvas is **1600 × 900**. Keep important content above **y = 800** for captions. Leave room for name cards too.
- Items in a step reveal in order, sharing its spoken line's duration. A silent step uses `ms`, default 1.2 seconds per item. One to four items per step is best.
- Say-only steps hold on the current scene. Returning from another scene or starting a chapter clears the sketch. `erase: true` clears it within a visit, reserving `eraseMs` (default 900 ms) before drawing new items. Erase is a clean reset, not a simulated chalk wipe.
- Items default to a left-to-right **wipe reveal**, not stroke-by-stroke handwriting. `reveal: 'fade'` or `'pop'` changes the entrance. Chalk-following animation is retired; remove `chalk: true` from old options.

## Drawing items

| Item | Example | Options |
|---|---|---|
| Title | `{ title: 'Request flow' }` | Centred at `[800, 90]`; `at`, `size` (64) |
| Box | `{ box: 'API', id: 'api', at: [800, 400] }` | `w`, `h`, `size` (46), `shape: 'ellipse'`, `fill`, `textColor`; `label` above it |
| Text | `{ text: '120 ms', at: [800, 520] }` | `size` (44), `align: 'left' | 'center' | 'right'`, `rotate` in degrees |
| Note | `{ note: 'Private', at: 'api', side: 'below' }` | `size` (34), yellow by default; `side: 'left' | 'right' | 'above' | 'below'`, `gap`, `offset: [dx, dy]` |
| Arrow | `{ arrow: ['gw', 'api'] }` | IDs or `[x, y]` points; `curve: 80` for a bend |
| Line | `{ line: [[170, 200], [170, 700]], dashed: true }` | Points in canvas coordinates |
| Circle | `{ circle: 'api' }` or `{ circle: [800, 450, 60] }` | Ring an item or `[cx, cy, radius]` |
| Underline | `{ underline: 'api' }` | Highlight an existing item |
| Tick / cross | `{ tick: [1100, 400] }` / `{ cross: [1100, 400] }` | `size`, `color` |
| Move | `{ move: 'parcel', to: [1100, 400] }` | Smoothly moves an existing item's centre; reuses its rendered artwork |

Every drawing item accepts `id`, `color`, and `reveal`. Colour names: `white`, `muted`, `accent`, `yellow`, `red`, `orange`, `blue`, `green`, `pink`; hex colours also work. IDs must be unique within a visit/reset. Boxes may be referenced by an arrow before their reveal in the same step. Moves do not drag previously drawn arrows or highlights along with the item; animate separate props for travelling packets.

Options: `sketch: { theme: 'dark' | 'light', background: '#0c1222', colors: { accent: '#6ee7d5' } }`. Legacy `graphite`/`green` theme names are accepted, but now use the dark Excalidraw look rather than the old chalk texture.

## Pre-rendered images and animation

Use a local clip instead of rebuilding complex artwork for every video frame:

```js
steps: [
  { chapter: 'launch', say: 'A small sketch can carry a big idea.',
    clip: { file: 'demos/assets/rocket.mp4', loop: true, fit: 'contain' } },
  { say: 'The same artwork works throughout this explanation.' }, // playback continues
  { chapter: 'architecture', say: 'Here is the complete design.',
    clip: 'demos/assets/architecture.excalidraw' },
]
```

- `clip: 'path'` is shorthand for `{ file: 'path' }`. Paths are relative to the **working directory**, like code and terminal paths. Store original artwork beside the demo, not in `/tmp` or the runtime cache.
- Images: PNG, JPEG, WebP, SVG, `.excalidraw`. Animation: MP4, MOV, WebM, GIF. FFmpeg must support the chosen image/video codec.
- `fit: 'contain'` (default) letterboxes; `'cover'` crops to fill. `background: '#0c1222'` sets the letterbox colour.
- `start: 1.5` skips seconds from the beginning. `loop: true` repeats animation; without it, the last frame holds after the clip ends.
- Each explicit `clip` step restarts playback. A say-only step continues the current clip; returning from another scene starts a new visit. Clip audio is ignored: narration remains the audio source.
- A clip shares the narration duration; a silent clip step uses `ms` (default 2000). Use additional say-only steps for a longer explanation.
- `.excalidraw` inputs are rendered once and cached. All input file contents participate in chapter fingerprints, so editing artwork invalidates its video cache.

## Rendering strategy

1. Write the story and synthesize narration to obtain exact timings.
2. Render each Excalidraw drawing item once with the official CLI, on a transparent fixed-size frame. Cache these assets and their editable `.excalidraw` source in `~/.cache/narrated-demo/sketches/`.
3. Sample reveals and moves offline at the output frame rate. Reuse those assets; do not generate a complete Excalidraw scene per video frame. For richer motion, produce an MP4 externally and use a `clip` step.
4. Pure sketch/clip chapters use a virtual clock: no real-time playback or screencast. Mixed chapters record app/code scenes normally, then render sketch/clip frames on the same timeline.
5. The existing compositor adds narration, captions, name cards and transitions; the usual review follows.

Do not replace real product footage with an illustration that pretends to show working functionality. Live app/code annotations retain their lightweight overlay renderer, since they target changing DOM elements rather than static artwork.

## Preview and review

```bash
node <skill-dir>/scripts/narrate.mjs demos/<name>.demo.mjs --stills
node <skill-dir>/scripts/narrate.mjs demos/<name>.demo.mjs --draft
```

Inspect every contact sheet. Check labels, reveals, movement destinations, caption clearance and clip framing. Fix any reported sketch boundary warnings. A native `.excalidraw` file is static; only the exported video/GIF is animated.
