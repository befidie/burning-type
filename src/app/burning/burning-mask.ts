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

/** Distance range (heat-field pixels) encoded around the 0.5 edge of the morph distance texture. */
export const BURNING_SDF_RANGE = 64;
const SDF_INFINITY = 1e20;

/** Felzenszwalb 1D squared distance transform of `f` (length n) into `out`. */
function distance1d(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -SDF_INFINITY;
  z[1] = SDF_INFINITY;
  for (let q = 1; q < n; q += 1) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k -= 1;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = SDF_INFINITY;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1] < q) k += 1;
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

type DistanceScratch = Readonly<{ f: Float64Array; out: Float64Array; v: Int32Array; z: Float64Array }>;

function allocateDistances(length: number): Float64Array {
  return new Float64Array(length);
}

function allocateIndices(length: number): Int32Array {
  return new Int32Array(length);
}

function createDistanceScratch(size: number): DistanceScratch {
  return { f: allocateDistances(size), out: allocateDistances(size), v: allocateIndices(size), z: allocateDistances(size + 1) };
}

/** 1D transform of every column of `grid` in place. */
function transformColumns(grid: Float64Array, width: number, height: number, scratch: DistanceScratch): void {
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) scratch.f[y] = grid[y * width + x];
    distance1d(scratch.f, height, scratch.out, scratch.v, scratch.z);
    for (let y = 0; y < height; y += 1) grid[y * width + x] = scratch.out[y];
  }
}

/** 1D transform of every row of `grid` in place. */
function transformRows(grid: Float64Array, width: number, height: number, scratch: DistanceScratch): void {
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) scratch.f[x] = grid[y * width + x];
    distance1d(scratch.f, width, scratch.out, scratch.v, scratch.z);
    for (let x = 0; x < width; x += 1) grid[y * width + x] = scratch.out[x];
  }
}

/** Squared distance from every pixel to the nearest pixel whose inside flag equals `feature`. */
function squaredDistanceTo(inside: Uint8Array, width: number, height: number, feature: 0 | 1): Float64Array {
  const grid = allocateDistances(width * height);
  for (let index = 0; index < grid.length; index += 1) grid[index] = inside[index] === feature ? 0 : SDF_INFINITY;
  const scratch = createDistanceScratch(Math.max(width, height));
  transformColumns(grid, width, height, scratch);
  transformRows(grid, width, height, scratch);
  return grid;
}

/** Inside/outside flags from the mask channel (R) of a packed heat field. */
function heatInside(heat: BurningHeatField): Uint8Array {
  const inside = allocateBytes(heat.columns * heat.rows);
  for (let index = 0; index < inside.length; index += 1) inside[index] = heat.pixels[index * 4] > 127 ? 1 : 0;
  return inside;
}

/** Signed distance (inside positive) of one heat-field mask, encoded to 0..255 around 128. */
function encodedSignedDistance(heat: BurningHeatField): Uint8Array {
  const inside = heatInside(heat);
  const toOutside = squaredDistanceTo(inside, heat.columns, heat.rows, 0);
  const toInside = squaredDistanceTo(inside, heat.columns, heat.rows, 1);
  const encoded = allocateBytes(inside.length);
  for (let index = 0; index < inside.length; index += 1) {
    const signed = inside[index] ? Math.sqrt(toOutside[index]) - 0.5 : 0.5 - Math.sqrt(toInside[index]);
    encoded[index] = Math.round(Math.min(1, Math.max(0, 0.5 + signed / (2 * BURNING_SDF_RANGE))) * 255);
  }
  return encoded;
}

/** RGBA field (same y-up layout as the heat field): R = source distance, G = morph-target distance. */
export function buildBurningMorphDistanceField(source: BurningHeatField, target: BurningHeatField): BurningHeatField {
  const a = encodedSignedDistance(source);
  const b = encodedSignedDistance(target);
  const pixels = allocateBytes(a.length * 4);
  for (let index = 0; index < a.length; index += 1) {
    pixels[index * 4] = a[index];
    pixels[index * 4 + 1] = b[index];
    pixels[index * 4 + 3] = 255;
  }
  return { columns: source.columns, pixels, rows: source.rows };
}
