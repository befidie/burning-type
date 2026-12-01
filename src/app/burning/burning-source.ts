import { ensureBurningFont } from "./burning-fonts";
import {
  drawBurningImageMask,
  getBurningImageSourceKey,
  type BurningImageSource,
} from "./burning-image";
import {
  buildBurningHeatField,
  buildBurningMorphDistanceField,
  readBurningMask,
  createBurningCanvas,
  drawBurningText,
  getBurningHeatSize,
  getBurningMaskPixelSize,
  type BurningHeatField,
  type BurningSceneSize,
} from "./burning-mask";
import { getBurningMorphTargetSettings, type BurningSettings } from "./burning-values";

type BurningShape = Readonly<{
  family: string;
  heat: BurningHeatField;
  heatRevision: string;
  mask: OffscreenCanvas;
  maskRevision: string;
}>;

/** Second shape the source melts into over the loop, plus both signed distance fields. */
export type BurningMorphSource = BurningShape &
  Readonly<{
    distance: BurningHeatField;
    distanceRevision: string;
  }>;

export type BurningSource = BurningShape &
  Readonly<{
    morph: BurningMorphSource | null;
    text: BurningSettings["text"];
  }>;

export type BurningSourceRequest = Readonly<{
  image: BurningImageSource | null;
  morphImage?: BurningImageSource | null;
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
  morphImage: BurningImageSource | null = null,
): string {
  const morph = getBurningMorphTargetSettings(settings);
  const base = getBurningShapeKey(settings, scene, image);
  return morph ? `${base}>${getBurningShapeKey(morph, scene, morphImage)}` : base;
}

function getBurningShapeKey(
  settings: BurningSettings,
  scene: BurningSceneSize,
  image: BurningImageSource | null,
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

async function buildBurningShape(
  { image, pixelHeight, pixelWidth, scene }: Omit<BurningSourceRequest, "settings">,
  settings: BurningSettings,
): Promise<BurningShape> {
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

  const key = getBurningShapeKey(settings, scene, image);
  return {
    family,
    heat,
    heatRevision: `${key}|heat`,
    mask,
    maskRevision: `${key}|${maskSize.width}x${maskSize.height}|${family}`,
  };
}

export async function buildBurningSource(request: BurningSourceRequest): Promise<BurningSource> {
  const { settings } = request;
  const shape = await buildBurningShape(request, settings);
  const target = getBurningMorphTargetSettings(settings);
  if (!target) return { ...shape, morph: null, text: settings.text };
  const morphShape = await buildBurningShape({ ...request, image: request.morphImage ?? null }, target);
  return {
    ...shape,
    morph: {
      ...morphShape,
      distance: buildBurningMorphDistanceField(shape.heat, morphShape.heat),
      distanceRevision: `${shape.heatRevision}>${morphShape.heatRevision}|distance`,
    },
    text: settings.text,
  };
}
