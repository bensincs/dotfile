// Excalidraw artwork renders once; reveals and movement sample offline at the output frame rate.
// node <skill-dir>/scripts/narrate.mjs <skill-dir>/examples/offline-sketch.demo.mjs --stills --out .
export default {
  name: 'offline-sketch',
  sketch: { theme: 'dark', colors: { accent: '#6ee7d5' } },
  transition: 'fade',
  steps: [
    { chapter: 'idea', say: 'Start with a sketch, then build the story around it.', sketch: [
      { title: 'FROM SKETCH TO STORY' },
      { box: 'Idea', id: 'idea', at: [350, 400] },
      { arrow: ['idea', 'story'] },
      { box: 'Story', id: 'story', at: [1200, 400] },
    ] },
    { say: 'Render the artwork once and reuse it for every animation frame.', sketch: [
      { circle: [580, 400, 16], id: 'packet', color: 'accent', reveal: 'pop' },
      { note: 'Render once. Reuse everywhere.', at: [800, 640], reveal: 'fade' },
    ] },
    { say: 'Movement follows the narration, without recording a playback window.', sketch: [
      { move: 'packet', to: [980, 400] },
    ] },
    { say: 'Then add captions, transitions, and the final voice track.', sketch: [
      { circle: 'story', color: 'accent' },
      { tick: [1420, 400] },
    ] },
  ],
};
// For an elaborate animation already rendered to video, use a separate step such as:
// { say: 'And the idea takes flight.', clip: { file: 'demos/assets/rocket.mp4', loop: true } }
// Keep that asset beside the project, not in the temporary example folder.
