// Lightweight notes over live apps and VS Code. Full-screen sketches use sketch.mjs instead.
import fs from 'node:fs';
import { asset, dependency } from './common.mjs';

const DARK_COLORS = {
  white: '#f1efe6', muted: '#a9b3ad', accent: '#3fe0c0', yellow: '#f2c94c', red: '#ff7a8a',
  orange: '#ffa260', blue: '#8fa8ff', green: '#9be38f', pink: '#f5a3d0',
};
// Marker-like colours that read on light interfaces. "white" is the default ink.
const NOTE_COLORS = {
  white: '#1f2622', muted: '#5d6a62', accent: '#00a383', yellow: '#b7791f', red: '#e5484d',
  orange: '#dd6b20', blue: '#3e63dd', green: '#2f9e44', pink: '#d6409f',
};

/** Notes target changing DOM elements, so they retain the lightweight live overlay renderer. */
export function notesKit(options = {}) {
  const font = fs.readFileSync(dependency('@fontsource/caveat/files/caveat-latin-600-normal.woff2')).toString('base64');
  const base = options.surface === 'dark' ? DARK_COLORS : NOTE_COLORS;
  return {
    style: `@font-face{font-family:Chalk;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:100 900}`,
    scripts: [fs.readFileSync(dependency('roughjs/bundled/rough.js'), 'utf8'), asset('board.js'), asset('notes.js')],
    theme: { colors: { ...base, ...(options.surface === 'dark' ? {} : options.colors || {}) } },
  };
}
