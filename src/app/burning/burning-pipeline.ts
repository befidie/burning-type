import {
  registerToolcraftRendererPipeline,
  type ToolcraftRendererPipelinePassContract,
} from "@/toolcraft/runtime";

import type { BurningGlRenderer } from "./burning-gl";
import type { BurningSource } from "./burning-source";

type BurningPasses = {
  "export-fire": ToolcraftRendererPipelinePassContract<void>;
  "export-renderer": ToolcraftRendererPipelinePassContract<
    BurningGlRenderer,
    BurningGlRenderer,
    readonly [string]
  >;
  "export-source": ToolcraftRendererPipelinePassContract<BurningSource>;
  "preview-fire": ToolcraftRendererPipelinePassContract<void>;
  "preview-renderer": ToolcraftRendererPipelinePassContract<
    BurningGlRenderer,
    BurningGlRenderer,
    readonly [string]
  >;
  "preview-source": ToolcraftRendererPipelinePassContract<BurningSource>;
};

/** Targets whose edits rebuild the text mask and the wind-dragged flame source field. */
export const BURNING_SOURCE_DRAG_TARGETS = [
  "fire.base",
  "morph.imageScale",
  "source.imageScale",
  "fire.height",
  "motion.windAngle",
  "text.positionY",
] as const;

/** Slider targets consumed only as shader uniforms. */
export const BURNING_UNIFORM_DRAG_TARGETS = [
  "appearance.grain",
  "appearance.protect",
  "dissolve.amount",
  "dissolve.reach",
  "embers.amount",
  "fire.amount",
  "fire.scale",
  "fire.seed",
  "fire.softness",
  "fire.turbulence",
  "morph.hold",
  "morph.melt",
  "motion.bend",
  "motion.speed",
] as const;

export const BURNING_SOURCE_CHANGE_TARGETS = [
  "morph.imageMask",
  "morph.mode",
  "morph.text",
  "source.imageMask",
  "source.mode",
  "text.content",
  "text.typography",
] as const;

export const BURNING_UNIFORM_CHANGE_TARGETS = [
  "appearance.blend",
  "appearance.fireColor",
] as const;

const SCENE_BOUNDS = {
  kind: "intrinsic",
  reason:
    "The burning text composition is authored inside the canvas frame: text is centred in it and flames are clamped to its UV domain.",
} as const;

const previewPasses = ["preview-source", "preview-fire"] as const;

