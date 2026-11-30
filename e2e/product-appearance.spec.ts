import { readFile } from "node:fs/promises";

import type { Download, Page } from "@playwright/test";

import { getToolcraftControlApplicabilityCases } from "../src/app/app-acceptance";
import { appControlSectionInventory } from "../src/app/app-acceptance-data";
import { appSchema } from "../src/app/app-schema";
import { expectToolcraftExportedArtifact } from "./browser-acceptance-outcome-helpers";
import { expectToolcraftBackgroundOutputSemantics } from "./browser-background-output-evidence";
import { expectToolcraftControlApplicabilityState } from "./browser-control-applicability-evidence";
import {
  expectToolcraftInfinityCanvasBackgroundEvidence,
  observeInfinityCanvasBackground,
} from "./browser-infinity-canvas-evidence";
import { readToolcraftBrowserObservation } from "./browser-proof-session";
import { inspectToolcraftImageDownload } from "./image-artifact-inspection";
import { STILL, VIDEO, prepareExport } from "./product-burning-export-scenarios";
import { scenarios as controlsScenarios } from "./product-burning-controls-scenarios";
import { domainScenariosExcept } from "./product-burning-scenarios";
import {
  BACKGROUND_RGBA,
  chooseOption,
  control,
  disableGrain,
  exportDownload,
  openBurningType,
  outputSelector,
  setTimelineDuration,
  type ProofSession,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";

const INLINE = [
  "browser acceptance: Background switch controls preview and export fill",
  "browser acceptance: Background color reaches export",
] as const;

domainScenariosExcept("e2e/product-appearance.spec.ts", INLINE, controlsScenarios);

function backgroundObservation(session: ProofSession) {
  return session.observe((root) => {
    const layer = root.querySelector<HTMLElement>("[data-toolcraft-finite-background-layer]");
    const visible = Boolean(layer) && getComputedStyle(layer!).display !== "none" && getComputedStyle(layer!).visibility !== "hidden";
    const canvas = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    let hash = 2166136261;
    const sample = document.createElement("canvas");
    sample.width = 48;
    sample.height = 48;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (context && canvas) {
      context.fillStyle = visible ? getComputedStyle(layer!).backgroundColor : "rgba(0,0,0,0)";
      context.fillRect(0, 0, 48, 48);
      context.drawImage(canvas, 0, 0, 48, 48);
      for (const byte of context.getImageData(0, 0, 48, 48).data) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    }
    return { backgroundVisible: visible, outputSignature: `${visible ? "bg" : "nobg"}:${hash.toString(16)}` };
  });
}

async function expectedExcludedSignature(page: Page, session: ProofSession): Promise<string> {
  const includeSwitch = control(page, "export.includeBackground").getByRole("switch");
  await includeSwitch.click();
  await expect(page.locator(outputSelector)).toBeVisible();
  const value = await readToolcraftBrowserObservation(backgroundObservation(session));
  await includeSwitch.click();
  return value.outputSignature;
}

test("browser acceptance: Background switch controls preview and export fill", async ({ page }) => {
  // Decodes the exported WebM in the page: opaque corner pixel proves the background is baked in.
  const inspectBackgroundVideo = async (download: Download) => {
    const file = await download.path();
    const bytes = await readFile(file);
    const mediaType = bytes[0] === 0x1a && bytes[1] === 0x45 ? "video/webm" : "video/mp4";
    const decoded = await page.evaluate(
      async ({ data, type }) => {
        const binary = Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
        const video = document.createElement("video");
        video.muted = true;
        video.src = URL.createObjectURL(new Blob([binary], { type }));
        await new Promise<void>((resolve, reject) => {
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error("Exported video could not be decoded."));
        });
        // Seek to the first frame explicitly so drawImage reads a decoded picture.
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
          video.currentTime = 0.01;
        });
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(video, 0, 0);
        const corner = Array.from(context.getImageData(2, 2, 1, 1).data);
        URL.revokeObjectURL(video.src);
        return { corner, durationMs: video.duration * 1000 };
      },
      { data: bytes.toString("base64"), type: mediaType },
    );
    const { corner } = decoded;
    expect(corner, `exported ${mediaType} corner pixel`).toHaveLength(4);
    return {
      backgroundIncluded:
        corner[3] === 255 && corner.slice(0, 3).every((channel, index) => Math.abs(channel - BACKGROUND_RGBA[index]!) <= 12),
      byteLength: bytes.byteLength,
      durationMs: decoded.durationMs,
      mediaType,
    };
  };
  const session = await openBurningType(page);
  await disableGrain(page);
  await chooseOption(page, control(page, "export.image.resolution"), "2K");
  await setTimelineDuration(page, 1);
  await chooseOption(page, control(page, "export.video.format"), "WebM");
  const includeSwitch = control(page, "export.includeBackground").getByRole("switch");
  const observation = backgroundObservation(session);
  await expectToolcraftBackgroundOutputSemantics(
    observation,
    session.controlAction("export.includeBackground", (controlLocator) => controlLocator.getByRole("switch").click()),
    { backgroundVisible: false, outputSignature: await expectedExcludedSignature(page, session) },
    session.action((currentPage) => exportDownload(currentPage, STILL)),
    async (download) => {
      const inspected = await inspectToolcraftImageDownload({ backgroundRgba: [0, 0, 0, 0], download, page });
      return {
        backgroundAlpha: inspected.observation.normalizedPixels[3] ?? 255,
        byteLength: inspected.inspection.byteLength,
        contentHash: inspected.inspection.decodedPixelHash,
        height: inspected.inspection.height,
        mediaType: inspected.inspection.mediaType,
        width: inspected.inspection.width,
      };
    },
    {
      requirementId: "appearance.include-background",
      stabilityIntervalMs: 80,
      timeoutMs: 60_000,
      video: {
        exportArtifact: session.action((currentPage) => exportDownload(currentPage, VIDEO)),
        inspectArtifact: inspectBackgroundVideo,
      },
    },
  );
  // Infinity viewport fill follows the same Background switch.
  await control(page, "canvas.infinity").getByRole("switch").click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "infinite");
  await includeSwitch.click();
  const infinite = await observeInfinityCanvasBackground(page);
  await includeSwitch.click();
  const backgroundExcluded = await observeInfinityCanvasBackground(page);
  await includeSwitch.click();
  const backgroundRestored = await observeInfinityCanvasBackground(page);
  await expectToolcraftInfinityCanvasBackgroundEvidence(
    { backgroundExcluded, backgroundRestored, infinite },
    {
      expectedBackgroundColor: "#0B0B0B",
      requirementId: "appearance.include-background",
      target: "export.includeBackground",
    },
  );
});

