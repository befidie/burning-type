import type { Page } from "@playwright/test";

import {
  expectToolcraftInfinityCanvasModeEvidence,
  observeInfinityCanvas,
} from "./browser-infinity-canvas-evidence";
import { readToolcraftBrowserObservation } from "./browser-proof-session";
import { expectToolcraftViewportSideEffect } from "./browser-state-evidence-helpers";
import {
  expectToolcraftTimelineDuration,
  expectToolcraftTimelineLoop,
  expectToolcraftTimelinePauseResume,
  expectToolcraftTimelineRenderedFrame,
  expectToolcraftTimelineScrub,
} from "./browser-timeline-evidence-helpers";
import { expectToolcraftDiscreteSliderMarkers } from "./performance-control-layout-helpers";
import { expectToolcraftProductObservableToChange } from "./product-observable-helpers";
import {
  canvasSignature,
  control,
  ensureTimelineVisible,
  openBurningType,
  outputSelector,
  pausePlayback,
  setTimelineDuration,
  setTimelineFraction,
  type ProofSession,
} from "./product-burning-support";
import {
  expect,
  expectToolcraftCanvasRenderScaleEvidence,
  expectToolcraftReferenceParity,
  test,
} from "./toolcraft-product-test";

/** Registration thunks: each registers its Playwright test through the protected facade when a domain spec calls it. */
export const scenarios = new Map<string, () => void>();
function scenario(name: string, register: (title: string) => void): void {
  scenarios.set(name, () => register(name));
}

function frameObservation(session: ProofSession) {
  return session.observe((root) => {
    const node = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    const sample = document.createElement("canvas");
    sample.width = 64;
    sample.height = 64;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (context && node) context.drawImage(node, 0, 0, 64, 64);
    let hash = 2166136261;
    for (const byte of context?.getImageData(0, 0, 64, 64).data ?? []) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return {
      currentTimeSeconds:
        Number(node?.dataset.burningDuration ?? 0) * Number(node?.dataset.burningProgress ?? 0),
      outputSignature: hash.toString(16),
    };
  });
}

async function playbackPlaying(page: Page): Promise<void> {
  const play = page.getByRole("button", { name: "Play playback" });
  if ((await play.count()) > 0 && (await play.isVisible())) await play.click();
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-playing", "true");
}

async function panCanvas(page: Page, dx: number, dy: number): Promise<void> {
  const viewport = page.getByRole("application", { name: "Canvas viewport" });
  const box = await viewport.boundingBox();
  if (!box) throw new Error("Canvas viewport has no bounding box.");
  const x = box.x + box.width * 0.3;
  const y = box.y + box.height * 0.3;
  await page.mouse.move(x, y);
  await viewport.focus();
  await page.keyboard.down("Space");
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Space");
}

scenario("browser acceptance: render scale backing pixels", (title) => test(title, async ({ page }) => {
  await openBurningType(page, { light: false });
  const scale = control(page, "canvas.renderScale").getByRole("slider");
  await scale.focus();
  await scale.press("End");
  await expect(scale).toHaveAttribute("aria-valuenow", "2");
  await expectToolcraftDiscreteSliderMarkers(page, "canvas.renderScale", "canvas.render-scale");
  const viewport = page.getByRole("application", { name: "Canvas viewport" });
  let holding = false;
  await expectToolcraftCanvasRenderScaleEvidence(page, {
    canvasSelector: outputSelector,
    requirementId: "canvas.render-scale",
    selectedScale: 2,
    stateTransitions: [
      { run: async () => undefined, state: "steady" },
      {
        run: async () => {
          await playbackPlaying(page);
          await expect.poll(async () => Number(await page.locator(outputSelector).getAttribute("data-burning-frames"))).toBeGreaterThan(1);
        },
        state: "playback",
      },
      {
        run: async () => {
          const box = await viewport.boundingBox();
          if (!box) throw new Error("Canvas viewport has no bounding box.");
          await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
          await viewport.focus();
          await page.keyboard.down("Space");
          await page.mouse.down();
          await page.mouse.move(box.x + box.width * 0.2 + 12, box.y + box.height * 0.2 + 8, { steps: 3 });
          holding = true;
        },
        state: "interaction",
      },
    ],
    target: "canvas.renderScale",
  });
  if (holding) {
    await page.mouse.up();
    await page.keyboard.up("Space");
  }
}));

