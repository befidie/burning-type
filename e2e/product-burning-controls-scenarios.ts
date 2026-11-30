import type { Locator, Page } from "@playwright/test";

import { getToolcraftControlApplicabilityCases } from "../src/app/app-acceptance";
import { appControlSectionInventory } from "../src/app/app-acceptance-data";
import { appSchema } from "../src/app/app-schema";
import { expectToolcraftControlApplicabilityState } from "./browser-control-applicability-evidence";
import { readToolcraftBrowserObservation } from "./browser-proof-session";
import { expectToolcraftCompoundControlPartOutcome } from "./browser-state-evidence-helpers";
import { expectToolcraftSegmentedControlCellsPreservePadding } from "./performance-control-layout-helpers";
import { proveSourceModeCases } from "./product-burning-source-scenarios";
import {
  chooseOption,
  control,
  dragSlider,
  expectOutputChange,
  openBurningType,
  outputSelector,
  type ProofSession,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";

/** Registration thunks: each registers its Playwright test through the protected facade when a domain spec calls it. */
export const scenarios = new Map<string, () => void>();
function scenario(name: string, register: (title: string) => void): void {
  scenarios.set(name, () => register(name));
}

const sliderRows: ReadonlyArray<readonly [id: string, target: string, label: string, fraction: number]> = [
  ["fire.amount", "fire.amount", "Intensity", 0.8],
  ["fire.height", "fire.height", "Height", 0.15],
  ["fire.base", "fire.base", "Flame base", 0.75],
  ["fire.scale", "fire.scale", "Detail", 0.8],
  ["fire.turbulence", "fire.turbulence", "Turbulence", 0.9],
  ["fire.softness", "fire.softness", "Edge softness", 0.6],
  ["fire.seed", "fire.seed", "Seed", 0.6],
  ["motion.bend", "motion.bend", "Tip bend", 0.05],
  ["motion.speed", "motion.speed", "Speed", 0.85],
  ["embers.amount", "embers.amount", "Amount", 0.98],
  ["appearance.grain", "appearance.grain", "Grain", 0.9],
];

for (const [id, target, label, fraction] of sliderRows) {
  scenario(`browser acceptance: ${label} slider changes burning output`, (title) => test(title, async ({ page }) => {
    const session = await openBurningType(page);
    await expectOutputChange(session, id, target, (controlLocator, currentPage) =>
      dragSlider(controlLocator, currentPage, fraction),
    );
  }));
}

scenario("browser acceptance: Vertical position slider changes burning output", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await expectOutputChange(session, "text.position", "text.positionY", (controlLocator, currentPage) =>
    dragSlider(controlLocator, currentPage, 0.3),
  );
}));

scenario("browser acceptance: Angle slider changes burning output", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await expectOutputChange(session, "motion.wind-angle", "motion.windAngle", (controlLocator, currentPage) =>
    dragSlider(controlLocator, currentPage, 0.2),
  );
}));

scenario("browser acceptance: text content changes burning letters", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await proveSourceModeCases(session, page, "text.content", "text.content", async (requirementId) => {
    await expectOutputChange(session, requirementId, "text.content", async (controlLocator) => {
      await controlLocator.locator("textarea").fill("BURN\nSLOW");
    });
    await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-text", "BURN\nSLOW");
  });
}));

function typographyObservation(session: ProofSession) {
  return session.observe((root) => {
    const node = root.querySelector<HTMLElement>('canvas[data-toolcraft-product-output="burning-type"]');
    return {
      color: node?.dataset.burningTextColor ?? "",
      fontId: node?.dataset.burningFontId ?? "",
      fontSize: Number(node?.dataset.burningFontSize ?? 0),
      fontWeight: node?.dataset.burningFontWeight ?? "",
      letterSpacing: node?.dataset.burningLetterSpacing ?? "",
      lineHeight: node?.dataset.burningLineHeight ?? "",
      opacity: Number(node?.dataset.burningTextOpacity ?? 0),
      textCase: node?.dataset.burningTextCase ?? "",
    };
  });
}

async function openTypography(controlLocator: Locator): Promise<void> {
  const trigger = controlLocator.getByRole("button", { name: "Select Typography" });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
}

async function focusFooterSlider(page: Page, label: string, key: string): Promise<void> {
  await page.locator(`input[aria-label="${label}"]`).evaluate((node) => (node as HTMLElement).focus());
  await page.keyboard.press(key);
  await page.keyboard.press("Escape");
}

