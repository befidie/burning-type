import {
  applyTextCase,
  letterSpacingEm,
  lineHeightMultiplier,
  type BurningSettings,
} from "./burning-values";

/** Long edge of the low-resolution flame source field. It is smooth, so this is quality-neutral. */
export const BURNING_HEAT_LONG_EDGE = 1024;
/** Text masks are rasterized at render resolution, capped below the 8K export edge. */
export const BURNING_MASK_MAX_EDGE = 8192;

export type BurningSceneSize = Readonly<{ height: number; width: number }>;

export type BurningTextLayoutInput = Readonly<{
  family: string;
  scene: BurningSceneSize;
  settings: BurningSettings;
}>;

export type BurningHeatField = Readonly<{
  columns: number;
  pixels: Uint8Array;
  rows: number;
}>;

function fontString(family: string, weight: string, size: number): string {
  const safeFamily = family.replace(/"/g, '\\"');
  return `${weight} ${size}px "${safeFamily}", "Helvetica Neue", Arial, sans-serif`;
}

/** Draws the text block in scene units scaled by `scale` onto a black canvas (white glyphs). */
export function drawBurningText(
  context: OffscreenCanvasRenderingContext2D,
  { family, scene, settings }: BurningTextLayoutInput,
  scale: number,
): void {
  const width = Math.round(scene.width * scale);
  const height = Math.round(scene.height * scale);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  const typography = settings.text.typography;
  const size = typography.fontSize * scale;
  const tracking = letterSpacingEm(typography.letterSpacing) * size;
  const step = size * lineHeightMultiplier(typography.lineHeight);
  context.font = fontString(family, typography.fontWeight, size);
  context.fillStyle = "#fff";
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  const hasLetterSpacing = "letterSpacing" in context;
  if (hasLetterSpacing) {
    (context as OffscreenCanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${tracking}px`;
  }
  const lines = applyTextCase(settings.text.content, typography.textCase).split("\n");
  const capHeight = context.measureText("H").actualBoundingBoxAscent || size * 0.72;
  const blockHeight = capHeight + step * (lines.length - 1);
  let baseline = settings.text.positionY * height - blockHeight / 2 + capHeight;
  for (const line of lines) {
    const measured = context.measureText(line).width - (hasLetterSpacing ? tracking : 0);
    context.fillText(line, (width - measured) / 2, baseline);
    baseline += step;
  }
  context.restore();
}

export function getBurningMaskPixelSize(
  scene: BurningSceneSize,
  pixelWidth: number,
  pixelHeight: number,
): Readonly<{ height: number; scale: number; width: number }> {
  const scale = Math.min(
    pixelWidth / scene.width,
    pixelHeight / scene.height,
    BURNING_MASK_MAX_EDGE / Math.max(scene.width, scene.height),
  );
  return {
    height: Math.max(1, Math.round(scene.height * scale)),
    scale,
    width: Math.max(1, Math.round(scene.width * scale)),
  };
}

export function readBurningMask(canvas: OffscreenCanvas, width: number, height: number): Float32Array {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Burning Type heat field requires a Canvas2D context.");
  const pixels = context.getImageData(0, 0, width, height).data;
  const mask = new Float32Array(width * height);
  for (let index = 0; index < mask.length; index += 1) mask[index] = pixels[index * 4] / 255;
  return mask;
}

/**
 * Builds the low-resolution flame source field from a text mask canvas.
 * Rows run top→bottom in the source; output is flipped to y-up for WebGL.
 */
/** First row (from the top for direction 1, from the bottom for -1) containing text, or -1. */
function firstMaskRow(mask: Float32Array, width: number, height: number, direction: 1 | -1): number {
  for (let step = 0; step < height; step += 1) {
    const y = direction === 1 ? step : height - 1 - step;
    for (let x = 0; x < width; x += 1) {
      if (mask[y * width + x] > 0.5) return y;
    }
  }
  return -1;
}

function allocateField(length: number): Float32Array {
  return new Float32Array(length);
}

function allocateBytes(length: number): Uint8Array {
  return new Uint8Array(length);
}

/** Drags the source along the wind (`shift` px per row upward) with linear falloff over `rows`. */
function smearAlongWind(
  source: Float32Array,
  width: number,
  height: number,
  shift: number,
  rows: number,
): Float32Array {
  const field = allocateField(width * height);
  const decay = 1 / Math.max(1, rows);
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = 0; x < width; x += 1) {
      let value = source[y * width + x];
      if (y < height - 1) {
        const sx = x - shift;
        const x0 = Math.floor(sx);
        const fraction = sx - x0;
        const a = x0 >= 0 && x0 < width ? field[(y + 1) * width + x0] : 0;
        const b = x0 + 1 >= 0 && x0 + 1 < width ? field[(y + 1) * width + x0 + 1] : 0;
        value = Math.max(value, a + (b - a) * fraction - decay);
      }
      field[y * width + x] = value;
    }
  }
  return field;
}

/** Text mask weighted so the bottom `base` share of the text block emits no flames. */
function weightFlameSource(
  mask: Float32Array,
  width: number,
  height: number,
  base: number,
): Float32Array {
  const source = allocateField(width * height);
  const top = firstMaskRow(mask, width, height, 1);
  const bottom = firstMaskRow(mask, width, height, -1);
  const excluded = (bottom - top) * base;
  const fade = Math.max(1, (bottom - top) * 0.2);
  for (let y = 0; y < height && top >= 0; y += 1) {
    const weight = Math.min(1, Math.max(0, (bottom - excluded - y) / fade + 1));
    for (let x = 0; x < width && weight > 0; x += 1) source[y * width + x] = mask[y * width + x] * weight;
  }
  return source;
}

/** Separable box blur used to soften the mask for letter protection. */
function boxBlur(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  const softened = allocateField(width * height);
  const horizontal = allocateField(width * height);
  const span = 2 * radius + 1;
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = -radius; x < width; x += 1) {
      if (x + radius < width) sum += mask[y * width + x + radius];
      if (x - radius - 1 >= 0) sum -= mask[y * width + x - radius - 1];
      if (x >= 0) horizontal[y * width + x] = sum / span;
    }
  }
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -radius; y < height; y += 1) {
      if (y + radius < height) sum += horizontal[(y + radius) * width + x];
      if (y - radius - 1 >= 0) sum -= horizontal[(y - radius - 1) * width + x];
      if (y >= 0) softened[y * width + x] = sum / span;
    }
  }
  return softened;
}

/** Packs mask/flame/softened/reach into y-up RGBA bytes for WebGL. */
function packHeatChannels(
  channels: Readonly<{ flame: Float32Array; mask: Float32Array; reach: Float32Array; softened: Float32Array }>,
  width: number,
  height: number,
): Uint8Array {
  const data = allocateBytes(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const out = ((height - 1 - y) * width + x) * 4;
      data[out] = channels.mask[index] * 255;
      data[out + 1] = Math.max(0, channels.flame[index]) * 255;
      data[out + 2] = channels.softened[index] * 255;
      data[out + 3] = Math.max(0, channels.reach[index]) * 255;
    }
  }
  return data;
}

export function buildBurningHeatField(
  mask: Float32Array,
  width: number,
  height: number,
  settings: BurningSettings,
): BurningHeatField {
  const source = weightFlameSource(mask, width, height, settings.fire.base);
  const shift = Math.tan((settings.motion.windAngle * Math.PI) / 180);
  const flame = smearAlongWind(source, width, height, shift, settings.fire.height * height);
  const reach = smearAlongWind(source, width, height, shift, settings.fire.height * height * 1.25);
  const softened = boxBlur(mask, width, height, Math.max(1, Math.round(width / 240)));
  const pixels = packHeatChannels({ flame, mask, reach, softened }, width, height);
  return { columns: width, pixels, rows: height };
}

export function createBurningCanvas(width: number, height: number): OffscreenCanvas {
  return new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
}

/** Heat-field resolution for a scene: long edge BURNING_HEAT_LONG_EDGE. */
export function getBurningHeatSize(scene: BurningSceneSize): Readonly<{ height: number; scale: number; width: number }> {
  const scale = BURNING_HEAT_LONG_EDGE / Math.max(scene.width, scene.height);
  return {
    height: Math.max(1, Math.round(scene.height * scale)),
    scale,
    width: Math.max(1, Math.round(scene.width * scale)),
  };
}
