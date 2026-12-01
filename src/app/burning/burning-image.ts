import type { ToolcraftMediaAsset, ToolcraftMediaTransform } from "@/toolcraft/runtime";

import type { BurningImageMask, BurningSettings } from "./burning-values";

export const BURNING_IMAGE_TARGET = "source.image";
export const BURNING_MORPH_IMAGE_TARGET = "morph.image";

export type BurningImageSource = Readonly<{
  bitmap: ImageBitmap;
  resourceRef: string;
  transform: ToolcraftMediaTransform;
}>;

type ReadyImageAsset = Extract<ToolcraftMediaAsset, { assetKind: "image" }> & {
  lifecycle: "ready";
};

/** Decoded uploads keyed by durable resource reference, shared by preview and export. */
const decodedImages = new Map<string, ImageBitmap>();

export function findBurningImageAsset(
  mediaAssets: readonly ToolcraftMediaAsset[],
  target: string = BURNING_IMAGE_TARGET,
): ReadyImageAsset | null {
  for (let index = mediaAssets.length - 1; index >= 0; index -= 1) {
    const asset = mediaAssets[index];
    if (
      asset?.assetKind === "image" &&
      asset.sourceTarget === target &&
      asset.lifecycle === "ready"
    ) {
      return asset as ReadyImageAsset;
    }
  }
  return null;
}

export function getDecodedBurningImage(resourceRef: string): ImageBitmap | null {
  return decodedImages.get(resourceRef) ?? null;
}

/** Decodes a runtime presentation URL once per resource reference. */
export async function decodeBurningImage(resourceRef: string, url: string): Promise<void> {
  if (decodedImages.has(resourceRef)) return;
  const response = await fetch(url);
  decodedImages.set(resourceRef, await createImageBitmap(await response.blob()));
}

export function getBurningImageSourceKey(source: BurningImageSource | null): string {
  if (!source) return "no-image";
  const { flipHorizontal = false, flipVertical = false, rotationDeg = 0 } = source.transform;
  return `${source.resourceRef}|${rotationDeg}|${flipHorizontal ? 1 : 0}|${flipVertical ? 1 : 0}`;
}

function maskValue(mode: BurningImageMask, red: number, green: number, blue: number, alpha: number): number {
  const luminance = (red * 0.299 + green * 0.587 + blue * 0.114) / 255;
  const coverage = alpha / 255;
  if (mode === "light") return luminance * coverage;
  if (mode === "dark") return (1 - luminance) * coverage;
  return coverage;
}

/** Thresholds drawn image pixels into a white-on-black 1-bit mask in place. */
function thresholdImagePixels(pixels: Uint8ClampedArray, mode: BurningImageMask): void {
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const value = maskValue(mode, pixels[offset], pixels[offset + 1], pixels[offset + 2], pixels[offset + 3]);
    const level = value > 0.5 ? 255 : 0;
    pixels[offset] = level;
    pixels[offset + 1] = level;
    pixels[offset + 2] = level;
    pixels[offset + 3] = 255;
  }
}

/**
 * Draws the uploaded image (runtime rotate/flip applied) fitted inside `imageScale` of the
 * scene, centred horizontally and at the vertical placement, as a 1-bit mask.
 */
export function drawBurningImageMask(
  context: OffscreenCanvasRenderingContext2D,
  image: BurningImageSource,
  scene: Readonly<{ height: number; width: number }>,
  settings: BurningSettings,
  scale: number,
): void {
  const width = Math.max(1, Math.round(scene.width * scale));
  const height = Math.max(1, Math.round(scene.height * scale));
  const { flipHorizontal = false, flipVertical = false, rotationDeg = 0 } = image.transform;
  const quarter = rotationDeg === 90 || rotationDeg === 270;
  const sourceWidth = quarter ? image.bitmap.height : image.bitmap.width;
  const sourceHeight = quarter ? image.bitmap.width : image.bitmap.height;
  const fit = Math.min(
    (width * settings.source.imageScale) / sourceWidth,
    (height * settings.source.imageScale) / sourceHeight,
  );
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
  context.translate(width / 2, settings.text.positionY * height);
  context.rotate((rotationDeg * Math.PI) / 180);
  context.scale(flipHorizontal ? -fit : fit, flipVertical ? -fit : fit);
  context.drawImage(image.bitmap, -image.bitmap.width / 2, -image.bitmap.height / 2);
  context.restore();
  const frame = context.getImageData(0, 0, width, height);
  thresholdImagePixels(frame.data, settings.source.imageMask);
  context.putImageData(frame, 0, 0);
}
