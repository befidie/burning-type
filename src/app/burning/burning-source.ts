import { ensureBurningFont } from "./burning-fonts";
import {
  drawBurningImageMask,
  getBurningImageSourceKey,
  type BurningImageSource,
} from "./burning-image";
import {
  buildBurningHeatField,
  readBurningMask,
  createBurningCanvas,
  drawBurningText,
  getBurningHeatSize,
  getBurningMaskPixelSize,
  type BurningHeatField,
  type BurningSceneSize,
} from "./burning-mask";
import type { BurningSettings } from "./burning-values";

export type BurningSource = Readonly<{
  family: string;
  text: BurningSettings["text"];
  heat: BurningHeatField;
  heatRevision: string;
  mask: OffscreenCanvas;
  maskRevision: string;
}>;

export type BurningSourceRequest = Readonly<{
  image: BurningImageSource | null;
  pixelHeight: number;
  pixelWidth: number;
  scene: BurningSceneSize;
  settings: BurningSettings;
}>;

/** Everything that changes the text mask or the wind-dragged flame source. */
export function getBurningSourceKey(
  settings: BurningSettings,
  scene: BurningSceneSize,
  image: BurningImageSource | null = null,
): string {
  const imageMode = settings.source.mode === "image";
  return JSON.stringify([
    settings.source.mode,
    imageMode ? [getBurningImageSourceKey(image), settings.source.imageMask, settings.source.imageScale] : settings.text.content,
    imageMode ? null : settings.text.typography,
    settings.text.positionY,
    settings.fire.height,
    settings.fire.base,
    settings.motion.windAngle,
    scene.width,
    scene.height,
  ]);
}

export async function buildBurningSource({
  image,
  pixelHeight,
  pixelWidth,
  scene,
  settings,
}: BurningSourceRequest): Promise<BurningSource> {
  const imageMode = settings.source.mode === "image";
  const typography = settings.text.typography;
  const family = imageMode
    ? ""
    : await ensureBurningFont(typography.fontId, typography.fontWeight, settings.text.content);
  const layout = { family, scene, settings };
  const drawSource = (context: OffscreenCanvasRenderingContext2D, scale: number): void => {
    if (!imageMode) {
      drawBurningText(context, layout, scale);
      return;
    }
    context.fillStyle = "#000";
    context.fillRect(0, 0, Math.round(scene.width * scale), Math.round(scene.height * scale));
    if (image) drawBurningImageMask(context, image, scene, settings, scale);
  };

  const maskSize = getBurningMaskPixelSize(scene, pixelWidth, pixelHeight);
  const mask = createBurningCanvas(maskSize.width, maskSize.height);
  const maskContext = mask.getContext("2d");
  if (!maskContext) throw new Error("Burning Type requires Canvas2D for the text mask.");
  drawSource(maskContext, maskSize.scale);

  const heatSize = getBurningHeatSize(scene);
  const heatCanvas = createBurningCanvas(heatSize.width, heatSize.height);
  const heatContext = heatCanvas.getContext("2d", { willReadFrequently: true });
  if (!heatContext) throw new Error("Burning Type requires Canvas2D for the flame source.");
  drawSource(heatContext, heatSize.scale);
  const heat = buildBurningHeatField(
    readBurningMask(heatCanvas, heatSize.width, heatSize.height),
    heatSize.width,
    heatSize.height,
    settings,
  );
  heatCanvas.width = 1;
  heatCanvas.height = 1;

  const key = getBurningSourceKey(settings, scene, image);
  return {
    family,
    text: settings.text,
    heat,
    heatRevision: `${key}|heat`,
    mask,
    maskRevision: `${key}|${maskSize.width}x${maskSize.height}|${family}`,
  };
}
