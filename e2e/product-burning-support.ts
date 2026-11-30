import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deflateSync, inflateSync } from "node:zlib";

import type { Download, Locator, Page } from "@playwright/test";

import * as burningSections from "../src/app/burning/burning-controls";
import { createToolcraftVideoFrameSchedule } from "../src/toolcraft/runtime/export/video-frame-schedule";
import { createToolcraftBrowserProofSession } from "./browser-proof-session";
import { expectToolcraftProductObservableToChange } from "./product-observable-helpers";
import { expect } from "./toolcraft-product-test";

export type ProofSession = Awaited<ReturnType<typeof createToolcraftBrowserProofSession>>;

export const outputSelector = 'canvas[data-toolcraft-product-output="burning-type"]';

export function control(page: Page, target: string): Locator {
  return page.locator(`[data-toolcraft-control-target="${target}"]`).first();
}

export async function waitForBurningReady(page: Page): Promise<void> {
  const output = page.locator(outputSelector);
  await expect(output).toHaveAttribute("data-burning-ready", "true", { timeout: 20_000 });
  await expect.poll(async () => Number(await output.getAttribute("data-burning-frames")), { timeout: 20_000 }).toBeGreaterThan(0);
}

export async function pausePlayback(page: Page): Promise<void> {
  const pause = page.getByRole("button", { name: "Pause playback" });
  if ((await pause.count()) > 0 && (await pause.isVisible())) await pause.click();
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-playing", "false");
}

export async function ensureTimelineVisible(page: Page): Promise<void> {
  const slider = page.getByRole("slider", { name: "Playback position" });
  if ((await slider.count()) > 0 && (await slider.isVisible())) return;
  await control(page, "panels.timeline.extended").getByRole("switch").click();
  await expect(slider).toBeVisible();
}

/** Seeks the scrubber to roughly `fraction` of the loop with keyboard steps and waits for the frame. */
export async function setTimelineFraction(page: Page, fraction: number): Promise<number> {
  await ensureTimelineVisible(page);
  const slider = page.getByRole("slider", { name: "Playback position" });
  const output = page.locator(outputSelector);
  await slider.focus();
  await slider.press("Home");
  await expect(output).toHaveAttribute("data-burning-progress", "0.00000");
  if (fraction <= 0) return 0;
  const max = Number(await slider.getAttribute("aria-valuemax")) || 1;
  for (let step = 0; step < 400; step += 1) {
    const now = Number(await slider.getAttribute("aria-valuenow"));
    if (now / max >= fraction - 0.02) break;
    await slider.press("ArrowRight");
  }
  await expect.poll(async () => Number(await output.getAttribute("data-burning-progress"))).toBeGreaterThan(0);
  return Number(await output.getAttribute("data-burning-progress"));
}

export async function setTimelineDuration(page: Page, seconds: number): Promise<void> {
  await ensureTimelineVisible(page);
  await page.getByRole("button", { name: "Edit timeline duration" }).click();
  const editor = page.getByRole("textbox", { name: "timeline duration" });
  await editor.fill(String(seconds));
  await editor.press("Enter");
  await expect(page.locator(outputSelector)).toHaveAttribute("data-burning-duration", String(seconds));
}

/** Opens the app on a clean finite workspace with playback paused at a mid-loop phase. */
export async function openBurningType(
  page: Page,
  { fraction = 0.05, light = true }: Readonly<{ fraction?: number; light?: boolean | "scale" }> = {},
): Promise<ProofSession> {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  const session = await createToolcraftBrowserProofSession(page);
  await waitForBurningReady(page);
  await pausePlayback(page);
  await useReferenceComposition(page);
  if (light === "scale") await useUnitRenderScale(page);
  else if (light) await useLightFixture(page);
  await setTimelineFraction(page, fraction);
  return session;
}

type AuthoredSection = Readonly<{ controls?: Readonly<Record<string, Readonly<{ defaultValue?: unknown; target?: string }>>> }>;

/** Authored control defaults: the reference composition, independent of saved app defaults. */
function referenceValues(): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const section of Object.values(burningSections) as AuthoredSection[]) {
    for (const control of Object.values(section.controls ?? {})) {
      if (control.target && control.defaultValue !== undefined) values[control.target] = control.defaultValue;
    }
  }
  return values;
}

/**
 * Imports the reference composition through the real Import Settings action, so product
 * proofs keep measuring the reference look whatever `src/app/app-defaults.json` holds.
 */
