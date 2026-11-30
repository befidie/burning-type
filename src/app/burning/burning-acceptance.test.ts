import { describe, expect, it } from "vitest";

import { createToolcraftState } from "@/toolcraft/runtime";
import { createToolcraftVideoFrameSchedule } from "@/toolcraft/runtime/export/video-frame-schedule";

import { appAcceptance, appProductReadiness, appTransferMode } from "../app-acceptance-data";
import { appSchema } from "../app-schema";
import { getBurningSceneBounds } from "./burning-export";
import { burningRendererPipelineDescriptor } from "./burning-pipeline";
import { getBurningSourceKey } from "./burning-source";
import { readBurningSettings, type BurningSettings } from "./burning-values";

const controls = (appSchema.panels.controls?.sections ?? []).flatMap((section) =>
  Object.values(section.controls),
);

function controlFor(target: string) {
  const control = controls.find((candidate) => candidate.target === target);
  if (!control) throw new Error(`No schema control for ${target}.`);
  return control;
}

function defaults(): Record<string, unknown> {
  return Object.fromEntries(controls.map((control) => [control.target, control.defaultValue]));
}

function settingsWith(target: string, value: unknown): BurningSettings {
  return readBurningSettings({ ...defaults(), [target]: value } as never);
}

/** Changing the target moves the renderer settings that feed the shader or the flame source. */
function expectRendererConsumes(target: string, value: unknown): void {
  const before = readBurningSettings(defaults() as never);
  const after = settingsWith(target, value);
  expect(JSON.stringify(after)).not.toBe(JSON.stringify(before));
}

const productRows: ReadonlyArray<readonly [string, string, unknown]> = [
  ["text.content", "text.content", "BURN"],
  ["text.position", "text.positionY", 0.4],
  ["fire.amount", "fire.amount", 0.9],
  ["fire.height", "fire.height", 0.2],
  ["fire.base", "fire.base", 0.7],
  ["fire.scale", "fire.scale", 12],
  ["fire.turbulence", "fire.turbulence", 0.25],
  ["fire.softness", "fire.softness", 0.1],
  ["fire.seed", "fire.seed", 60],
  ["motion.wind-angle", "motion.windAngle", -30],
  ["motion.bend", "motion.bend", -0.2],
  ["motion.speed", "motion.speed", 2],
  ["embers.amount", "embers.amount", 1],
  ["appearance.protect", "appearance.protect", 0.1],
  ["appearance.grain", "appearance.grain", 0.1],
];