scenario("browser acceptance: Infinity keeps the product frame", (title) => test(title, async ({ page }) => {
  await openBurningType(page);
  const infinity = () => control(page, "canvas.infinity").getByRole("switch");
  const scene = page.locator("[data-toolcraft-product-scene]");
  const output = page.locator(outputSelector);
  const continuity = async (from: { scene: unknown; output: unknown }) => ({
    productHostPreserved: await scene.evaluate((node, initial) => node === initial, from.scene as never),
    productOutputPreserved: await output.evaluate((node, initial) => node === initial, from.output as never),
  });
  const handles = async () => ({ output: await output.elementHandle(), scene: await scene.elementHandle() });

  const before = await observeInfinityCanvas(page);
  const beforeHandles = await handles();
  await infinity().click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "infinite");
  const enabled = await observeInfinityCanvas(page);
  const beforeToEnabled = await continuity(beforeHandles);
  await panCanvas(page, 70, 40);
  const afterPan = await observeInfinityCanvas(page);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(output).toHaveAttribute("data-burning-ready", "true", { timeout: 20_000 });
  await pausePlayback(page);
  const afterReload = await observeInfinityCanvas(page);
  const reloadHandles = await handles();
  await infinity().click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "finite");
  const restored = await observeInfinityCanvas(page);
  const afterReloadToRestored = await continuity(reloadHandles);
  const restoredHandles = await handles();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "infinite");
  const undone = await observeInfinityCanvas(page);
  const restoredToUndone = await continuity(restoredHandles);
  const undoneHandles = await handles();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.locator("[data-toolcraft-canvas-mode]")).toHaveAttribute("data-toolcraft-canvas-mode", "finite");
  const redone = await observeInfinityCanvas(page);
  const undoneToRedone = await continuity(undoneHandles);
  expect(enabled.productScene.worldRect).not.toBeNull();
  await expectToolcraftInfinityCanvasModeEvidence(
    { afterPan, afterReload, before, enabled, redone, restored, undone },
    { afterReloadToRestored, beforeToEnabled, restoredToUndone, undoneToRedone },
    { expectedSceneRect: enabled.productScene.worldRect!, requirementId: "canvas.infinity", target: "canvas.infinity" },
  );
}));

