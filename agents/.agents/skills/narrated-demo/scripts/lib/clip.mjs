// Pre-rendered scenes: sample local images/videos offline, without capturing a playback window.
// Clip audio is deliberately ignored; the narrated-demo voice remains the audio source.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { RUNTIME } from './common.mjs';
import { renderExcalidraw } from './sketch.mjs';

const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.excalidraw']);
const VIDEO = new Set(['.mp4', '.mov', '.webm', '.gif']);
export function clipAt(spec, index) {
  for (let i = index; i >= 0; i--) if (spec.steps[i].clip !== undefined) {
    const value = spec.steps[i].clip;
    return typeof value === 'string' ? { file: value } : value;
  }
  throw new Error(`Step ${index + 1}: no clip has been specified yet.`);
}
export function clipFile(clip) { return path.resolve(clip.file); }
export function checkClips(spec, scenes) {
  for (const [i, step] of spec.steps.entries()) {
    if (scenes[i] !== 'clip') continue;
    const clip = clipAt(spec, i);
    if (!clip || typeof clip.file !== 'string') throw new Error(`Step ${i + 1}: clip needs a local file.`);
    const file = clipFile(clip), ext = path.extname(file).toLowerCase();
    if (!IMAGE.has(ext) && !VIDEO.has(ext)) throw new Error(`Step ${i + 1}: unsupported clip type ${ext}.`);
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`Step ${i + 1}: clip not found: ${file}`);
    if (clip.loop !== undefined && typeof clip.loop !== 'boolean') throw new Error(`Step ${i + 1}: clip.loop must be boolean.`);
    if (clip.fit && !['contain', 'cover'].includes(clip.fit)) throw new Error(`Step ${i + 1}: clip.fit must be contain or cover.`);
    if (clip.start !== undefined && (!Number.isFinite(clip.start) || clip.start < 0)) throw new Error(`Step ${i + 1}: clip.start must be non-negative seconds.`);
    if (step.ms !== undefined && (!Number.isFinite(step.ms) || step.ms <= 0)) throw new Error(`Step ${i + 1}: clip ms must be positive.`);
    if (clip.background && !/^#[0-9a-f]{6}$/i.test(clip.background)) throw new Error(`Step ${i + 1}: clip.background must be a six-digit hex color.`);
  }
}

export function clipFingerprint(spec, indices) {
  return [...new Set(indices.map(i => clipFile(clipAt(spec, i))))].map(file => createHash('sha256').update(file).update(fs.readFileSync(file)).digest('hex')).join(':');
}

export async function renderClips({ spec, windows, dir, draft, fps = 30 }) {
  const width = draft ? 960 : 1920, height = draft ? 540 : 1080, frames = [];
  fs.mkdirSync(dir, { recursive: true });
  for (const [i, w] of windows.entries()) {
    const clip = clipAt(spec, w.index), input = clipFile(clip), ext = path.extname(input).toLowerCase();
    let source = input;
    if (ext === '.excalidraw') {
      const cache = path.join(RUNTIME, 'sketches', createHash('sha256').update(fs.readFileSync(input)).update('clip-png-v1').digest('hex'));
      fs.mkdirSync(cache, { recursive: true }); source = path.join(cache, 'scene.png');
      if (!fs.existsSync(source)) renderExcalidraw(input, source, ['--format', 'png']);
    }
    const still = IMAGE.has(ext), seconds = (w.end-w.start)/1000;
    const prefix = `clip-${i}-`, output = path.join(dir, `${prefix}%06d.jpg`);
    const background = clip.background || '#0c1222';
    const fit = clip.fit || 'contain';
    const scale = fit === 'cover'
      ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`
      : `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${background}`;
    // Each explicit clip step restarts playback; say-only holds continue within that visit.
    let offset = (clip.start || 0) + (still ? 0 : (w.offset || 0)/1000);
    if (!still && !clip.loop) {
      const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', source], { encoding: 'utf8' }).trim());
      if (!Number.isFinite(length) || length <= 0) throw new Error(`Cannot determine clip duration: ${source}`);
      if ((clip.start || 0) >= length) throw new Error(`Step ${w.index + 1}: clip.start is past the end of the video.`);
      // A say-only step may begin after the movie ended: keep showing its last frame.
      offset = Math.min(offset, length);
    }
    const inputs = still ? ['-loop', '1', '-framerate', String(fps)] : clip.loop ? ['-stream_loop', '-1'] : [];
    // Pad before trimming/resampling: short clips still yield a frame even for 1-fps previews.
    execFileSync('ffmpeg', ['-y', '-v', 'error', ...inputs, '-i', source,
      '-an', '-vf', `${scale},setsar=1,tpad=stop_mode=clone:stop_duration=${seconds+1/fps},trim=start=${offset},setpts=PTS-STARTPTS,fps=${fps}`,
      '-t', String(seconds), '-q:v', '2', output], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 });
    const files = fs.readdirSync(dir).filter(f => f.startsWith(prefix) && f.endsWith('.jpg')).sort();
    if (!files.length) throw new Error(`Step ${w.index + 1}: clip produced no frames; check its start offset.`);
    frames.push(...files.map((f, n) => ({ t: w.start+n*1000/fps, file: path.join(dir, f), scene: 'clip' })));
  }
  return { frames, warnings: [] };
}