test("browser acceptance: Background color reaches export", async ({ page }) => {
  const session = await prepareExport(page);
  const cases = getToolcraftControlApplicabilityCases({
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
    target: "appearance.background",
  });
  for (const applicabilityCase of cases) {
    await expectToolcraftControlApplicabilityState(
      session,
      session.controlAction("export.includeBackground", async (controlLocator) => {
        const toggle = controlLocator.getByRole("switch");
        const checked = (await toggle.getAttribute("aria-checked")) === "true";
        if (checked !== applicabilityCase.selectorValue) await toggle.click();
      }),
      applicabilityCase,
      { baseRequirementId: "appearance.background" },
    );
    const hex = applicabilityCase.selectorValue === true ? "#203040" : "#402030";
    const input = control(page, "appearance.background").getByRole("textbox").first();
    await input.fill(hex);
    await input.press("Enter");
    const requirementId = `appearance.background#applicability:export.includeBackground=${String(applicabilityCase.selectorValue)}:visible`;
    await expectToolcraftExportedArtifact(
      session.controlAction("appearance.background", (_control, currentPage) => exportDownload(currentPage, STILL)),
      async (download) => {
        const inspected = await inspectToolcraftImageDownload({ backgroundRgba: [0, 0, 0, 0], download, page });
        const corner = Array.from(inspected.observation.normalizedPixels.subarray(0, 4));
        expect(corner).toEqual(applicabilityCase.selectorValue === true ? [32, 48, 64, 255] : [0, 0, 0, 0]);
        return { ...inspected.inspection, contentHash: inspected.inspection.decodedPixelHash };
      },
      { requirementId },
    );
  }
});