export async function useReferenceComposition(page: Page): Promise<void> {
  const values = referenceValues();
  const payload = {
    appId: "burning-type",
    attachments: [],
    canvas: {
      aspectRatio: { height: 1, mode: "preset", value: "1:1", width: 1 },
      mode: "finite",
      size: { height: 1080, unit: "px", width: 1080 },
    },
    exportedAt: new Date(0).toISOString(),
    source: "toolcraft-settings",
    timeline: { currentTimeSeconds: 0, durationSeconds: 10, expanded: false, isLooping: true, isPlaying: false },
    values,
    version: 3,
  };
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import Settings", exact: true }).click();
  await (await chooser).setFiles({
    buffer: Buffer.from(JSON.stringify(payload)),
    mimeType: "application/json",
    name: "reference-settings.json",
  });
  await expect(page.locator("textarea").first()).toHaveValue(String(values["text.content"]));
  await waitForBurningReady(page);
}

/** Resolution scale 1 through the real Setup slider, keeping the authored 1080² layout. */
export async function useUnitRenderScale(page: Page): Promise<void> {
  const scale = control(page, "canvas.renderScale").getByRole("slider");
  await scale.focus();
  await scale.press("Home");
  await expect(page.locator(outputSelector)).toHaveAttribute("width", "1080");
}

/** Smaller artboard at Resolution scale 1 through the real Setup controls (fewer software-rendered pixels). */
export async function useLightFixture(page: Page): Promise<void> {
  const output = page.locator(outputSelector);
  const scale = control(page, "canvas.renderScale").getByRole("slider");
  await scale.focus();
  await scale.press("Home");
  const width = control(page, "canvas.size.width").locator("input");
  await width.fill("540");
  await width.press("Enter");
  await expect(output).toHaveAttribute("width", "540");
  await expect.poll(async () => (await output.getAttribute("data-burning-source-key")) ?? "").toContain("540x540");
}

/** Real pointer drag of the slider thumb to a fraction of its track. */
export async function dragSlider(controlLocator: Locator, page: Page, fraction: number): Promise<void> {
  const slider = controlLocator.getByRole("slider").first();
  await slider.scrollIntoViewIfNeeded();
  const thumb = await slider.boundingBox();
  const track = await controlLocator.locator('[data-slot="slider"]').first().boundingBox();
  expect(thumb).not.toBeNull();
  expect(track).not.toBeNull();
  const startX = thumb!.x + thumb!.width / 2;
  const y = thumb!.y + thumb!.height / 2;
  const endX = track!.x + track!.width * fraction;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move((startX + endX) / 2, y, { steps: 4 });
  await page.mouse.move(endX, y, { steps: 4 });
  await page.mouse.up();
}

export async function chooseOption(page: Page, controlLocator: Locator, label: string): Promise<void> {
  const combobox = controlLocator.getByRole("combobox");
  await combobox.scrollIntoViewIfNeeded();
  if ((await combobox.getAttribute("aria-expanded")) !== "true") await combobox.click();
  const option = page.locator('[role="option"]').filter({ hasText: label }).last();
  await expect(option).toBeVisible();
  await option.click();
}

export async function expectOutputChange(
  session: ProofSession,
  requirementId: string,
  target: string,
  action: (controlLocator: Locator, page: Page) => Promise<void>,
): Promise<void> {
  await expectToolcraftProductObservableToChange(session, session.controlAction(target, action), {
    requirementId,
    selector: outputSelector,
    stabilityIntervalMs: 120,
    timeoutMs: 20_000,
  });
}

export async function canvasSignature(page: Page): Promise<string> {
  return page.locator(outputSelector).evaluate((node) => {
    const source = node as HTMLCanvasElement;
    const sample = document.createElement("canvas");
    sample.width = 96;
    sample.height = 96;
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (!context) return "missing";
    context.drawImage(source, 0, 0, 96, 96);
    const bytes = context.getImageData(0, 0, 96, 96).data;
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return hash.toString(16);
  });
}

export async function exportDownload(page: Page, label: RegExp): Promise<Download> {
  const pending = page.waitForEvent("download", { timeout: 100_000 });
  await page.getByRole("button", { name: label }).click();
  return pending;
}

export async function inspectPng(download: Download) {
  const file = await download.path();
  expect(file).not.toBeNull();
  const bytes = await readFile(file!);
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const colorType = bytes[25];
  const idat: Buffer[] = [];
  for (let offset = 8; offset + 12 <= bytes.length; ) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IDAT") idat.push(bytes.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const scanlines = inflateSync(Buffer.concat(idat));
  const backgroundAlpha = colorType === 6 ? (scanlines[4] ?? 255) : 255;
  return {
    backgroundAlpha,
    byteLength: bytes.byteLength,
    contentHash: createHash("sha256").update(bytes).digest("hex"),
    height,
    mediaType: "image/png",
    width,
  };
}

