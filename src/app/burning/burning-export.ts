import {
  getToolcraftFiniteArtboardRect,
  type ToolcraftProductExportRenderer,
  type ToolcraftProductSceneBoundsProvider,
  type ToolcraftMediaAsset,
  type ToolcraftSceneRect,
} from "@/toolcraft/runtime";

type ReadonlyToolcraftMediaAssets = readonly ToolcraftMediaAsset[];

import { BurningGlRenderer } from "./burning-gl";
import {
  BURNING_IMAGE_TARGET,
  BURNING_MORPH_IMAGE_TARGET,
  findBurningImageAsset,
  getDecodedBurningImage,
  type BurningImageSource,
} from "./burning-image";
import { createBurningCanvas } from "./burning-mask";
import {
  exportFirePass,
  exportRendererPass,
  exportSourcePass,
} from "./burning-pipeline";
import { buildBurningSource, getBurningSourceKey } from "./burning-source";
import { getBurningMorphWeight, readBurningSettings } from "./burning-values";

const EXPORT_RENDERER_KEY = "burning-export";

/** Export reuses the bitmap decoded for the live preview of the same durable resource. */
function resolveExportImage(
  mediaAssets: ReadonlyToolcraftMediaAssets,
  mode: string,
  target: string,
): BurningImageSource | null {
  if (mode !== "image") return null;
  const asset = findBurningImageAsset(mediaAssets, target);
  if (!asset) return null;
  const bitmap = getDecodedBurningImage(asset.resourceRef);
  if (!bitmap) {
    throw new Error("Burning Type export is waiting for the uploaded image to finish decoding.");
  }
  return { bitmap, resourceRef: asset.resourceRef, transform: { ...asset.transform } };
}

/** The product frame is the authored canvas, centred on the world origin. */
export const getBurningSceneBounds: ToolcraftProductSceneBoundsProvider = ({
  state,
}): readonly ToolcraftSceneRect[] => {
  return [getToolcraftFiniteArtboardRect(state.canvas.size)];
};

export const burningExportRenderer: ToolcraftProductExportRenderer = {
  baseFileName: "burning-type",
  async renderFrame({ context, frame, pixelRatio, rendererPipeline, signal, state, timelineProgress }) {
    if (!rendererPipeline) {
      throw new Error("Burning Type export requires its registered renderer pipeline.");
    }
    signal.throwIfAborted();
    const settings = readBurningSettings(state.values);
    const scene = { height: state.canvas.size.height, width: state.canvas.size.width };
    const pixelWidth = Math.max(1, Math.round(frame.width * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(frame.height * pixelRatio));
    const image = resolveExportImage(state.mediaAssets, settings.source.mode, BURNING_IMAGE_TARGET);
    const morphImage = resolveExportImage(state.mediaAssets, settings.morph.mode, BURNING_MORPH_IMAGE_TARGET);
    const sourceKey = `${getBurningSourceKey(settings, scene, image, morphImage)}|${pixelWidth}x${pixelHeight}`;
    const source = await rendererPipeline.runPass(
      exportSourcePass,
      { "export.source": sourceKey },
      () => buildBurningSource({ image, morphImage, pixelHeight, pixelWidth, scene, settings }),
    );
    signal.throwIfAborted();
    const renderer = await rendererPipeline.runPass(
      exportRendererPass,
      { "renderer.export": EXPORT_RENDERER_KEY },
      (passContext) =>
        passContext.getOrCreateResource(
          [EXPORT_RENDERER_KEY],
          () => new BurningGlRenderer(createBurningCanvas(1, 1)),
          (owned) => owned.dispose(),
        ),
    );
    await rendererPipeline.runPass(exportFirePass, undefined, () => {
      renderer.render(
        {
          heat: source.heat,
          heatRevision: source.heatRevision,
          loopLength: state.timeline.durationSeconds * settings.motion.speed,
          mask: source.mask,
          maskRevision: source.maskRevision,
          morph: source.morph,
          morphWeight: getBurningMorphWeight(timelineProgress, settings.morph.hold),
          progress: timelineProgress,
          settings,
        },
        pixelWidth,
        pixelHeight,
      );
      context.save();
      try {
        context.drawImage(renderer.canvas, frame.x, frame.y, frame.width, frame.height);
      } finally {
        context.restore();
      }
    });
  },
};
