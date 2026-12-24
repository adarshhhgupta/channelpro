/**
 * How much a device can draw while something moves. One that cannot keep up gets thin lines, which take half the
 * time without a graphics card, and if that is not enough, fewer pixels. A picture that stands still is always
 * drawn as well as it can be.
 */
export function effort(sharpest: number) {
  /** The average time per frame, in seconds. */
  let pace = 0.016;
  let thin = false;
  let sharpness = sharpest;
  return {
    /** To be told how long each frame took. Says whether there are fewer pixels from now on. */
    took(dt: number, ratio: number): boolean {
      pace += (dt - pace) * 0.1;
      if (pace < 0.023) return false;
      if (thin && (pace < 0.03 || ratio <= 1)) return false;
      if (thin) sharpness = Math.max(1, ratio - 0.5);
      const fewer = thin;
      [thin, pace] = [true, 0.016];
      return fewer;
    },
    /** Pixels per point while something moves. */
    sharpness: () => sharpness,
    /** The thickest line for this frame: one real pixel on a slow device, or whatever looks best. */
    thickest: (ratio: number, moving: boolean) => (thin && moving ? 1 / ratio : undefined),
    /** Is a moving picture drawn with less than a still one? */
    saves: () => thin,
  };
}
