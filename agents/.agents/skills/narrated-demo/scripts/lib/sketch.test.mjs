import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkSketch, sketchPlan } from './sketch.mjs';
import { checkClips, clipFingerprint } from './clip.mjs';
import { resolveScenes } from './scenes.mjs';

const window = (index, start = index*1000, segment = 0) => ({ index, start, end: start+1000, budget: 800, segment });
test('new sketch scene and legacy draw specs share the offline backend', () => {
  assert.deepEqual(resolveScenes({ steps: [{ sketch: [] }, { say: 'hold' }, { draw: [] }, { clip: 'a.mp4' }, { say: 'hold' }, { scene: 'sketch' }] }), ['board', 'board', 'board', 'clip', 'clip', 'board']);
});
test('forward arrows, stable seeds, and all legacy primitives compile', () => {
  const spec = { steps: [{ draw: [
    { title: 'Flow' }, { box: 'A', id: 'a', at: [300, 400] }, { arrow: ['a', 'b'] },
    { box: 'B', id: 'b', at: [900, 400], label: 'API' },
    { note: 'Private', at: 'b', side: 'below' }, { underline: 'a' }, { circle: 'b' },
    { tick: [1100, 400] }, { cross: [1200, 400] }, { line: [[100, 600], [900, 600]], dashed: true },
  ] }] };
  checkSketch(spec, ['board']);
  const one = sketchPlan(spec, [window(0)]), two = sketchPlan(spec, [window(0)]);
  assert.deepEqual(one, two); assert.equal(one.layers.length, 10); assert.equal(one.warnings.length, 0);
  assert.ok(one.layers.flatMap(l => l.elements).some(e => e.type === 'arrow'));
});
test('movement reuses artwork instead of adding new Excalidraw frames', () => {
  const spec = { steps: [{ sketch: [{ box: 'Parcel', id: 'p', at: [300, 400] }] },
    { sketch: [{ move: 'p', to: [600, 400] }] }, { sketch: [{ move: 'p', to: [900, 400] }] }] };
  const p = sketchPlan(spec, [window(0), window(1), window(2)]);
  assert.equal(p.layers.length, 1);
  assert.ok(p.layers[0].bounds.x < 300, 'movement must not mutate the original reveal bounds');
  assert.deepEqual(p.ops.filter(o => o.move !== undefined).map(o => [o.from, o.to]), [[[0, 0], [300, 0]], [[300, 0], [600, 0]]]);
});
test('erase and new visits clear references', () => {
  const spec = { steps: [{ draw: [{ box: 'A', id: 'a', at: [300, 400] }] }, { erase: true, draw: [{ underline: 'a' }] }] };
  assert.throws(() => sketchPlan(spec, [window(0), window(1)]), /no item/);
  spec.steps[1].erase = false;
  assert.throws(() => sketchPlan(spec, [window(0), window(1, 1000, 1000)]), /no item/);
});
test('bad geometry, references, and retired chalk mode fail before narration', () => {
  assert.throws(() => checkSketch({ board: { chalk: true }, steps: [] }), /retired/);
  assert.throws(() => checkSketch({ steps: [{ sketch: [{ box: 'a', at: [NaN, 0] }] }] }), /position/);
  assert.throws(() => checkSketch({ steps: [{ sketch: [{ move: 'missing', to: [100, 200] }] }] }, ['board']), /no item/);
  const p = sketchPlan({ steps: [{ sketch: [{ text: 'Under captions', at: [500, 860] }] }] }, [window(0)]);
  assert.match(p.warnings[0].text, /caption/);
});
test('clip cache fingerprints track content, including inherited clip steps', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-test-'));
  try {
    const file = path.join(dir, 'asset.png'); fs.writeFileSync(file, 'one');
    const spec = { steps: [{ clip: file }, { say: 'hold' }] };
    checkClips(spec, ['clip', 'clip']); const before = clipFingerprint(spec, [1]);
    fs.writeFileSync(file, 'two'); assert.notEqual(before, clipFingerprint(spec, [1]));
    spec.steps[0].clip = { file, fit: 'stretch' }; assert.throws(() => checkClips(spec, ['clip', 'clip']), /fit/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('offline render, composition, clip playback and review smoke test', { skip: !process.env.NARRATED_DEMO_RENDER_TEST }, async () => {
  const { capture } = await import('./capture.mjs');
  const { compose } = await import('./compose.mjs');
  const { chapterRows, review } = await import('./review.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sketch-render-test-'));
  // Retain the output for visual inspection; only the runtime and frames use this directory.
  const clip = path.join(dir, 'sample.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=6', '-t', '0.5', '-pix_fmt', 'yuv420p', clip]);
  const spec = { tail: 150, steps: [
    { sketch: [{ title: 'OFFLINE / EXCALIDRAW' }, { box: 'Scene', id: 'a', at: [350, 380], fill: '#174e51' }, { arrow: ['a', 'b'] }, { box: 'Video', id: 'b', at: [1100, 380] }], ms: 1200, pause: 450 },
    { sketch: [{ move: 'a', to: [500, 380] }, { note: 'Cached artwork', at: [800, 620], reveal: 'fade' }], ms: 1000, pause: 250 },
    { clip: { file: clip }, ms: 1100, pause: 250 },
    { ms: 700, pause: 250 },
    { erase: true, sketch: [{ text: 'Back to a clean sketch', at: [800, 400] }], ms: 1000, eraseMs: 300, pause: 350 },
  ] };
  const scenes = resolveScenes(spec); checkSketch(spec, scenes); checkClips(spec, scenes);
  const chapter = { name: 'test', key: 'test', last: true, mode: 'record', steps: spec.steps.map((step, index) => ({ step, index })) };
  const [cap] = await capture({ spec, chapters: [chapter], lines: spec.steps.map(() => null), scenes, frameRoot: dir, draft: true, fps: 8 });
  assert.equal(cap.end, 6700); assert.ok(cap.frames.some(f => f.scene === 'board')); assert.ok(cap.frames.some(f => f.scene === 'clip'));
  const out = path.join(dir, 'example.mp4');
  const { introMs } = await compose({ cap, spec, out, fps: 8, draft: true, silent: true });
  const rows = chapterRows(cap, introMs, spec, 'test'); assert.equal(rows.length, 5);
  const result = await review({ rows, mp4: out, dir: path.join(dir, 'review') });
  assert.equal(result.flagged, 0);
  // Exercise the real --stills entrypoint without Azure or the user's saved configuration.
  const specFile = path.join(dir, 'test.demo.mjs'), config = path.join(dir, 'config.json');
  fs.writeFileSync(specFile, `export default ${JSON.stringify(spec)};`); fs.writeFileSync(config, '{}');
  const output = execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../narrate.mjs'), specFile,
    '--stills', '--voice', 'test-only', '--out', dir], { encoding: 'utf8', env: { ...process.env, NARRATED_DEMO_CONFIG: config } });
  assert.match(output, /Stills:/);
  const rendered = execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../narrate.mjs'), specFile,
    '--silent', '--draft', '--fps', '8', '--voice', 'test-only', '--out', dir],
  { encoding: 'utf8', env: { ...process.env, NARRATED_DEMO_CONFIG: config } });
  assert.match(rendered, /0 of 5 steps flagged/);
  console.log(`Visual smoke test: ${out}\nContact sheet: ${result.sheets.join(', ')}`);
});

