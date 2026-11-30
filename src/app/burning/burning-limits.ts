import { TOOLCRAFT_MAX_EXPORT_EDGE_PX, TOOLCRAFT_MAX_EXPORT_PIXELS } from "@/toolcraft/runtime";

/** Enforced preview backing ceiling: one WebGL drawing buffer of at most 8192 px per edge. */
export const BURNING_MAX_PREVIEW_EDGE_PX = TOOLCRAFT_MAX_EXPORT_EDGE_PX;
export const BURNING_MAX_PREVIEW_BACKING_PIXELS = TOOLCRAFT_MAX_EXPORT_PIXELS;

export function isBurningPreviewBackingSupported(width: number, height: number): boolean {
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= BURNING_MAX_PREVIEW_EDGE_PX &&
    height <= BURNING_MAX_PREVIEW_EDGE_PX &&
    width * height <= BURNING_MAX_PREVIEW_BACKING_PIXELS
  );
}

export type BurningPreviewPixelFixture = Readonly<{
  backingHeight: number;
  backingWidth: number;
  canvasHeight: number;
  canvasWidth: number;
  renderScale: 2;
}>;

/** Square-first exact canvas fixture whose render-scale-2 backing has the requested pixel count. */
export function createBurningPreviewPixelFixture(value: number): BurningPreviewPixelFixture {
  const whole = Math.round(value);
  if (!Number.isSafeInteger(whole) || Math.abs(whole - value) > 1e-6 || whole <= 0) {
    throw new Error(`Preview pixels must be a positive whole count, received ${value}.`);
  }
  const root = Math.round(Math.sqrt(whole));
  for (let delta = 0; delta <= root; delta += 1) {
    for (const backingWidth of [root - delta, root + delta]) {
      if (backingWidth < 2 || backingWidth % 2 !== 0 || backingWidth > BURNING_MAX_PREVIEW_EDGE_PX) continue;
      const backingHeight = whole / backingWidth;
      if (
        Number.isSafeInteger(backingHeight) &&
        backingHeight >= 2 &&
        backingHeight % 2 === 0 &&
        backingHeight <= BURNING_MAX_PREVIEW_EDGE_PX
      ) {
        return {
          backingHeight,
          backingWidth,
          canvasHeight: backingHeight / 2,
          canvasWidth: backingWidth / 2,
          renderScale: 2,
        };
      }
    }
  }
  return failMissingFixture();
}

function failMissingFixture(): never {
  throw new RangeError("The preview pixel count has no exact render-scale-2 canvas fixture.");
}
