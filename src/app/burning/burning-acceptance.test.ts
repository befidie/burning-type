import { describe, expect, it } from "vitest";

import { createToolcraftState } from "@/toolcraft/runtime";
import { createToolcraftVideoFrameSchedule } from "@/toolcraft/runtime/export/video-frame-schedule";

import { appAcceptance, appProductReadiness, appTransferMode } from "../app-acceptance-data";
import { appSchema } from "../app-schema";
import { getBurningSceneBounds } from "./burning-export";
import { burningRendererPipelineDescriptor } from "./burning-pipeline";
import { getBurningSourceKey } from "./burning-source";
import { BURNING_SDF_RANGE, buildBurningMorphDistanceField, type BurningHeatField } from "./burning-mask";
import {
  getBurningMorphTargetSettings,
  getBurningMorphWeight,
  readBurningSettings,
  type BurningSettings,
} from "./burning-values";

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
  ["dissolve.amount", "dissolve.amount", 0.7],
  ["dissolve.reach", "dissolve.reach", 0.9],
  ["morph.hold", "morph.hold", 0.8],
  ["morph.melt", "morph.melt", 0.9],
  ["morph.image-scale", "morph.imageScale", 0.3],
];

/** Square heat field whose mask channel is set inside `inside(x, y)`. */
function heatField(size: number, inside: (x: number, y: number) => boolean): BurningHeatField {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) pixels[(y * size + x) * 4] = inside(x, y) ? 255 : 0;
  }
  return { columns: size, pixels, rows: size };
}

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

  it("acceptance: morph.mode", () => {
    expect(controlFor("morph.mode").defaultValue).toBe("off");
    const off = readBurningSettings(defaults() as never);
    expect(getBurningMorphTargetSettings(off)).toBeNull();
    const text = getBurningMorphTargetSettings(settingsWith("morph.mode", "text"));
    expect(text?.source.mode).toBe("text");
    expect(text?.text.content).toBe(controlFor("morph.text").defaultValue);
    const image = getBurningMorphTargetSettings(settingsWith("morph.mode", "image"));
    expect(image?.source.mode).toBe("image");
    const scene = { height: 1080, width: 1080 };
    expect(getBurningSourceKey(settingsWith("morph.mode", "text"), scene)).not.toBe(getBurningSourceKey(off, scene));
    for (const target of ["morph.hold", "morph.melt"]) {
      expect(controlFor(target).applicability).toMatchObject({ all: [{ notEquals: "off", target: "morph.mode" }] });
    }
  });

  it("acceptance: morph.text", () => {
    const settings = { ...defaults(), "morph.mode": "text", "morph.text": "ASH" };
    expect(getBurningMorphTargetSettings(readBurningSettings(settings as never))?.text.content).toBe("ASH");
    expect(controlFor("morph.text").applicability).toMatchObject({ all: [{ equals: "text", target: "morph.mode" }] });
  });

  it("acceptance: morph.image", () => {
    expect(controlFor("morph.image")).toMatchObject({ assetKind: "image", target: "morph.image", type: "fileDrop" });
    const settings = settingsWith("morph.mode", "image");
    expect(getBurningSourceKey(settings, { height: 1080, width: 1080 }, null, null)).toContain("no-image");
  });

  it("acceptance: morph.image-mask", () => {
    for (const mask of ["light", "dark", "alpha"] as const) {
      const settings = readBurningSettings({ ...defaults(), "morph.imageMask": mask, "morph.mode": "image" } as never);
      expect(getBurningMorphTargetSettings(settings)?.source.imageMask).toBe(mask);
    }
  });

  it("morph weight is seamless, reaches the target mid-loop and honours Hold", () => {
    for (const hold of [0, 0.4, 0.9]) {
      expect(getBurningMorphWeight(0, hold)).toBeCloseTo(0, 6);
      expect(getBurningMorphWeight(1, hold)).toBeCloseTo(0, 6);
      expect(getBurningMorphWeight(0.5, hold)).toBeCloseTo(1, 6);
    }
    expect(getBurningMorphWeight(0.25, 0)).toBeCloseTo(0.5, 6);
    expect(getBurningMorphWeight(0.15, 0.8)).toBe(0);
    expect(getBurningMorphWeight(0.35, 0.8)).toBe(1);
  });

  it("morph distance field is signed around 128 for both shapes", () => {
    const size = 64;
    const square = heatField(size, (x, y) => x >= 16 && x < 48 && y >= 16 && y < 48);
    const bar = heatField(size, (x) => x >= 28 && x < 36);
    const field = buildBurningMorphDistanceField(square, bar);
    const at = (x: number, y: number, channel: number) => field.pixels[(y * size + x) * 4 + channel];
    expect(at(32, 32, 0)).toBeGreaterThan(128);
    expect(at(2, 2, 0)).toBeLessThan(128);
    expect(at(32, 2, 1)).toBeGreaterThan(128);
    expect(at(2, 32, 1)).toBeLessThan(128);
    const expected = Math.round((0.5 + (16 - 0.5) / (2 * BURNING_SDF_RANGE)) * 255);
    expect(Math.abs(at(32, 32, 0) - expected)).toBeLessThanOrEqual(1);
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