test('mixed live app and offline sketches preserve capture and annotations', { skip: !process.env.NARRATED_DEMO_RENDER_TEST }, async () => {
  const { capture } = await import('./capture.mjs');
  const { pathToFileURL } = await import('node:url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sketch-mixed-test-'));
  const html = path.join(dir, 'app.html');
  fs.writeFileSync(html, '<button id="run" onclick="this.textContent=\'Done\'">Run</button>');
  const spec = { url: pathToFileURL(html).href, tail: 150, steps: [
    { draw: [{ box: 'Before', at: [800, 400] }], ms: 400, pause: 100 },
    { async do(d) { await d.click('#run'); } },
    { annotate: [{ circle: '#run' }], annotateMs: 200, pause: 100 },
    { sketch: [{ text: 'After', at: [800, 400] }], ms: 400, pause: 100 },
  ] };
  const scenes = resolveScenes(spec), ch = { key: 'mixed', last: true, mode: 'record', steps: spec.steps.map((step, index) => ({ step, index })) };
  const [cap] = await capture({ spec, chapters: [ch], scenes, lines: spec.steps.map(() => null), frameRoot: dir, draft: true, fps: 8 });
  assert.ok(cap.frames.some(f => f.scene === 'app'));
  assert.ok(cap.frames.some(f => f.scene === 'board'));
  assert.equal(cap.steps.length, 4);
  assert.deepEqual(cap.segments.map(s => s.scene), ['board', 'app', 'board']);
});
