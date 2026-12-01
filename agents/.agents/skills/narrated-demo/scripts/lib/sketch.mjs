// Excalidraw artwork renders once per item; animation samples cached layers on an offline clock.
// `board` and `draw` remain spec aliases. The old chalk engine is used only for live annotations.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RUNTIME, dependency, launch } from './common.mjs';

export const SKETCH_SIZE = { width: 1600, height: 900 };
const KINDS = ['box', 'text', 'title', 'note', 'arrow', 'line', 'circle', 'underline', 'tick', 'cross', 'move'];
const COLORS = { white: '#edf5ff', muted: '#a8bed6', accent: '#6ee7d5', yellow: '#ffe08a', red: '#ff7a8a',
  orange: '#ffa260', blue: '#8fa8ff', green: '#9be38f', pink: '#f5a3d0' };
export const sketchItems = step => step.sketch ?? step.draw ?? [];
const fail = message => { throw new Error(message); };
const digest = value => createHash('sha256').update(value).digest('hex').slice(0, 24);
const pair = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

export function checkSketch(spec, scenes) {
  const options = spec.sketch || spec.board || {};
  if (options.theme && !['dark', 'light', 'graphite', 'green'].includes(options.theme)) fail('sketch.theme must be dark or light (graphite and green are legacy aliases).');
  if (options.chalk) fail('sketch: chalk-following animation was retired; remove chalk: true.');
  for (const [i, step] of spec.steps.entries()) {
    const list = sketchItems(step);
    if (step.sketch !== undefined && step.draw !== undefined) fail(`Step ${i + 1}: use sketch or draw, not both.`);
    for (const key of ['ms', 'pause', 'eraseMs']) if (step[key] !== undefined && (!Number.isFinite(step[key]) || step[key] < 0)) fail(`Step ${i + 1}: ${key} must be non-negative milliseconds.`);
    if (!Array.isArray(list)) fail(`Step ${i + 1}: sketch must be an array of drawing items.`);
    for (const item of list) {
      const kinds = KINDS.filter(k => k in item);
      if (kinds.length !== 1) fail(`Step ${i + 1}: sketch item needs one of ${KINDS.join(', ')}.`);
      const kind = kinds[0], ref = v => typeof v === 'string' || pair(v);
      if (kind === 'arrow' && (!Array.isArray(item.arrow) || item.arrow.length !== 2 || !item.arrow.every(ref))) fail(`Step ${i + 1}: arrow needs two ids or [x, y] points.`);
      if (kind === 'line' && (!Array.isArray(item.line) || item.line.length < 2 || !item.line.every(pair))) fail(`Step ${i + 1}: line needs at least two [x, y] points.`);
      if (['text', 'note'].includes(kind) && !ref(item.at)) fail(`Step ${i + 1}: ${kind} needs at: [x, y] or an id.`);
      if (kind === 'title' && item.at !== undefined && !ref(item.at)) fail(`Step ${i + 1}: title has an invalid position.`);
      if (kind === 'circle' && typeof item.circle !== 'string' && !(Array.isArray(item.circle) && item.circle.length === 3 && item.circle.every(Number.isFinite) && item.circle[2] > 0)) fail(`Step ${i + 1}: circle needs an id or [x, y, radius].`);
      if (kind === 'underline' && typeof item.underline !== 'string') fail(`Step ${i + 1}: underline needs an id.`);
      if (['box', 'tick', 'cross'].includes(kind) && !pair(kind === 'box' ? item.at : item[kind])) fail(`Step ${i + 1}: ${kind} needs an [x, y] position.`);
      if (kind === 'move' && (typeof item.move !== 'string' || !pair(item.to))) fail(`Step ${i + 1}: move needs an id and to: [x, y].`);
      for (const key of ['size', 'w', 'h']) if (item[key] !== undefined && (!Number.isFinite(item[key]) || item[key] <= 0)) fail(`Step ${i + 1}: ${key} must be positive.`);
      if (item.reveal && !['fade', 'wipe', 'pop'].includes(item.reveal)) fail(`Step ${i + 1}: reveal must be fade, wipe or pop.`);
    }
  }
  if (scenes) {
    let t = 0, segment = -1;
    const windows = spec.steps.flatMap((step, index) => {
      if (scenes[index] !== 'board') return [];
      if (index === 0 || step.chapter || scenes[index-1] !== 'board') segment = t;
      return [{ index, start: t++, budget: 1, segment }];
    });
    sketchPlan(spec, windows); // Resolve ids and geometry before spending on narration.
  }
}