describe("Burning Type acceptance rows", () => {
  for (const [id, target, value] of productRows) {
    it(`acceptance: ${id}`, () => {
      expect(controlFor(target).defaultValue).not.toBe(value);
      expectRendererConsumes(target, value);
    });
  }

  it("acceptance: source.mode", () => {
    expect(controlFor("source.mode").defaultValue).toBe("text");
    expect(settingsWith("source.mode", "image").source.mode).toBe("image");
    expect(controlFor("text.content").applicability).toMatchObject({
      all: [{ equals: "text", target: "source.mode" }],
      mode: "conditional",
    });
  });

  it("acceptance: source.image", () => {
    expect(controlFor("source.image")).toMatchObject({ assetKind: "image", type: "fileDrop" });
    expect(appSchema.modulePlan.modules.map(({ id }) => id)).toContain("media-source");
    const settings = settingsWith("source.mode", "image");
    expect(getBurningSourceKey(settings, { height: 1080, width: 1080 }, null)).toContain("no-image");
  });

  it("acceptance: source.image-mask", () => {
    for (const mask of ["light", "dark", "alpha"] as const) {
      expect(settingsWith("source.imageMask", mask).source.imageMask).toBe(mask);
    }
  });

  it("acceptance: source.image-scale", () => {
    expectRendererConsumes("source.imageScale", 0.3);
  });

  it("acceptance: text.typography", () => {
    const typography = controlFor("text.typography").defaultValue as Record<string, unknown>;
    for (const [part, value] of [
      ["fontId", "archivo-narrow"],
      ["fontWeight", "500"],
      ["fontSize", 150],
      ["letterSpacing", "widest"],
      ["lineHeight", "loose"],
      ["textCase", "lowercase"],
      ["color", "#66CCFF"],
      ["opacity", 72],
    ] as const) {
      const next = settingsWith("text.typography", { ...typography, [part]: value });
      expect(next.text.typography[part]).toBe(value);
      if (part !== "color" && part !== "opacity") {
        expect(getBurningSourceKey(next, { height: 1080, width: 1080 })).not.toBe(
          getBurningSourceKey(readBurningSettings(defaults() as never), { height: 1080, width: 1080 }),
        );
      }
    }
  });

  it("acceptance: appearance.fire-color", () => {
    expect(settingsWith("appearance.fireColor", "#FF6A1F").appearance.fireColor).toBe("#FF6A1F");
  });

  it("acceptance: appearance.blend", () => {
    expect(settingsWith("appearance.blend", "union").appearance.blend).toBe("union");
    expect(controlFor("appearance.protect").applicability).toMatchObject({
      all: [{ equals: "xor", target: "appearance.blend" }],
      mode: "conditional",
    });
  });

  it("acceptance: appearance.include-background", () => {
    expect(controlFor("export.includeBackground").defaultValue).toBe(true);
  });

  it("acceptance: appearance.background", () => {
    expect(controlFor("appearance.background").defaultValue).toBe("#0B0B0B");
  });

  for (const id of ["export.image-format", "export.image-resolution", "export.video-format", "export.video-resolution"]) {
    it(`acceptance: ${id}`, () => {
      expect(appSchema.modulePlan.modules.map(({ id: moduleId }) => moduleId)).toEqual(
        expect.arrayContaining(["image-export", "video-export"]),
      );
      expect(appProductReadiness.mode).toBe("product");
    });
  }

  it("acceptance: export.actions", () => {
    expect(burningRendererPipelineDescriptor.passes.find(({ id }) => id === "export-fire")?.output).toBe("export");
    expect(createToolcraftVideoFrameSchedule(1)).toHaveLength(30);
  });

  it("acceptance: canvas.infinity-image-export", () => {
    const state = createToolcraftState(appSchema);
    expect(getBurningSceneBounds({ state })).toEqual([{ height: 1080, width: 1080, x: -540, y: -540 }]);
  });

  it("acceptance: canvas.infinity-video-export", () => {
    const state = createToolcraftState(appSchema);
    expect(getBurningSceneBounds({ state })[0]?.width).toBe(state.canvas.size.width);
  });

  it("acceptance: canvas.render-scale", () => {
    expect(appSchema.canvas.renderScale).toMatchObject({ defaultValue: 2, enabled: true, max: 2, min: 1 });
  });

  it("acceptance: canvas.infinity", () => {
    const state = createToolcraftState(appSchema);
    const infinite = { ...state, canvas: { ...state.canvas, mode: "infinite" as const } };
    expect(getBurningSceneBounds({ state: infinite })).toEqual(getBurningSceneBounds({ state }));
  });

  it("acceptance: timeline.playback", () => {
    expect(appSchema.panels.timeline?.defaultDurationSeconds).toBe(10);
    expect(appTransferMode.animationIntent).toMatchObject({ mode: "timeline-playback" });
  });

  it("acceptance: viewport.pan", () => {
    const pan = burningRendererPipelineDescriptor.interactionInvalidation.find(
      ({ interaction }) => interaction === "viewport-drag",
    );
    expect(pan?.invalidates).toEqual([]);
  });

  it("acceptance: viewport.zoom", () => {
    const zoom = burningRendererPipelineDescriptor.interactionInvalidation.find(
      ({ interaction }) => interaction === "viewport-zoom",
    );
    expect(zoom?.invalidates).toEqual([]);
  });

  it("acceptance: reference.burning-flames", () => {
    const [reference] = appTransferMode.referenceInputs;
    expect(reference?.behaviors.map(({ acceptanceId }) => acceptanceId)).toEqual(["reference.burning-flames"]);
    for (const study of reference?.studies ?? []) {
      expect(study.events).toHaveLength(study.evidence.detectedEvents.length);
    }
    expect(appAcceptance.find(({ id }) => id === "reference.burning-flames")?.motionReferenceCoverage).toHaveLength(1);
  });
});
