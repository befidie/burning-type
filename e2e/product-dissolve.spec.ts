import {
  control,
  dragSlider,
  expectOutputChange,
  openBurningType,
  outputSelector,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";

test("browser acceptance: Burn into fire Amount slider changes burning output", async ({ page }) => {
  const session = await openBurningType(page);
  await expectOutputChange(session, "dissolve.amount", "dissolve.amount", (controlLocator, currentPage) =>
    dragSlider(controlLocator, currentPage, 0.8),
  );
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-ready", "true");
});

test("browser acceptance: Burn into fire Reach slider changes burning output", async ({ page }) => {
  const session = await openBurningType(page);
  // Reach only shapes melting letters, so raise Amount through the real slider first.
  await dragSlider(control(page, "dissolve.amount"), page, 0.8);
  await expect.poll(async () => Number(await control(page, "dissolve.amount").getByRole("slider").getAttribute("aria-valuenow"))).toBeGreaterThan(0.5);
  await expectOutputChange(session, "dissolve.reach", "dissolve.reach", (controlLocator, currentPage) =>
    dragSlider(controlLocator, currentPage, 1),
  );
});