// Always use the installed, pinned CLI. Never fetch packages during a render.
export function renderExcalidraw(file, out, args = []) {
  const manifest = dependency('@excalidraw/cli/package.json');
  const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.excalidraw;
  execFileSync(process.execPath, [path.resolve(path.dirname(manifest), bin), 'render', file, '--out', out, '--timeout', '120000', ...args],
    { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000, maxBuffer: 8 * 1024 * 1024 });
}

/** Compile one board visit into editable Excalidraw layers and timeline operations. */
export function sketchPlan(spec, windows) {
  const options = spec.sketch || spec.board || {};
  const light = options.theme === 'light';
  const colors = { ...COLORS, ...(light ? { white: '#172439', muted: '#586a81', accent: '#008b77' } : {}), ...options.colors };
  const background = options.background || options.board || (light ? '#f8fafc' : '#0c1222');
  const color = c => colors[c] || c || colors.white;
  const layers = [], ops = [], ids = new Map(), warnings = [];
  let serial = 0, group = 0, lastSegment;
  const element = (type, x, y, width, height, extra = {}) => ({
    id: `e${serial++}`, type, x, y, width, height, angle: 0, strokeColor: colors.white,
    backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2.5, strokeStyle: 'solid',
    roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 431,
    version: 1, versionNonce: 1, isDeleted: false, boundElements: null, updated: 1, link: null, locked: false, ...extra,
  });
  const reference = ref => {
    if (pair(ref)) return { x: ref[0], y: ref[1], w: 0, h: 0 };
    return ids.get(ref) || fail(`sketch: no item with id "${ref}" in this board visit.`);
  };
  const centre = r => [r.x + r.w / 2, r.y + r.h / 2];
  const edge = (r, target) => {
    const [x, y] = centre(r), [tx, ty] = centre(target), dx = tx-x, dy = ty-y;
    if (!r.w && !r.h) return [x, y];
    const k = Math.min(r.w / 2 / Math.max(1e-9, Math.abs(dx)), r.h / 2 / Math.max(1e-9, Math.abs(dy)));
    const length = Math.hypot(dx, dy) || 1;
    return [x+dx*k+12*dx/length, y+dy*k+12*dy/length];
  };
  function compile(it) {
    const es = [], kind = KINDS.find(k => k in it), ink = color(it.color);
    const add = (type, x, y, w, h, extra) => { const e = element(type, x, y, w, h, { strokeColor: ink, ...extra }); es.push(e); return e; };
    const line = (points, extra = {}) => {
      const [x, y] = points[0];
      return add('line', x, y, Math.max(...points.map(p => p[0]))-Math.min(...points.map(p => p[0])),
        Math.max(...points.map(p => p[1]))-Math.min(...points.map(p => p[1])),
        { points: points.map(p => [p[0]-x, p[1]-y]), startBinding: null, endBinding: null,
          startArrowhead: null, endArrowhead: null, strokeStyle: it.dashed ? 'dashed' : 'solid', ...extra });
    };
    const text = (value, x, y, size, align = 'center', inkColor = ink) => {
      value = String(value);
      const rows = value.split('\n'), w = Math.max(...rows.map(s => s.length))*size*0.68, h = rows.length*size*1.25;
      const left = align === 'left' ? x : align === 'right' ? x-w : x-w/2;
      add('text', left, y-h/2, w, h, { fontSize: size, fontFamily: 5, text: value, originalText: value,
        textAlign: align, verticalAlign: 'top', containerId: null, autoResize: false, lineHeight: 1.25,
        strokeColor: inkColor, angle: (it.rotate || 0)*Math.PI/180 });
      return { x: left, y: y-h/2, w, h };
    };
    let r;
    if (kind === 'box') {
      const size = it.size || 46, w = it.w || Math.max(180, String(it.box).length*size*0.68+64), h = it.h || Math.max(84, size*1.25+36);
      r = { x: it.at[0]-w/2, y: it.at[1]-h/2, w, h };
      add(it.shape === 'ellipse' ? 'ellipse' : 'rectangle', r.x, r.y, w, h, { backgroundColor: it.fill || 'transparent', roundness: { type: 3 } });
      text(it.box, ...it.at, size, 'center', color(it.textColor || it.color));
      if (it.label) { text(it.label, it.at[0], r.y-28, 28, 'center', color(it.labelColor || 'muted')); r = { ...r, y: r.y-46, h: h+46 }; }
    } else if (['text', 'title', 'note'].includes(kind)) {
      const size = it.size || ({ title: 64, note: 34, text: 44 })[kind];
      let [x, y] = kind === 'title' && !it.at ? [800, 90] : centre(reference(it.at));
      let align = it.align || 'center';
      if (typeof it.at === 'string') {
        const box = reference(it.at), gap = it.gap ?? 22;
        if (it.side === 'right') { x = box.x+box.w+gap; align = it.align || 'left'; }
        if (it.side === 'left') { x = box.x-gap; align = it.align || 'right'; }
        if (it.side === 'above') y = box.y-gap-size/2;
        if (it.side === 'below') y = box.y+box.h+gap+size/2;
      }
      x += it.offset?.[0] || 0; y += it.offset?.[1] || 0;
      r = text(it[kind], x, y, size, align, kind === 'note' ? color(it.color || 'yellow') : ink);
      if (kind === 'title') line([[r.x-10, r.y+r.h+10], [r.x+r.w+10, r.y+r.h+6]], { strokeColor: color('accent') });
    } else if (kind === 'arrow') {
      const a = reference(it.arrow[0]), b = reference(it.arrow[1]), from = edge(a, b), to = edge(b, a);
      const points = it.curve ? [from, [(from[0]+to[0])/2+it.curve, (from[1]+to[1])/2-it.curve], to] : [from, to];
      const e = line(points, { endArrowhead: 'arrow', elbowed: false, roundness: it.curve ? { type: 2 } : null }); e.type = 'arrow';
    } else if (kind === 'line') line(it.line);
    else if (kind === 'underline') {
      r = reference(it.underline); line([[r.x-6, r.y+r.h+12], [r.x+r.w+6, r.y+r.h+8]], { strokeColor: color(it.color || 'accent') });
    } else if (kind === 'circle') {
      const v = it.circle;
      r = Array.isArray(v) ? { x: v[0]-v[2], y: v[1]-v[2], w: v[2]*2, h: v[2]*2 } : reference(v);
      add('ellipse', r.x-12, r.y-12, r.w+24, r.h+24, { strokeColor: color(it.color || 'accent') });
    } else if (kind === 'tick' || kind === 'cross') {
      const [x, y] = it[kind], s = it.size || 28;
      if (kind === 'tick') line([[x-s, y], [x-s/3, y+s*0.7], [x+s, y-s*0.8]], { strokeColor: color(it.color || 'accent') });
      else { line([[x-s, y-s], [x+s, y+s]], { strokeColor: color(it.color || 'red') }); line([[x+s, y-s], [x-s, y+s]], { strokeColor: color(it.color || 'red') }); }
    }
    if (!r) {
      const xs = es.map(e => e.x), ys = es.map(e => e.y);
      const x = Math.min(...xs), y = Math.min(...ys);
      r = { x, y, w: Math.max(...es.map(e => e.x+e.width))-x, h: Math.max(...es.map(e => e.y+e.height))-y };
    }
    const id = it.id || (kind === 'title' ? 'title' : undefined);
    if (id) { if (ids.has(id)) fail(`sketch: duplicate id "${id}".`); ids.set(id, { ...r }); }
    return { elements: es, bounds: r };
  }
  for (const w of windows) {
    const step = spec.steps[w.index];
    if (lastSegment !== w.segment || step.erase) { group++; ids.clear(); }
    lastSegment = w.segment;
    const items = sketchItems(step), prepared = new Map();
    // Register boxes/text first so arrows may point to a later item in the same step.
    items.forEach((it, i) => { if (['box', 'text', 'title', 'note'].some(k => k in it) && (Array.isArray(it.at) || !it.at)) prepared.set(i, compile(it)); });
    const erase = step.erase ? Math.min(w.budget, step.eraseMs ?? 900) : 0;
    const share = (w.budget-erase)/Math.max(1, items.length);
    ops.push({ reset: true, group, start: w.start, end: w.start+erase, index: w.index, segment: w.segment });
    items.forEach((it, i) => {
      const start = w.start+erase+i*share, end = start+share;
      if (it.move) {
        const r = reference(it.move), from = centre(r), dx = it.to[0]-from[0], dy = it.to[1]-from[1];
        const layer = [...layers].reverse().find(l => l.group === group && l.id === it.move) || fail(`sketch: cannot move "${it.move}".`);
        ops.push({ move: layer.key, from: layer.position || [0, 0], to: [(layer.position?.[0] || 0)+dx, (layer.position?.[1] || 0)+dy], start, end });
        layer.position = ops.at(-1).to; r.x += dx; r.y += dy;
        return;
      }
      const art = prepared.get(i) || compile(it), key = layers.length;
      if (art.bounds.x < 0 || art.bounds.y < 0 || art.bounds.x+art.bounds.w > 1600 || art.bounds.y+art.bounds.h > 800) warnings.push({ index: w.index, text: 'sketch item reaches outside the canvas or into the caption area; adjust its position/size' });
      layers.push({ ...art, key, id: it.id, group, start, end, reveal: it.reveal || 'wipe' });
    });
  }
  return { layers, ops, background, warnings };
}