export const BACKGROUND_RGBA = [11, 11, 11, 255] as const;
export const TEXT_RGBA = [216, 216, 216, 255] as const;

/** Grain off through the real slider so lossless exports have exact text pixels. */
export async function disableGrain(page: Page): Promise<void> {
  const slider = control(page, "appearance.grain").getByRole("slider");
  await slider.focus();
  await slider.press("Home");
  await expect(slider).toHaveAttribute("aria-valuenow", "0");
}

export type PreviewExpectations = Readonly<{
  bounds: Readonly<{ height: number; width: number; x: number; y: number }>;
  textPixel: Readonly<{ xRatio: number; yRatio: number }>;
}>;

/**
 * Samples the live preview on the 64×64 nearest-neighbour grid used by the protected
 * decoders (product composited over the background) and returns the non-background
 * bounds plus one interior text cell that is stable over the loop (below the flame base).
 */
export async function readPreviewExpectations(page: Page): Promise<PreviewExpectations> {
  return page.locator(outputSelector).evaluate((node) => {
    const source = node as HTMLCanvasElement;
    const size = 64;
    const grid = document.createElement("canvas");
    grid.width = source.width;
    grid.height = source.height;
    const context = grid.getContext("2d", { willReadFrequently: true })!;
    context.fillStyle = "#0B0B0B";
    context.fillRect(0, 0, grid.width, grid.height);
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, grid.width, grid.height).data;
    const at = (x: number, y: number) => {
      const sx = Math.min(grid.width - 1, Math.floor(((x + 0.5) / size) * grid.width));
      const sy = Math.min(grid.height - 1, Math.floor(((y + 0.5) / size) * grid.height));
      const o = (sy * grid.width + sx) * 4;
      return [pixels[o]!, pixels[o + 1]!, pixels[o + 2]!, pixels[o + 3]!];
    };
    let minX = size, minY = size, maxX = -1, maxY = -1;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const [r, g, b] = at(x, y);
        const d = Math.sqrt((r - 11) ** 2 + (g - 11) ** 2 + (b - 11) ** 2);
        if (d <= 24) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    const isText = (x: number, y: number) => {
      const [r, g, b] = at(x, y);
      return r === 216 && g === 216 && b === 216;
    };
    let textPixel = { xRatio: 0.5, yRatio: 0.5 };
    search: for (let y = maxY; y >= Math.floor((minY + maxY) / 2); y -= 1) {
      for (let x = 1; x < size - 1; x += 1) {
        if (isText(x, y) && isText(x - 1, y) && isText(x + 1, y) && isText(x, y - 1) && isText(x, y + 1)) {
          textPixel = { xRatio: (x + 0.5) / size, yRatio: (y + 0.5) / size };
          break search;
        }
      }
    }
    return {
      bounds: { height: (maxY - minY + 1) / size, width: (maxX - minX + 1) / size, x: minX / size, y: minY / size },
      textPixel,
    };
  });
}

export function videoSchedule(durationSeconds: number) {
  return createToolcraftVideoFrameSchedule(durationSeconds);
}

/** 200×120 RGBA PNG: transparent margin, white left half, near-black right half. */
export function makeLogoPng(): Buffer {
  const width = 200;
  const height = 120;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x += 1) {
      const o = y * (width * 4 + 1) + 1 + x * 4;
      const inside = x >= 10 && x < width - 10 && y >= 10 && y < height - 10;
      const level = x < width / 2 ? 255 : 16;
      raw[o] = level;
      raw[o + 1] = level;
      raw[o + 2] = level;
      raw[o + 3] = inside ? 255 : 0;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buffer: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function selectSourceMode(page: Page, label: "Image" | "Text"): Promise<void> {
  await control(page, "source.mode").getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator(outputSelector)).toHaveAttribute(
    "data-burning-source-mode",
    label === "Image" ? "image" : "text",
  );
}

export async function uploadLogo(page: Page): Promise<void> {
  await control(page, "source.image")
    .locator('input[type="file"]')
    .setInputFiles({ buffer: makeLogoPng(), mimeType: "image/png", name: "logo.png" });
  await expect(page.locator(outputSelector)).not.toHaveAttribute("data-burning-image", "", { timeout: 15_000 });
}
