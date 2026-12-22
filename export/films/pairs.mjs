// Which kits stand side by side in the 2D and 3D film, and when they change.
export const PAIRS = [["tiny-dungeon", "kaykit-dungeon"], ["tiny-town", "kenney-town"]];
export const PAIR_COUNT = 420, PAIR_FADE = 16; // frames
/** The frame after the last one of each fade. The last fade leads back to the first pair. */
export const pairFades = PAIRS.map((_, i) => Math.round(((i + 1) * PAIR_COUNT) / PAIRS.length));