export const burningRendererPipelineDescriptor = {
    interactionInvalidation: [
      {
        interaction: "initial-render",
        invalidates: ["preview-renderer", ...previewPasses],
        targets: ["canvas.initial-render"],
      },
      {
        interaction: "control-drag",
        invalidates: previewPasses,
        mustNotInvalidate: ["preview-renderer"],
        retainedAccesses: ["preview-renderer"],
        targets: BURNING_SOURCE_DRAG_TARGETS,
      },
      {
        interaction: "control-drag",
        invalidates: ["preview-fire"],
        mustNotInvalidate: ["preview-renderer", "preview-source"],
        retainedAccesses: ["preview-renderer"],
        targets: BURNING_UNIFORM_DRAG_TARGETS,
      },
      {
        interaction: "control-change",
        invalidates: previewPasses,
        mustNotInvalidate: ["preview-renderer"],
        retainedAccesses: ["preview-renderer"],
        targets: [
          ...BURNING_SOURCE_CHANGE_TARGETS,
          "canvas.infinity",
          "canvas.aspectRatio",
          "canvas.size.width",
          "canvas.size.height",
          "canvas.renderScale",
        ],
      },
      {
        interaction: "control-change",
        invalidates: ["preview-fire"],
        mustNotInvalidate: ["preview-renderer", "preview-source"],
        retainedAccesses: ["preview-renderer"],
        targets: [...BURNING_UNIFORM_CHANGE_TARGETS, "export.includeBackground", "appearance.background"],
      },
      {
        interaction: "media-import",
        invalidates: previewPasses,
        mustNotInvalidate: ["preview-renderer"],
        retainedAccesses: ["preview-renderer"],
        targets: ["source.image", "morph.image"],
      },
      {
        interaction: "timeline-playback",
        invalidates: ["preview-fire"],
        mustNotInvalidate: ["preview-renderer", "preview-source"],
        retainedAccesses: ["preview-renderer"],
        targets: ["timeline.time"],
      },
      {
        interaction: "timeline-scrub",
        invalidates: ["preview-fire"],
        mustNotInvalidate: ["preview-renderer", "preview-source"],
        retainedAccesses: ["preview-renderer"],
        targets: ["timeline.time"],
      },
      {
        interaction: "viewport-drag",
        invalidates: [],
        mustNotInvalidate: ["preview-renderer", ...previewPasses],
        targets: ["canvas.viewport.offset"],
      },
      {
        interaction: "viewport-zoom",
        invalidates: [],
        mustNotInvalidate: ["preview-renderer", ...previewPasses],
        targets: ["canvas.viewport.zoom"],
      },
      {
        interaction: "export",
        invalidates: ["export-source", "export-fire"],
        mustNotInvalidate: ["export-renderer"],
        retainedAccesses: ["export-renderer"],
        targets: ["actions.output"],
      },
    ],
    passes: [
      {
        cacheKey: ["renderer.preview"],
        cost: { dimensions: [], frequency: "once", relationship: "constant" },
        gpu: { resources: "sampled-textures", stage: "render", state: "stateless", surfaces: ["preview"] },
        id: "preview-renderer",
        inputs: ["renderer.preview"],
        invalidatedBy: ["renderer.preview"],
        kind: "preprocess",
        lifecycle: { cache: "retained-resource", resourceScope: "renderer" },
        output: "intermediate",
        quality: "full",
        runsOn: "gpu",
        sceneBounds: SCENE_BOUNDS,
      },
      {
        cost: { dimensions: ["preview-pixels"], frequency: "discrete", relationship: "linear" },
        id: "preview-source",
        inputs: [
          ...BURNING_SOURCE_CHANGE_TARGETS,
          ...BURNING_SOURCE_DRAG_TARGETS,
          "canvas.backing.width",
          "canvas.backing.height",
        ],
        invalidatedBy: [
          ...BURNING_SOURCE_CHANGE_TARGETS,
          ...BURNING_SOURCE_DRAG_TARGETS,
          "canvas.backing.width",
          "canvas.backing.height",
        ],
        kind: "text-layout",
        lifecycle: { cache: "none", resourceScope: "call" },
        output: "intermediate",
        quality: "retina",
        runsOn: "main",
        sceneBounds: SCENE_BOUNDS,
      },
      {
        cost: { dimensions: ["preview-pixels"], frequency: "frame", relationship: "linear" },
        gpu: { resources: "sampled-textures", stage: "render", state: "stateless", surfaces: ["preview"] },
        id: "preview-fire",
        inputs: [
          "preview-renderer",
          "preview-source",
          ...BURNING_UNIFORM_DRAG_TARGETS,
          ...BURNING_UNIFORM_CHANGE_TARGETS,
          "timeline.time",
        ],
        invalidatedBy: [
          "preview-source",
          ...BURNING_UNIFORM_DRAG_TARGETS,
          ...BURNING_UNIFORM_CHANGE_TARGETS,
          "timeline.time",
        ],
        kind: "composite",
        lifecycle: { cache: "none", resourceScope: "call" },
        output: "preview",
        quality: "retina",
        runsOn: "gpu",
        sceneBounds: SCENE_BOUNDS,
      },
      {
        cacheKey: ["renderer.export"],
        cost: { dimensions: [], frequency: "once", relationship: "constant" },
        gpu: { resources: "sampled-textures", stage: "render", state: "stateless", surfaces: ["export"] },
        id: "export-renderer",
        inputs: ["renderer.export"],
        invalidatedBy: ["renderer.export"],
        kind: "preprocess",
        lifecycle: { cache: "retained-resource", resourceScope: "renderer" },
        output: "intermediate",
        quality: "export",
        runsOn: "gpu",
        sceneBounds: SCENE_BOUNDS,
      },
      {
        cacheKey: ["export.source"],
        cost: { dimensions: ["export-pixels"], frequency: "batch", relationship: "linear" },
        id: "export-source",
        inputs: [...BURNING_SOURCE_CHANGE_TARGETS, ...BURNING_SOURCE_DRAG_TARGETS, "export.image.resolution"],
        invalidatedBy: [...BURNING_SOURCE_CHANGE_TARGETS, ...BURNING_SOURCE_DRAG_TARGETS, "export.image.resolution"],
        kind: "text-layout",
        lifecycle: { cache: "memoized", resourceScope: "interaction" },
        output: "intermediate",
        quality: "export",
        runsOn: "main",
        sceneBounds: SCENE_BOUNDS,
      },
      {
        cost: { dimensions: ["export-pixels"], frequency: "batch", relationship: "linear" },
        gpu: { resources: "sampled-textures", stage: "render", state: "stateless", surfaces: ["export"] },
        id: "export-fire",
        inputs: ["export-renderer", "export-source", "timeline.time"],
        invalidatedBy: ["export-source", "timeline.time"],
        kind: "export",
        lifecycle: { cache: "none", resourceScope: "call" },
        output: "export",
        quality: "export",
        runsOn: "gpu",
      },
    ],
    runtimeId: "burning-type-v1",
  } as const;

export const burningRendererPipelineRegistration =
  registerToolcraftRendererPipeline<BurningPasses>()(burningRendererPipelineDescriptor);

export const previewRendererPass = burningRendererPipelineRegistration.getPass("preview-renderer");
export const previewSourcePass = burningRendererPipelineRegistration.getPass("preview-source");
export const previewFirePass = burningRendererPipelineRegistration.getPass("preview-fire");
export const exportRendererPass = burningRendererPipelineRegistration.getPass("export-renderer");
export const exportSourcePass = burningRendererPipelineRegistration.getPass("export-source");
export const exportFirePass = burningRendererPipelineRegistration.getPass("export-fire");