async function artwork(plan) {
  if (!plan.layers.length) return [];
  const manifest = dependency('@excalidraw/cli/package.json');
  const version = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
  const key = digest(JSON.stringify([version, '1080p-layers-v1', plan.layers.map(l => l.elements)]));
  const dir = path.join(RUNTIME, 'sketches', key), out = path.join(dir, 'layers');
  const listing = path.join(dir, 'layers.json');
  if (fs.existsSync(listing)) return JSON.parse(fs.readFileSync(listing, 'utf8'));
  fs.mkdirSync(dir, { recursive: true });
  const elements = [];
  for (const [i, layer] of plan.layers.entries()) {
    const dx = (i%8)*1700, dy = Math.floor(i/8)*1000, id = `layer-${i}`;
    elements.push({ ...layer.elements[0], id, type: 'frame', name: String(i).padStart(4, '0'), x: dx, y: dy, width: 1600, height: 900, frameId: null });
    elements.push(...layer.elements.map(e => ({ ...e, x: e.x+dx, y: e.y+dy, frameId: id })));
  }
  const file = path.join(dir, 'artwork.excalidraw');
  fs.writeFileSync(file, JSON.stringify({ type: 'excalidraw', version: 2, source: 'narrated-demo', elements,
    appState: { exportBackground: false, viewBackgroundColor: plan.background }, files: {} }));
  renderExcalidraw(file, out, ['--all-frames', '--transparent', '--format', 'png', '--scale', '1.2']);
  const files = fs.readdirSync(out).filter(f => f.endsWith('.png')).sort().map(f => path.join(out, f));
  if (files.length !== plan.layers.length) fail('Excalidraw did not render every sketch layer.');
  fs.writeFileSync(listing, JSON.stringify(files));
  return files;
}

