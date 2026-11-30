import type { Page } from "@playwright/test";

import {
  getToolcraftApplicabilityRequirementId,
  getToolcraftControlApplicabilityCases,
  type ToolcraftControlApplicabilityCase,
} from "../src/app/app-acceptance";
import { appControlSectionInventory } from "../src/app/app-acceptance-data";
import { appSchema } from "../src/app/app-schema";
import { expectToolcraftControlApplicabilityState } from "./browser-control-applicability-evidence";
import { readToolcraftBrowserObservation } from "./browser-proof-session";
import { expectToolcraftMediaLifecycle } from "./browser-state-evidence-helpers";
import { expectToolcraftSegmentedControlCellsPreservePadding } from "./performance-control-layout-helpers";
import {
  canvasSignature,
  control,
  dragSlider,
  expectOutputChange,
  openBurningType,
  outputSelector,
  selectSourceMode,
  uploadLogo,
  type ProofSession,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";

/** Registration thunks: each registers its Playwright test through the protected facade when a domain spec calls it. */
export const scenarios = new Map<string, () => void>();
function scenario(name: string, register: (title: string) => void): void {
  scenarios.set(name, () => register(name));
}

export function sourceModeCases(target: string): ToolcraftControlApplicabilityCase[] {
  return getToolcraftControlApplicabilityCases({
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
    target,
  });
}

/**
 * Proves every Text/Image applicability case of `target` through the real selector,
 * runs `whenVisible` with the case-suffixed requirement id, and ends in `finalMode`.
 */
export async function proveSourceModeCases(
  session: ProofSession,
  page: Page,
  target: string,
  baseRequirementId: string,
  whenVisible: (requirementId: string, applicabilityCase: ToolcraftControlApplicabilityCase) => Promise<void>,
): Promise<void> {
  const cases = sourceModeCases(target).sort((a) => (a.expectation === "hidden" ? -1 : 1));
  for (const applicabilityCase of cases) {
    const label = applicabilityCase.selectorValue === "image" ? "Image" : "Text";
    await expectToolcraftControlApplicabilityState(
      session,
      session.controlAction("source.mode", (_control, currentPage) => selectSourceMode(currentPage, label)),
      applicabilityCase,
      { baseRequirementId },
    );
    if (applicabilityCase.expectation === "visible") {
      await whenVisible(getToolcraftApplicabilityRequirementId(baseRequirementId, applicabilityCase), applicabilityCase);
    }
  }
  void page;
}

scenario("browser acceptance: Burn from switches between text and image", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await expectOutputChange(session, "source.mode", "source.mode", (_control, currentPage) =>
    selectSourceMode(currentPage, "Image"),
  );
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-source-mode", "image");
  await selectSourceMode(page, "Text");
  await expectToolcraftSegmentedControlCellsPreservePadding(page, "Burn from", {
    requirementId: "source.mode",
    target: "source.mode",
  });
}));

function lifecycleObservation(session: ProofSession) {
  return session.observe((root) => {
    const node = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    const image = node?.dataset.burningImage ?? "";
    const sample = document.createElement("canvas");
    sample.width = 48;
    sample.height = 48;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (context && node) context.drawImage(node, 0, 0, 48, 48);
    let hash = 2166136261;
    for (const byte of context?.getImageData(0, 0, 48, 48).data ?? []) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return {
      itemIds: image ? [image] : [],
      outputSignature: `${node?.dataset.burningSourceKey ?? ""}#${hash.toString(16)}`,
    };
  });
}

async function removeLogo(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Remove logo.png" }).click();
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-image", "");
  await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-source-key")) ?? "").toContain("no-image");
}

scenario("browser acceptance: image upload burns the logo", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  const output = page.locator(outputSelector);
  await proveSourceModeCases(session, page, "source.image", "source.image", async (requirementId) => {
    const empty = await canvasSignature(page);
    await uploadLogo(page);
    expect(await canvasSignature(page)).not.toBe(empty);

    // Light mask keeps only the white half, so rotation and flips are visible in the flames.
    await control(page, "source.imageMask").getByRole("button", { name: "Light", exact: true }).click();
    await expect.poll(async () => (await output.getAttribute("data-burning-source-key")) ?? "").toContain('"light"');
    const upright = await canvasSignature(page);
    await page.getByRole("button", { name: "90° Right" }).click();
    await expect.poll(async () => (await output.getAttribute("data-burning-source-key")) ?? "").toContain("|90|0|0");
    await expect.poll(() => canvasSignature(page)).not.toBe(upright);
    const rotated = await canvasSignature(page);
    await page.getByRole("button", { name: "Flip horizontal" }).click();
    await expect.poll(async () => (await output.getAttribute("data-burning-source-key")) ?? "").toContain("|90|1|0");
    await expect.poll(() => canvasSignature(page)).not.toBe(rotated);
    await page.getByRole("button", { name: "Flip vertical" }).click();
    await expect.poll(async () => (await output.getAttribute("data-burning-source-key")) ?? "").toContain("|90|1|1");

    const observation = lifecycleObservation(session);
    await removeLogo(page);
    const removed = await readToolcraftBrowserObservation(observation);
    await uploadLogo(page);
    await expectToolcraftMediaLifecycle(
      observation,
      session.controlAction("source.image", (_control, currentPage) => removeLogo(currentPage)),
      removed,
      { requirementId, stabilityIntervalMs: 120, timeoutMs: 20_000 },
    );

    await uploadLogo(page);
    await page.getByRole("button", { name: "Reset controls" }).click();
    await expect(output).toHaveAttribute("data-burning-image", "");
    await expect(output).toHaveAttribute("data-burning-source-mode", "text");
    await selectSourceMode(page, "Image");
  });
}));

scenario("browser acceptance: Mask from options change the burning image", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await proveSourceModeCases(session, page, "source.imageMask", "source.image-mask", async (requirementId) => {
    await uploadLogo(page);
    await expectOutputChange(session, requirementId, "source.imageMask", (controlLocator) =>
      controlLocator.getByRole("button", { name: "Light", exact: true }).click(),
    );
    await control(page, "source.imageMask").getByRole("button", { name: "Dark", exact: true }).click();
    await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-source-key")) ?? "").toContain('"dark"');
    await control(page, "source.imageMask").getByRole("button", { name: "Alpha", exact: true }).click();
    await expectToolcraftSegmentedControlCellsPreservePadding(page, "Mask from", {
      requirementId,
      target: "source.imageMask",
    });
  });
}));

scenario("browser acceptance: Image size slider changes burning output", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await proveSourceModeCases(session, page, "source.imageScale", "source.image-scale", async (requirementId) => {
    await uploadLogo(page);
    await expectOutputChange(session, requirementId, "source.imageScale", (controlLocator, currentPage) =>
      dragSlider(controlLocator, currentPage, 0.25),
    );
  });
}));