scenario("browser acceptance: seamless timeline loop", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page, { fraction: 0 });
  await setTimelineDuration(page, 2);
  const frames = frameObservation(session);
  const slider = page.getByRole("slider", { name: "Playback position" });

  await setTimelineFraction(page, 0.5);
  const scrubExpected = await readToolcraftBrowserObservation(frames);
  await slider.press("Home");
  await expectToolcraftTimelineScrub(frames, session.targetAction("timeline.playback", (p) => setTimelineFraction(p, 0.5).then(() => undefined)), scrubExpected, {
    requirementId: "timeline.playback",
    stabilityIntervalMs: 80,
  });
  await slider.press("Home");
  await expectToolcraftTimelineRenderedFrame(
    frames,
    session.targetAction("timeline.playback", (p) => setTimelineFraction(p, 0.5).then(() => undefined)),
    scrubExpected,
    { requirementId: "timeline.playback", stabilityIntervalMs: 80 },
  );
  await slider.press("Home");
  await expectToolcraftProductObservableToChange(
    session,
    session.targetAction("timeline.playback", (p) => setTimelineFraction(p, 0.5).then(() => undefined)),
    { requirementId: "timeline.playback", selector: outputSelector, stabilityIntervalMs: 120, timeoutMs: 15_000 },
  );

  const collectCycle = async (durationSeconds: number) => {
    await slider.press("Home");
    await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-progress", "0.00000");
    const progress = async () => Number(await page.locator(outputSelector).getAttribute("data-burning-progress"));
    const seamStartSignature = await canvasSignature(page);
    const normalizedPhases = [await progress()];
    for (const phase of [0.2, 0.4, 0.6, 0.8]) {
      await setTimelineFraction(page, phase);
      normalizedPhases.push(await progress());
    }
    await slider.press("End");
    await expect.poll(progress).toBe(0);
    normalizedPhases.push(await progress());
    return { durationSeconds, normalizedPhases, seamEndSignature: await canvasSignature(page), seamStartSignature };
  };
  const initial = await collectCycle(2);
  const durationObservation = session.observe((root) => {
    const node = root.querySelector<HTMLElement>('canvas[data-toolcraft-product-output="burning-type"]');
    const scrubber = root.ownerDocument.querySelector<HTMLElement>('[role="slider"][aria-label="Playback position"]');
    return {
      renderedCycleDurationSeconds: Number(node?.dataset.burningDuration ?? 0),
      timelineDurationSeconds: Number(scrubber?.getAttribute("aria-valuemax") ?? 0),
    };
  });
  await expectToolcraftTimelineDuration(
    durationObservation,
    session.targetAction("timeline.playback", async (p) => {
      await p.getByRole("button", { name: "Edit timeline duration" }).click();
      const editor = p.getByRole("textbox", { name: "timeline duration" });
      await editor.fill("3");
      await editor.press("Enter");
    }),
    3,
    { requirementId: "timeline.playback", stabilityIntervalMs: 80 },
  );
  const resized = await collectCycle(3);
  await page.evaluate((proof) => {
    (window as Window & { __burningLoopProof?: typeof proof }).__burningLoopProof = proof;
  }, { initial, resized });
  await expectToolcraftTimelineLoop(
    session.observe(() => (window as Window & { __burningLoopProof: { initial: typeof initial; resized: typeof resized } }).__burningLoopProof),
    { requirementId: "timeline.playback" },
  );

  await playbackPlaying(page);
  const playback = session.observe((root) => {
    const node = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    return {
      currentTimeSeconds: Number(node?.dataset.burningDuration ?? 0) * Number(node?.dataset.burningProgress ?? 0),
      outputSignature: `${node?.dataset.burningProgress ?? ""}:${node?.dataset.burningFrames ?? ""}`,
      playing: node?.dataset.burningPlaying === "true",
    };
  });
  await expectToolcraftTimelinePauseResume(
    playback,
    session.targetAction("timeline.playback", (p) => p.getByRole("button", { name: "Pause playback" }).click()),
    session.targetAction("timeline.playback", (p) => p.getByRole("button", { name: "Play playback" }).click()),
    { pauseWindowMs: 150, requirementId: "timeline.playback", stabilityIntervalMs: 60 },
  );
}));

function viewportObservation(session: ProofSession) {
  return session.observe((root) => {
    const world = root.querySelector<HTMLElement>("[data-toolcraft-canvas-world]");
    const node = root.querySelector<HTMLCanvasElement>('canvas[data-toolcraft-product-output="burning-type"]');
    return {
      offsetX: Number(world?.dataset.toolcraftCanvasOffsetX ?? 0),
      offsetY: Number(world?.dataset.toolcraftCanvasOffsetY ?? 0),
      outputHeight: node?.height ?? 0,
      outputWidth: node?.width ?? 0,
      zoom: Number(world?.dataset.toolcraftCanvasZoom ?? 1),
    };
  });
}

scenario("browser acceptance: viewport pan resumes playback", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await playbackPlaying(page);
  const viewport = viewportObservation(session);
  await panCanvas(page, 60, 30);
  const expected = await readToolcraftBrowserObservation(viewport);
  await panCanvas(page, -60, -30);
  await expectToolcraftViewportSideEffect(viewport, session.targetAction("canvas.setOffset", (p) => panCanvas(p, 60, 30)), expected, {
    requirementId: "viewport.pan",
    stabilityIntervalMs: 80,
  });
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-playing", "true");
  const frames = Number(await page.locator(outputSelector).getAttribute("data-burning-frames"));
  await expect.poll(async () => Number(await page.locator(outputSelector).getAttribute("data-burning-frames"))).toBeGreaterThan(frames);
}));

scenario("browser acceptance: viewport zoom resumes playback", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page);
  await playbackPlaying(page);
  const viewport = viewportObservation(session);
  await page.getByRole("button", { name: "Zoom in" }).click();
  const expected = await readToolcraftBrowserObservation(viewport);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expectToolcraftViewportSideEffect(
    viewport,
    session.targetAction("canvas.setViewport", (p) => p.getByRole("button", { name: "Zoom in" }).click()),
    expected,
    { requirementId: "viewport.zoom", stabilityIntervalMs: 80 },
  );
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-playing", "true");
}));