scenario("browser acceptance: typography parts change burning text", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  const target = "text.typography";
  await proveSourceModeCases(session, page, target, target, async (caseRequirementId) => {
  const caseSuffix = caseRequirementId.slice(target.length);
  const observation = typographyObservation(session);
  const expected = await readToolcraftBrowserObservation(observation);
  const step = async (
    part: string,
    action: (controlLocator: Locator, currentPage: Page) => Promise<void>,
    change: Partial<typeof expected>,
  ) => {
    Object.assign(expected, change);
    await expectToolcraftCompoundControlPartOutcome(
      observation,
      session.controlAction(target, action),
      { ...expected },
      { part: `${part}${caseSuffix}`, requirementId: target, stabilityIntervalMs: 80, timeoutMs: 15_000 },
    );
  };

  await step(
    "fontPicker.fontId",
    async (controlLocator, currentPage) => {
      await openTypography(controlLocator);
      await currentPage.getByPlaceholder("Find font").fill("Archivo Narrow");
      await currentPage.getByText("Archivo Narrow", { exact: true }).last().click();
      await currentPage.keyboard.press("Escape");
    },
    { fontId: "archivo-narrow" },
  );
  await step(
    "fontPicker.fontWeight",
    (controlLocator, currentPage) =>
      chooseOption(currentPage, controlLocator.locator('[data-slot="font-picker-weight-field"]'), "500"),
    { fontWeight: "500" },
  );
  await step(
    "fontPicker.fontSize",
    async (controlLocator) => {
      const size = controlLocator.getByRole("textbox", { name: "Font size" });
      await size.fill("150");
      await size.press("Enter");
    },
    { fontSize: 150 },
  );
  await step(
    "fontPicker.textCase",
    (controlLocator, currentPage) =>
      chooseOption(currentPage, controlLocator.locator('[data-slot="font-picker-text-case-field"]'), "Lowercase"),
    { textCase: "lowercase" },
  );
  await step(
    "fontPicker.color",
    async (controlLocator) => {
      const color = controlLocator.getByRole("textbox", { name: "Color hex" });
      await color.fill("#66CCFF");
      await color.press("Enter");
    },
    { color: "#66CCFF" },
  );
  await step(
    "fontPicker.opacity",
    async (controlLocator) => {
      const opacity = controlLocator.getByRole("textbox", { name: "Color opacity" });
      await opacity.fill("72");
      await opacity.press("Enter");
    },
    { opacity: 72 },
  );
  await step(
    "fontPicker.letterSpacing",
    async (controlLocator, currentPage) => {
      await openTypography(controlLocator);
      await focusFooterSlider(currentPage, "Letter spacing", "End");
    },
    { letterSpacing: "widest" },
  );
  await step(
    "fontPicker.lineHeight",
    async (controlLocator, currentPage) => {
      await openTypography(controlLocator);
      await focusFooterSlider(currentPage, "Line height", "End");
    },
    { lineHeight: "loose" },
  );
  await expectOutputChange(session, caseRequirementId, target, async (controlLocator) => {
    const size = controlLocator.getByRole("textbox", { name: "Font size" });
    await size.fill("170");
    await size.press("Enter");
  });
  });
}));

async function applicabilityCases(target: string) {
  return getToolcraftControlApplicabilityCases({
    schema: appSchema,
    sectionInventory: appControlSectionInventory,
    target,
  });
}

async function selectBlend(page: Page, label: "Behind" | "Cut out"): Promise<void> {
  await control(page, "appearance.blend").getByRole("button", { name: label, exact: true }).click();
}

scenario("browser acceptance: Flame color recolors flames", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  for (const applicabilityCase of await applicabilityCases("appearance.fireColor")) {
    const label = applicabilityCase.selectorValue === "union" ? "Behind" : "Cut out";
    await expectToolcraftControlApplicabilityState(
      session,
      session.controlAction("appearance.blend", (_control, currentPage) => selectBlend(currentPage, label)),
      applicabilityCase,
      { baseRequirementId: "appearance.fire-color" },
    );
    const color = applicabilityCase.selectorValue === "union" ? "#FF6A1F" : "#1FA8FF";
    await expectOutputChange(
      session,
      `appearance.fire-color#applicability:appearance.blend=${encodeURIComponent(JSON.stringify(applicabilityCase.selectorValue))}:visible`,
      "appearance.fireColor",
      async (controlLocator) => {
        const input = controlLocator.getByRole("textbox").first();
        await input.fill(color);
        await input.press("Enter");
      },
    );
  }
}));

scenario("browser acceptance: Keep letters slider changes burning output", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  const cases = await applicabilityCases("appearance.protect");
  for (const applicabilityCase of [...cases].sort((a) => (a.expectation === "visible" ? -1 : 1))) {
    const label = applicabilityCase.selectorValue === "union" ? "Behind" : "Cut out";
    await expectToolcraftControlApplicabilityState(
      session,
      session.controlAction("appearance.blend", (_control, currentPage) => selectBlend(currentPage, label)),
      applicabilityCase,
      { baseRequirementId: "appearance.protect" },
    );
    if (applicabilityCase.expectation === "visible") {
      await expectOutputChange(
        session,
        `appearance.protect#applicability:appearance.blend=${encodeURIComponent(JSON.stringify(applicabilityCase.selectorValue))}:visible`,
        "appearance.protect",
        (controlLocator, currentPage) => dragSlider(controlLocator, currentPage, 0.05),
      );
    }
  }
}));

scenario("browser acceptance: Blend options change letter and flame compositing", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await expectOutputChange(session, "appearance.blend", "appearance.blend", (_control, currentPage) =>
    selectBlend(currentPage, "Behind"),
  );
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-blend", "union");
  await selectBlend(page, "Cut out");
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-blend", "xor");
  await expectToolcraftSegmentedControlCellsPreservePadding(page, "Blend", {
    requirementId: "appearance.blend",
    target: "appearance.blend",
  });
}));
