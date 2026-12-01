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
import { inspectImage, STILL } from "./product-burning-export-scenarios";
import {
  canvasSignature,
  control,
  dragSlider,
  expectOutputChange,
  exportDownload,
  makeLogoPng,
  openBurningType,
  outputSelector,
  setTimelineFraction,
  type ProofSession,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";

type MorphLabel = "Image" | "Off" | "Text";
const MORPH_VALUE: Readonly<Record<MorphLabel, string>> = { Image: "image", Off: "off", Text: "text" };
const LABEL_FOR: Readonly<Record<string, MorphLabel>> = { image: "Image", off: "Off", text: "Text" };

async function selectMorphMode(page: Page, label: MorphLabel): Promise<void> {
  await control(page, "morph.mode").getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-morph-mode", MORPH_VALUE[label]);
  if (label !== "Off") {
    await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-morph-key")) ?? "").not.toBe("");
  }
}

async function uploadMorphLogo(page: Page): Promise<void> {
  await control(page, "morph.image")
    .locator('input[type="file"]')
    .setInputFiles({ buffer: makeLogoPng(), mimeType: "image/png", name: "logo.png" });
  await expect(page.locator(outputSelector)).not.toHaveAttribute("data-burning-morph-image", "", { timeout: 15_000 });
  await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-morph-key")) ?? "").not.toContain("no-image");
}

/** Light reference fixture paused where the shape has fully melted into the morph target. */
async function openAtMorphTarget(page: Page, fraction = 0.5): Promise<ProofSession> {
  const session = await openBurningType(page);
  await setTimelineFraction(page, fraction);
  return session;
}

/** Proves each Off/Text/Image applicability case of `target`, running `whenVisible` per visible case. */
async function proveMorphCases(
  session: ProofSession,
  target: string,
  baseRequirementId: string,
  whenVisible: (requirementId: string, applicabilityCase: ToolcraftControlApplicabilityCase) => Promise<void>,
): Promise<void> {
  const cases = getToolcraftControlApplicabilityCases({
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
    target,
  }).sort((a) => (a.expectation === "hidden" ? -1 : 1));
  for (const applicabilityCase of cases) {
    const label = LABEL_FOR[String(applicabilityCase.selectorValue)] ?? "Off";
    await expectToolcraftControlApplicabilityState(
      session,
      session.controlAction("morph.mode", (_control, currentPage) => selectMorphMode(currentPage, label)),
      applicabilityCase,
      { baseRequirementId },
    );
    if (applicabilityCase.expectation === "visible") {
      await whenVisible(getToolcraftApplicabilityRequirementId(baseRequirementId, applicabilityCase), applicabilityCase);
    }
  }
}

test("browser acceptance: Morph to melts the source into a second shape", async ({ page }) => {
  const session = await openAtMorphTarget(page);
  const output = page.locator(outputSelector);
  const plain = await canvasSignature(page);
  await expectOutputChange(session, "morph.mode", "morph.mode", (_control, currentPage) => selectMorphMode(currentPage, "Text"));
  await expect(output).toHaveAttribute("data-burning-morph-weight", /^1\.0000$|^0\.99/u);
  await selectMorphMode(page, "Image");
  await expect.poll(() => canvasSignature(page)).not.toBe(plain);
  // The exported PNG at the same loop time carries the morph target too.
  const morphedExport = await inspectImage(page, await exportDownload(page, STILL));
  await selectMorphMode(page, "Off");
  await expect(output).toHaveAttribute("data-burning-morph-weight", "");
  await expect.poll(() => canvasSignature(page)).toBe(plain);
  const plainExport = await inspectImage(page, await exportDownload(page, STILL));
  expect(morphedExport.contentHash).not.toBe(plainExport.contentHash);
  await expectToolcraftSegmentedControlCellsPreservePadding(page, "Morph to", {
    requirementId: "morph.mode",
    target: "morph.mode",
  });
});

test("browser acceptance: Morph text changes the target letters", async ({ page }) => {
  const session = await openAtMorphTarget(page);
  await proveMorphCases(session, "morph.text", "morph.text", async (requirementId) => {
    await expectOutputChange(session, requirementId, "morph.text", async (controlLocator) => {
      await controlLocator.locator("textarea").fill("ASH");
    });
    await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-morph-key")) ?? "").toContain("ASH");
  });
});

function morphLifecycleObservation(session: ProofSession) {
  return session.observe((root) => {
    const node = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    const image = node?.dataset.burningMorphImage ?? "";
    const sample = document.createElement("canvas");
    sample.width = 48;
    sample.height = 48;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (context && node) context.drawImage(node, 0, 0, 48, 48);
    let hash = 2166136261;
    for (const byte of context?.getImageData(0, 0, 48, 48).data ?? []) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return {
      itemIds: image ? [image] : [],
      outputSignature: `${node?.dataset.burningMorphKey ?? ""}#${hash.toString(16)}`,
    };
  });
}

async function removeMorphLogo(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Remove logo.png" }).click();
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-morph-image", "");
  await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-morph-key")) ?? "").toContain("no-image");
}

async function expectMorphKey(page: Page, fragment: string): Promise<void> {
  await expect.poll(async () => (await page.locator(outputSelector).getAttribute("data-burning-morph-key")) ?? "").toContain(fragment);
}

test("browser acceptance: morph image upload becomes the morph target", async ({ page }) => {
  const session = await openAtMorphTarget(page);
  const output = page.locator(outputSelector);
  await proveMorphCases(session, "morph.image", "morph.image", async (requirementId) => {
    const empty = await canvasSignature(page);
    await uploadMorphLogo(page);
    await expect.poll(() => canvasSignature(page)).not.toBe(empty);

    // Light mask keeps only the white half of the test logo, so rotation and flips change the flames.
    await control(page, "morph.imageMask").getByRole("button", { name: "Light", exact: true }).click();
    await expectMorphKey(page, '"light"');
    const upright = await canvasSignature(page);
    await page.getByRole("button", { name: "90° Right" }).click();
    await expectMorphKey(page, "|90|0|0");
    await expect.poll(() => canvasSignature(page)).not.toBe(upright);
    const rotated = await canvasSignature(page);
    await page.getByRole("button", { name: "Flip horizontal" }).click();
    await expectMorphKey(page, "|90|1|0");
    await expect.poll(() => canvasSignature(page)).not.toBe(rotated);
    await page.getByRole("button", { name: "Flip vertical" }).click();
    await expectMorphKey(page, "|90|1|1");

    const observation = morphLifecycleObservation(session);
    await removeMorphLogo(page);
    const removed = await readToolcraftBrowserObservation(observation);
    await uploadMorphLogo(page);
    await expectToolcraftMediaLifecycle(
      observation,
      session.controlAction("morph.image", (_control, currentPage) => removeMorphLogo(currentPage)),
      removed,
      { requirementId, stabilityIntervalMs: 120, timeoutMs: 20_000 },
    );

    await uploadMorphLogo(page);
    await page.getByRole("button", { name: "Reset controls" }).click();
    await expect(output).toHaveAttribute("data-burning-morph-image", "");
    await expect(output).toHaveAttribute("data-burning-morph-mode", "off");
    await selectMorphMode(page, "Image");
  });
});

test("browser acceptance: Morph mask options change the morph target", async ({ page }) => {
  const session = await openAtMorphTarget(page);
  await proveMorphCases(session, "morph.imageMask", "morph.image-mask", async (requirementId) => {
    await uploadMorphLogo(page);
    await expectOutputChange(session, requirementId, "morph.imageMask", (controlLocator) =>
      controlLocator.getByRole("button", { name: "Light", exact: true }).click(),
    );
    await control(page, "morph.imageMask").getByRole("button", { name: "Dark", exact: true }).click();
    await expectMorphKey(page, '"dark"');
    await control(page, "morph.imageMask").getByRole("button", { name: "Alpha", exact: true }).click();
    await expectToolcraftSegmentedControlCellsPreservePadding(page, "Mask from", {
      requirementId,
      target: "morph.imageMask",
    });
  });
});

test("browser acceptance: Morph image size slider changes burning output", async ({ page }) => {
  const session = await openAtMorphTarget(page);
  await proveMorphCases(session, "morph.imageScale", "morph.image-scale", async (requirementId) => {
    await uploadMorphLogo(page);
    await expectOutputChange(session, requirementId, "morph.imageScale", (controlLocator, currentPage) =>
      dragSlider(controlLocator, currentPage, 0.25),
    );
  });
});

test("browser acceptance: Hold slider changes the morph timing", async ({ page }) => {
  // A quarter loop is mid-change at the default Hold, so Hold moves how far the shape has melted.
  const session = await openAtMorphTarget(page, 0.2);
  const fractions = [0.9, 0.05];
  await proveMorphCases(session, "morph.hold", "morph.hold", async (requirementId) => {
    const fraction = fractions.shift() ?? 0.5;
    await expectOutputChange(session, requirementId, "morph.hold", (controlLocator, currentPage) =>
      dragSlider(controlLocator, currentPage, fraction),
    );
  });
});

test("browser acceptance: Melt slider changes the melting edge", async ({ page }) => {
  const session = await openAtMorphTarget(page, 0.22);
  const fractions = [1, 0];
  await proveMorphCases(session, "morph.melt", "morph.melt", async (requirementId) => {
    const fraction = fractions.shift() ?? 0.5;
    await expectOutputChange(session, requirementId, "morph.melt", (controlLocator, currentPage) =>
      dragSlider(controlLocator, currentPage, fraction),
    );
  });
});
