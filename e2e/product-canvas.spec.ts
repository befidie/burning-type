import {
  expectToolcraftInfinityCanvasImageExportEvidence,
  expectToolcraftInfinityCanvasVideoExportEvidence,
} from "./browser-infinity-canvas-evidence";
import { ONE_SECOND_SCHEDULE, STILL, VIDEO, inspectImage, prepareExport } from "./product-burning-export-scenarios";
import { scenarios as runtimeScenarios } from "./product-burning-runtime-scenarios";
import { domainScenariosExcept } from "./product-burning-scenarios";
import {
  BACKGROUND_RGBA,
  control,
  exportDownload,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";
import { inspectToolcraftVideoDownload } from "./video-artifact-inspection";

const INLINE = [
  "browser acceptance: Infinity video export keeps the artboard",
  "browser acceptance: Infinity image export keeps the burning frame",
] as const;

domainScenariosExcept("e2e/product-canvas.spec.ts", INLINE, runtimeScenarios);

test("browser acceptance: Infinity video export keeps the artboard", async ({ page }) => {
  await prepareExport(page, { video: true });
  const exportOnce = async () => {
    const inspected = await inspectToolcraftVideoDownload({ backgroundRgba: BACKGROUND_RGBA, download: await exportDownload(page, VIDEO), page, schedule: ONE_SECOND_SCHEDULE });
    return inspected.inspection;
  };
  const finite = await exportOnce();
  await control(page, "canvas.infinity").getByRole("switch").click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "infinite");
  const infinite = await exportOnce();
  await expectToolcraftInfinityCanvasVideoExportEvidence(
    { finite, infinite },
    { expectedSize: { height: 540, width: 540 }, requirementId: "canvas.infinity-video-export", target: "canvas.infinity" },
  );
});

test("browser acceptance: Infinity image export keeps the burning frame", async ({ page }) => {
  await prepareExport(page);
  const exportOnce = async () => inspectImage(page, await exportDownload(page, STILL));
  const finite = await exportOnce();
  await control(page, "canvas.infinity").getByRole("switch").click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "infinite");
  const infinite = await exportOnce();
  await expectToolcraftInfinityCanvasImageExportEvidence(
    { finite, infinite },
    { expectedSize: { height: 2048, width: 2048 }, requirementId: "canvas.infinity-image-export", target: "canvas.infinity" },
  );
});