export async function renderSketch({ spec, windows, segments, dir, draft, fps = 30, at }) {
  const plan = sketchPlan(spec, windows), files = await artwork(plan);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: draft ? 960 : 1920, height: draft ? 540 : 1080 } });
    await page.goto('file:///');
    await page.setContent('<style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas width="1600" height="900"></canvas>');
    await page.evaluate(async ({ plan, urls }) => {
      const images = await Promise.all(urls.map(url => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error('Cannot load sketch artwork')); img.src = url; })));
      const canvas = document.querySelector('canvas');
      canvas.width = innerWidth; canvas.height = innerHeight;
      const ctx = canvas.getContext('2d');
      ctx.scale(innerWidth/1600, innerHeight/900);
      const clamp = n => Math.max(0, Math.min(1, n));
      const ease = n => n*n*(3-2*n);
      window.sample = (t, segment) => {
        ctx.fillStyle = plan.background; ctx.fillRect(0, 0, 1600, 900);
        const resets = plan.ops.filter(o => o.reset && o.segment === segment && o.start <= t), current = resets.at(-1);
        if (!current) return;
        for (const layer of plan.layers) {
          if (layer.group !== current.group || t < layer.start) continue;
          const p = ease(clamp((t-layer.start)/Math.max(1, layer.end-layer.start)));
          let offset = [0, 0];
          for (const op of plan.ops.filter(o => o.move === layer.key && o.start <= t)) {
            const q = ease(clamp((t-op.start)/Math.max(1, op.end-op.start)));
            offset = op.from.map((v, i) => v+(op.to[i]-v)*q);
          }
          ctx.save(); ctx.translate(...offset);
          const b = layer.bounds;
          if (layer.reveal === 'wipe' && p < 1) { ctx.beginPath(); ctx.rect(b.x-40, b.y-80, (b.w+80)*p, b.h+160); ctx.clip(); }
          if (layer.reveal === 'fade') ctx.globalAlpha = p;
          if (layer.reveal === 'pop') { ctx.translate(b.x+b.w/2, b.y+b.h/2); ctx.scale(0.8+0.2*p, 0.8+0.2*p); ctx.translate(-b.x-b.w/2, -b.y-b.h/2); ctx.globalAlpha = p; }
          ctx.drawImage(images[layer.key], 0, 0, 1600, 900); ctx.restore();
        }
      };
    }, { plan, urls: files.map(f => pathToFileURL(f).href) });
    fs.mkdirSync(dir, { recursive: true });
    const frames = [];
    const samples = at || segments.flatMap(s => Array.from({ length: Math.ceil((s.to-s.from)*fps/1000) }, (_, n) => ({ t: s.from+n*1000/fps, segment: s.from })));
    for (const [i, s] of samples.entries()) {
      await page.evaluate(({ t, segment }) => window.sample(t, segment), s);
      const file = path.join(dir, `sketch-${String(i).padStart(6, '0')}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: draft ? 82 : 94 });
      frames.push({ t: s.t, file, scene: 'board' });
    }
    return { frames, warnings: plan.warnings };
  } finally { await browser.close(); }
}
