import * as React from "react";
import {
  getToolcraftTimelineLoopProgress,
  type ToolcraftState,
} from "@/toolcraft/runtime";
import {
  useToolcraftPipeline,
  useToolcraftProductSceneFrame,
  useToolcraftSelector,
  useToolcraftMediaPresentationUrls,
  useToolcraftViewportInteractionActive,
} from "@/toolcraft/runtime/react";

import { BurningGlRenderer } from "./burning-gl";
import {
  BURNING_IMAGE_TARGET,
  BURNING_MORPH_IMAGE_TARGET,
  decodeBurningImage,
  findBurningImageAsset,
  getDecodedBurningImage,
  type BurningImageSource,
} from "./burning-image";
import { isBurningPreviewBackingSupported } from "./burning-limits";
import {
  previewFirePass,
  previewRendererPass,
  previewSourcePass,
} from "./burning-pipeline";
import {
  buildBurningSource,
  getBurningSourceKey,
  type BurningSource,
} from "./burning-source";
import { getBurningMorphWeight, readBurningSettings } from "./burning-values";
import styles from "./burning-renderer.module.css";

type RenderInputs = Readonly<{
  mediaAssets: ToolcraftState["mediaAssets"];
  canvasHeight: number;
  canvasWidth: number;
  currentTimeSeconds: number;
  durationSeconds: number;
  isPlaying: boolean;
  values: ToolcraftState["values"];
}>;

const selectRenderInputs = (state: ToolcraftState): RenderInputs => ({
  mediaAssets: state.mediaAssets,
  canvasHeight: state.canvas.size.height,
  canvasWidth: state.canvas.size.width,
  currentTimeSeconds: state.timeline.currentTimeSeconds,
  durationSeconds: state.timeline.durationSeconds,
  isPlaying: state.timeline.isPlaying,
  values: state.values,
});

const renderInputsEqual = (previous: RenderInputs, next: RenderInputs): boolean =>
  previous.values === next.values &&
  previous.mediaAssets === next.mediaAssets &&
  previous.canvasHeight === next.canvasHeight &&
  previous.canvasWidth === next.canvasWidth &&
  previous.currentTimeSeconds === next.currentTimeSeconds &&
  previous.durationSeconds === next.durationSeconds &&
  previous.isPlaying === next.isPlaying;

let nextRendererId = 0;

function readRenderScale(values: ToolcraftState["values"]): number {
  const value = Number(values["canvas.renderScale"] ?? 2);
  return Number.isFinite(value) ? Math.min(2, Math.max(1, value)) : 2;
}

/** Ready upload for `target`, decoded once per durable resource and shared with export. */
function useDecodedBurningImage(
  mediaAssets: ToolcraftState["mediaAssets"],
  target: string,
): BurningImageSource | null {
  const imageAsset = React.useMemo(() => findBurningImageAsset(mediaAssets, target), [mediaAssets, target]);
  const imageAssets = React.useMemo(() => (imageAsset ? [imageAsset] : []), [imageAsset]);
  const imageUrls = useToolcraftMediaPresentationUrls(imageAssets);
  const imageUrl = imageAsset ? imageUrls.get(imageAsset.id) : undefined;
  const [decodedRef, setDecodedRef] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!imageAsset || !imageUrl) return;
    let active = true;
    void decodeBurningImage(imageAsset.resourceRef, imageUrl)
      .then(() => {
        if (active) setDecodedRef(imageAsset.resourceRef);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [imageAsset, imageUrl]);
  return React.useMemo<BurningImageSource | null>(() => {
    if (!imageAsset || decodedRef !== imageAsset.resourceRef) return null;
    const bitmap = getDecodedBurningImage(imageAsset.resourceRef);
    return bitmap ? { bitmap, resourceRef: imageAsset.resourceRef, transform: imageAsset.transform ?? {} } : null;
  }, [decodedRef, imageAsset]);
}

