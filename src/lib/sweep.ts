// The TV's song change: the next song's cover waits at the far right edge of the screen, and when the song changes it travels across,
// wiping the old title and lyrics off as it passes (the new ones are already there behind it), then grows into the big cover's place.
// Everything moves with transforms only, as a few keyframes the browser runs on its own (no work per frame), so a slow TV stays smooth.
// Pure, tested in sweep.test.ts; the moving parts are in src/components/nextsweep.tsx.

export type Box = { x: number; y: number; w: number; h: number };

/** Timing: the whole change, and the share of it spent crossing the text (the rest is the landing on the big cover). */
export const SWEEP = { length: 1500, cross: 0.6, crossEase: "cubic-bezier(.55,0,.25,1)", landEase: "cubic-bezier(.2,.7,.2,1)" } as const;

/** The plan for one change. Keyframe offsets are [0, SWEEP.cross, 1].
 *  card: where the travelling cover is (its top-left, and its scale against the big cover's size).
 *  shift: how far the text column's window is moved right; the new text shows right of `left + shift`, the old text left of it.
 *  feather: the soft strip right of that line where old fades out and new fades in; the cover's leading edge rides its middle,
 *  and the line ends a full strip left of the text so nothing is left faded when the cover moves on. */
export function sweepPlan(peek: Box, hero: Box, text: { left: number; width: number }, feather = 0) {
  const s0 = peek.w / hero.w;
  const yCross = hero.y + hero.h / 2 - peek.h / 2;          // crossing at the big cover's middle
  const half = feather / 2;
  const shift0 = Math.max(0, peek.x - half - text.left);   // past the text's right side is fine: that just shows nothing new yet
  return {
    card: [
      { x: peek.x, y: peek.y, scale: s0 },
      { x: text.left - half, y: yCross, scale: s0 },       // its leading edge reaches the text's left side just as the wipe finishes
      { x: hero.x, y: hero.y, scale: 1 },
    ],
    shift: [shift0, -feather, -feather],
  };
}

/** The middle of the soft strip between old and new text for a given shift (where the cover's leading edge should be). */
export const edgeAt = (text: { left: number }, shift: number, feather = 0) => text.left + shift + feather / 2;
