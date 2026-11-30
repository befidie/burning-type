import {
  defineToolcraftDiscreteFixtureAdapter,
  defineToolcraftFixtureAdapter,
  defineToolcraftPerformance,
  deriveToolcraftPerformancePaths,
  type ToolcraftEnvelopePerformanceConfig,
  type ToolcraftPerformanceScenario,
} from "@/toolcraft/runtime";

import { appSchema } from "./app-schema";
import { burningRendererPipelineRegistration } from "./burning/burning-pipeline";
import {
  BURNING_MAX_PREVIEW_BACKING_PIXELS,
  createBurningPreviewPixelFixture,
  type BurningPreviewPixelFixture,
} from "./burning/burning-limits";

export { burningRendererPipelineRegistration as appRendererPipelineRegistration } from "./burning/burning-pipeline";

const previewPixelFixture = defineToolcraftFixtureAdapter<BurningPreviewPixelFixture>({
  apply: createBurningPreviewPixelFixture,
  dimensionId: "preview-pixels",
  observe: ({ backingHeight, backingWidth }) => backingHeight * backingWidth,
});

const exportLongEdgeFixture = defineToolcraftDiscreteFixtureAdapter({
  dimensionId: "export-long-edge",
  domain: {
    kind: "schema-options",
    optionValues: ["2k", "4k", "8k"],
    target: "export.image.resolution",
  },
  entries: [
    { appliedValue: "2k", value: 2_048 },
    { appliedValue: "4k", value: 4_096 },
    { appliedValue: "8k", value: 8_192 },
  ],
});

const exportPixelFixture = defineToolcraftDiscreteFixtureAdapter({
  dimensionId: "export-pixels",
  domain: {
    attestation:
      "The three long-edge options applied to the square default artboard (the maximum-area aspect for a fixed long edge) exhaust the reachable exported pixel counts.",
    inputs: ["export-long-edge"],
    kind: "derived",
  },
  entries: [
    { appliedValue: "2k", value: 4_194_304 },
    { appliedValue: "4k", value: 16_777_216 },
    { appliedValue: "8k", value: 67_108_864 },
  ],
});

const workloadEnvelope = {
  dimensions: [
    {
      defaultValue: 18_662_400,
      batchMax: BURNING_MAX_PREVIEW_BACKING_PIXELS,
      id: "preview-pixels",
      interactiveMax: BURNING_MAX_PREVIEW_BACKING_PIXELS,
      mapping: "direct",
      source: { kind: "runtime-state", path: "canvas.backingPixelsAtSelectedRenderScale" },
      unit: "pixels",
    },
    {
      batchMax: 8_192,
      customMappingReason: "The image resolution option maps to its exact numeric long edge.",
      defaultValue: 4_096,
      id: "export-long-edge",
      mapping: "custom",
      source: { kind: "schema-target", target: "export.image.resolution" },
      unit: "pixels",
    },
    {
      batchMax: 67_108_864,
      defaultValue: 16_777_216,
      id: "export-pixels",
      mapping: "direct",
      source: { inputs: ["export-long-edge"], kind: "derived" },
      unit: "pixels",
    },
  ],
} satisfies ToolcraftEnvelopePerformanceConfig["workloadEnvelope"];

const basePerformance = defineToolcraftPerformance({
  fixtureAdapters: {
    dimensions: {
      "export-long-edge": exportLongEdgeFixture,
      "export-pixels": exportPixelFixture,
      "preview-pixels": previewPixelFixture,
    },
  },
  rendererPipeline: burningRendererPipelineRegistration,
  rendererStrategy: "webgl",
  rendererTechnique: {
    exportRenderer: "webgl",
    fidelityRisks: [
      "Preview and export must sample the same loop progress, text mask and flame source so exported frames match the preview.",
      "The 1-bit threshold makes small numeric differences visible as flipped edge pixels.",
    ],
    gpu: {
      export: {
        backend: "webgl",
        exception: {
          evidence:
            "The inspected burning-type prototype renders this effect with one stateless WebGL fragment pass; the port keeps that renderer for output parity.",
          kind: "reference-parity",
        },
        provider: "reference-runtime",
      },
      preview: {
        backend: "webgl",
        exception: {
          evidence:
            "The inspected burning-type prototype renders this effect with one stateless WebGL fragment pass; the port keeps that renderer for output parity.",
          kind: "reference-parity",
        },
        provider: "reference-runtime",
      },
    },
    intentionalRasterizationReason:
      "The product is a per-pixel thresholded noise field; its output is raster-native.",
    layers: [
      {
        content: ["shader", "text"],
        exportMode: "included",
        id: "burningType",
        kind: "product-foreground",
        primitiveCount: "high",
        renderer: "webgl",
        uiSelector: 'canvas[data-toolcraft-product-output="burning-type"]',
      },
    ],
    performanceRisks: [
      "Retina backing (CSS × DPR × 2) multiplies fragment work; each pixel evaluates the flame field twice for the seamless loop.",
      "Text/typography edits rebuild the text mask and a 1024px flame source field on the main thread.",
    ],
    previewRenderer: "webgl",
    productRepresentation: "pixel",
    referenceRendererChangeReason:
      "The reference prototype's single-pass WebGL shader is kept; Toolcraft owns the background, timeline time and export, so the shader outputs a transparent foreground at loop progress.",
    rendererStrategy: "webgl",
    sourceRepresentation: "procedural-data",
    whyNotAlternativeStrategies: [
      "Canvas 2D cannot evaluate multi-octave domain-warped noise per pixel at retina resolution in real time.",
      "WebGPU/VGPU is unnecessary for a stateless single render pass and would drop parity with the inspected WebGL prototype.",
    ],
  },
  scenarios: [],
  usesCustomRenderer: true,
  workloadEnvelope,
} satisfies ToolcraftEnvelopePerformanceConfig);

function scenarioLocator(
  path: Readonly<{ interaction: string; targets: readonly string[] }>,
): Readonly<Record<string, string>> {
  const first = path.targets[0] ?? "";
  if (path.interaction === "control-drag" || path.interaction === "control-change") {
    return { uiSelector: `[data-toolcraft-control-target="${first}"]` };
  }
  if (path.interaction === "timeline-playback" || path.interaction === "timeline-scrub") {
    return { uiSelector: '[aria-label="Playback position"]' };
  }
  return {};
}

function createScenarios(
  performance: ToolcraftEnvelopePerformanceConfig,
): ToolcraftPerformanceScenario[] {
  return deriveToolcraftPerformancePaths(appSchema, performance).map(
    (path): ToolcraftPerformanceScenario => {
      const common = {
        automated: true,
        automatedTestName: `perf: burning ${path.id}`,
        browser: true,
        browserTestName: `browser perf: burning ${path.id}`,
        coversTargets: path.targets,
        expectedObservable: `The ${path.interaction} path keeps full-quality burning output.`,
        fixture: "default burning composition",
        id: `burning-${path.id}`,
        pathId: path.id,
        ...(path.targets.length === 1 ? { target: path.targets[0] } : {}),
      };
      if (path.interaction === "export") {
        return {
          ...common,
          actionValue: "export.png",
          completionEvidence: "download",
          controlLabel: "Export PNG",
          interaction: "export",
        };
      }
      return { ...common, ...scenarioLocator(path), interaction: path.interaction };
    },
  );
}

export const appPerformance: ToolcraftEnvelopePerformanceConfig = defineToolcraftPerformance({
  ...basePerformance,
  scenarios: createScenarios(basePerformance),
});

export const appPerformancePaths = deriveToolcraftPerformancePaths(appSchema, appPerformance);