export function BurningRenderer(): React.JSX.Element | null {
  const frame = useToolcraftProductSceneFrame();
  const pipeline = useToolcraftPipeline();
  const inputs = useToolcraftSelector(selectRenderInputs, renderInputsEqual);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const rendererId = React.useMemo(() => `burning-preview-${(nextRendererId += 1)}`, []);
  const viewportInteractionActive = useToolcraftViewportInteractionActive();
  const [source, setSource] = React.useState<BurningSource | null>(null);
  const [renderedFrames, setRenderedFrames] = React.useState(0);

  const settings = React.useMemo(() => readBurningSettings(inputs.values), [inputs.values]);
  const scene = React.useMemo(
    () => ({ height: inputs.canvasHeight, width: inputs.canvasWidth }),
    [inputs.canvasHeight, inputs.canvasWidth],
  );
  const rect = frame.kind === "ready" ? frame.rect : null;
  const pixelRatio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const renderScale = readRenderScale(inputs.values);
  const backingWidth = rect ? Math.max(1, Math.round(rect.width * pixelRatio * renderScale)) : 1;
  const backingHeight = rect ? Math.max(1, Math.round(rect.height * pixelRatio * renderScale)) : 1;
  const backingSupported = isBurningPreviewBackingSupported(backingWidth, backingHeight);
  const imageSource = useDecodedBurningImage(inputs.mediaAssets, BURNING_IMAGE_TARGET);
  const morphImageSource = useDecodedBurningImage(inputs.mediaAssets, BURNING_MORPH_IMAGE_TARGET);
  const sourceKey = React.useMemo(
    () => getBurningSourceKey(settings, scene, imageSource, morphImageSource),
    [imageSource, morphImageSource, settings, scene],
  );
  const progress = getToolcraftTimelineLoopProgress({
    currentTimeSeconds: inputs.currentTimeSeconds,
    durationSeconds: inputs.durationSeconds,
  });
  const loopLength = inputs.durationSeconds * settings.motion.speed;

  // The source rebuilds only when its key (text, typography, height, base, wind, canvas) or the
  // backing resolution changes; the latest settings/scene are read through a ref.
  const sourceInputsRef = React.useRef({ imageSource, morphImageSource, scene, settings });
  sourceInputsRef.current = { imageSource, morphImageSource, scene, settings };
  const hasRect = rect !== null;
  React.useEffect(() => {
    if (!pipeline || !hasRect || !backingSupported || !sourceKey) return;
    let active = true;
    const {
      imageSource: sourceImage,
      morphImageSource: sourceMorphImage,
      scene: sourceScene,
      settings: sourceSettings,
    } = sourceInputsRef.current;
    void pipeline
      .runPass(previewSourcePass, undefined, () =>
        buildBurningSource({
          image: sourceImage,
          morphImage: sourceMorphImage,
          pixelHeight: backingHeight,
          pixelWidth: backingWidth,
          scene: sourceScene,
          settings: sourceSettings,
        }),
      )
      .then((built) => {
        if (active) setSource(built);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pipeline, sourceKey, backingWidth, backingHeight, backingSupported, hasRect]);

  // Coalesced frame scheduling: at most one draw per animation frame, and none while the
  // previous frame is still executing on the GPU, so the main thread never queues stale work.
  const latestFrameRef = React.useRef<
    (Readonly<{ height: number; progress: number; source: BurningSource; width: number }> & { loopLength: number; settings: typeof settings }) | null
  >(null);
  const frameHandleRef = React.useRef<number | null>(null);
  const drawingRef = React.useRef(false);
  const [renderedProgress, setRenderedProgress] = React.useState<number | null>(null);
  const [renderedMorph, setRenderedMorph] = React.useState<number | null>(null);

  const scheduleFrame = React.useCallback(() => {
    if (frameHandleRef.current !== null || typeof window === "undefined") return;
    frameHandleRef.current = window.requestAnimationFrame(() => {
      frameHandleRef.current = null;
      const canvas = canvasRef.current;
      const request = latestFrameRef.current;
      if (!pipeline || !canvas || !request || drawingRef.current) return;
      drawingRef.current = true;
      void (async () => {
        const renderer = await pipeline.runPass(
          previewRendererPass,
          { "renderer.preview": rendererId },
          (context) =>
            context.getOrCreateResource(
              [rendererId],
              () => new BurningGlRenderer(canvas),
              (owned) => owned.dispose(),
            ),
        );
        if (renderer.isBusy()) return;
        if (latestFrameRef.current === request) latestFrameRef.current = null;
        await pipeline.runPass(previewFirePass, undefined, () => {
          renderer.render(
            {
              heat: request.source.heat,
              heatRevision: request.source.heatRevision,
              loopLength: request.loopLength,
              mask: request.source.mask,
              maskRevision: request.source.maskRevision,
              morph: request.source.morph,
              morphWeight: getBurningMorphWeight(request.progress, request.settings.morph.hold),
              progress: request.progress,
              settings: request.settings,
            },
            request.width,
            request.height,
          );
        });
        setRenderedProgress(request.progress);
        setRenderedMorph(
          request.source.morph ? getBurningMorphWeight(request.progress, request.settings.morph.hold) : null,
        );
        setRenderedFrames((count) => count + 1);
      })()
        .catch(() => undefined)
        .finally(() => {
          drawingRef.current = false;
          if (latestFrameRef.current) scheduleFrame();
        });
    });
  }, [pipeline, rendererId]);

  React.useEffect(
    () => () => {
      if (frameHandleRef.current !== null) window.cancelAnimationFrame(frameHandleRef.current);
      frameHandleRef.current = null;
    },
    [],
  );

  React.useLayoutEffect(() => {
    if (!source || !backingSupported) return;
    if (viewportInteractionActive && inputs.isPlaying) return;
    latestFrameRef.current = {
      height: backingHeight,
      loopLength,
      progress,
      settings,
      source,
      width: backingWidth,
    };
    scheduleFrame();
  }, [
    backingHeight,
    backingSupported,
    backingWidth,
    inputs.isPlaying,
    loopLength,
    progress,
    scheduleFrame,
    settings,
    source,
    viewportInteractionActive,
  ]);

  if (!rect) return null;
  return (
    <canvas
      aria-label="Burning type"
      className={styles.canvas}
      data-burning-blend={settings.appearance.blend}
      data-burning-source-mode={settings.source.mode}
      data-burning-image={imageSource ? imageSource.resourceRef : ""}
      data-burning-morph-mode={settings.morph.mode}
      data-burning-morph-image={morphImageSource ? morphImageSource.resourceRef : ""}
      data-burning-morph-key={source?.morph ? source.morph.maskRevision : ""}
      data-burning-morph-weight={renderedMorph === null ? "" : renderedMorph.toFixed(4)}
      data-burning-duration={inputs.durationSeconds}
      data-burning-playing={inputs.isPlaying ? "true" : "false"}
      data-burning-text={source?.text.content ?? ""}
      data-burning-font-id={source?.text.typography.fontId ?? ""}
      data-burning-font-weight={source?.text.typography.fontWeight ?? ""}
      data-burning-font-size={source?.text.typography.fontSize ?? ""}
      data-burning-letter-spacing={source?.text.typography.letterSpacing ?? ""}
      data-burning-line-height={source?.text.typography.lineHeight ?? ""}
      data-burning-text-case={source?.text.typography.textCase ?? ""}
      data-burning-text-color={settings.text.typography.color}
      data-burning-text-opacity={settings.text.typography.opacity}
      data-burning-font-family={source?.family ?? ""}
      data-burning-frames={renderedFrames}
      data-burning-progress={renderedProgress === null ? "" : renderedProgress.toFixed(5)}
      data-burning-ready={source ? "true" : "false"}
      data-burning-unsupported={backingSupported ? undefined : "backing-too-large"}
      data-burning-source-key={source ? source.maskRevision : ""}
      data-toolcraft-generated-output=""
      data-toolcraft-product-output="burning-type"
      height={backingHeight}
      ref={canvasRef}
      width={backingWidth}
    />
  );
}