/** Measures the reference-derived structure of one rendered frame on a 720-px grid. */
async function measureFrame(page: Page) {
  return page.locator(outputSelector).evaluate((node) => {
    const source = node as HTMLCanvasElement;
    const size = 360;
    const grid = document.createElement("canvas");
    grid.width = size;
    grid.height = size;
    const context = grid.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(source, 0, 0, size, size);
    const data = context.getImageData(0, 0, size, size).data;
    const opaque = (x: number, y: number) => data[(y * size + x) * 4 + 3]! > 128;
    let textTop = size;
    let textBottom = 0;
    let textSumX = 0;
    let textCount = 0;
    for (let y = 0; y < size; y += 1) {
      let count = 0;
      for (let x = 0; x < size; x += 1) if (opaque(x, y)) count += 1;
      if (count > size * 0.3) {
        textTop = Math.min(textTop, y);
        textBottom = Math.max(textBottom, y);
      }
    }
    for (let y = textTop; y <= textBottom; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!opaque(x, y)) continue;
        textSumX += x;
        textCount += 1;
      }
    }
    let above = 0;
    let aboveArea = 0;
    let top = size;
    let sumX = 0;
    for (let y = 0; y < textTop; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (y > textTop - size * 0.17) aboveArea += 1;
        if (!opaque(x, y)) continue;
        top = Math.min(top, y);
        if (y > textTop - size * 0.17) {
          above += 1;
          sumX += x;
        }
      }
    }
    const textColor = (() => {
      for (let y = textBottom; y > textTop; y -= 1) {
        for (let x = 0; x < size; x += 1) {
          const o = (y * size + x) * 4;
          if (data[o + 3] === 255) return Math.round(((data[o]! + data[o + 1]! + data[o + 2]!) / 3) / 8) * 8;
        }
      }
      return 0;
    })();
    return {
      flameCentroidX: above ? sumX / above / size : 0,
      textCentroidX: textCount ? textSumX / textCount / size : 0,
      flameDensityAboveText: above / Math.max(1, aboveArea),
      flameReach: (textTop - top) / size,
      textColor,
      textTop: textTop / size,
    };
  });
}

scenario("browser acceptance: burning flames match the reference", (title) => test(title, async ({ page }) => {
  const session = await openBurningType(page, { fraction: 0, light: "scale" });
  await setTimelineDuration(page, 2);
  await setTimelineFraction(page, 0.4);
  const samples = [await measureFrame(page)];
  await setTimelineFraction(page, 0.7);
  samples.push(await measureFrame(page));
  await expectToolcraftReferenceParity(
    async () => {
      const output = page.locator(outputSelector);
      return {
        blend: await output.getAttribute("data-burning-blend"),
        // Reference (720²): densest flames within ~120 px above the text (density 0.02–0.16),
        // reaching ~0.2–0.42 of the frame above the letters, leaning right of centre.
        densityInBand: samples.every((s) => s.flameDensityAboveText > 0.01 && s.flameDensityAboveText < 0.3),
        leansRight: samples.every((s) => s.flameCentroidX > s.textCentroidX),
        reachInBand: samples.every((s) => s.flameReach > 0.1 && s.flameReach < 0.5),
        textColor: samples[0]!.textColor,
        textInLowerHalf: samples.every((s) => s.textTop > 0.5 && s.textTop < 0.75),
      };
    },
    {
      blend: "xor",
      densityInBand: true,
      leansRight: true,
      reachInBand: true,
      textColor: 216,
      textInLowerHalf: true,
    },
    { requirementId: "reference.burning-flames", target: "timeline.playback" },
  );
  await expectToolcraftProductObservableToChange(
    session,
    session.targetAction("timeline.playback", (p) => setTimelineFraction(p, 0.2).then(() => undefined)),
    { requirementId: "reference.burning-flames", selector: outputSelector, stabilityIntervalMs: 120, timeoutMs: 15_000 },
  );
  await ensureTimelineVisible(page);
}));
