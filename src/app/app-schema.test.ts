import { describe, expect, it } from "vitest";

import {
  appAcceptance,
  validateProductAcceptanceCoverage,
} from "./app-acceptance";
import { appPerformance } from "./app-performance";
import appDefaults from "./app-defaults.json" with { type: "json" };
import { appSchema } from "./app-schema";
import {
  BURNING_DEFAULT_DURATION_SECONDS,
  BURNING_DEFAULT_TEXT,
} from "./burning/burning-values";

describe("appSchema", () => {
  it("assembles the Burning Type product on the Toolcraft runtime", () => {
    expect(appSchema.canvas.enabled).toBe(true);
    expect(appSchema.canvas.sizing).toMatchObject({ mode: "editable-output" });
    expect(appSchema.canvas.upload).toBe(false);
    expect(appSchema.canvas.size).toMatchObject({ height: 1080, width: 1080 });
    expect(appSchema.panels.timeline).toMatchObject({ mode: "playback" });
    expect(appSchema.panels.layers).toBeUndefined();
    expect(appSchema.modulePlan.modules.map(({ id }) => id)).toEqual(
      expect.arrayContaining(["image-export", "video-export", "timeline"]),
    );
    expect(appSchema.assembly.capabilities).toContain("timeline.playback");
  });

  it("starts from the saved app defaults and the reference loop length", () => {
    const sections = appSchema.panels.controls?.sections ?? [];
    const text = sections.flatMap((section) => Object.values(section.controls))
      .find((control) => control.target === "text.content");
    // Saved source defaults (src/app/app-defaults.json) replace the reference text.
    expect(text?.defaultValue).toBe(appDefaults.values["text.content"]);
    expect(text?.defaultValue).not.toBe(BURNING_DEFAULT_TEXT);
    expect(appSchema.panels.timeline?.defaultDurationSeconds).toBe(
      BURNING_DEFAULT_DURATION_SECONDS,
    );
  });

  it("declares one performance scenario per derived path", () => {
    expect(appPerformance.scenarios.length).toBeGreaterThan(0);
    expect(appPerformance.workloadEnvelope.dimensions.map(({ id }) => id)).toEqual([
      "preview-pixels",
      "export-long-edge",
      "export-pixels",
    ]);
  });

  it("declares production reload coverage for the generated product schema", () => {
    expect(appSchema.persistence.storage).toBe("localStorage");
    if (appSchema.persistence.storage !== "localStorage") {
      throw new Error("Burning Type must persist the workspace in localStorage.");
    }
    expect(appSchema.persistence.include).toEqual(
      expect.arrayContaining(["canvas", "panels", "timeline", "values"]),
    );
    expect(
      appAcceptance.find((entry) => entry.id === "persistence.reload"),
    ).toMatchObject({
      automated: true,
      browser: { budget: "extended-io", file: "e2e/app-persistence.spec.ts" },
      evidence: "persistence-state",
      kind: "runtime",
      persistenceCoverage: "reload",
      persistenceSlices: appSchema.persistence.include,
      target: "canvas.size.width",
    });
    expect(validateProductAcceptanceCoverage()).toEqual([]);
  });
});
