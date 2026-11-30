import type { Download, Page } from "@playwright/test";

import { inspectToolcraftImageDownload } from "./image-artifact-inspection";
import {
  BACKGROUND_RGBA,
  chooseOption,
  control,
  disableGrain,
  openBurningType,
  setTimelineDuration,
  videoSchedule,
  type ProofSession,
} from "./product-burning-support";

/** Shared export fixtures for the export, appearance and canvas domain specs. */
export const STILL = /^Export (PNG|JPG)$/u;
export const VIDEO = /^Export (MP4|WebM)$/u;
export const ONE_SECOND_SCHEDULE = videoSchedule(1);

export async function inspectImage(page: Page, download: Download) {
  const inspected = await inspectToolcraftImageDownload({ backgroundRgba: BACKGROUND_RGBA, download, page });
  return { ...inspected.inspection, contentHash: inspected.inspection.decodedPixelHash };
}

export async function prepareExport(page: Page, { video = false } = {}): Promise<ProofSession> {
  const session = await openBurningType(page);
  await disableGrain(page);
  await chooseOption(page, control(page, "export.image.resolution"), "2K");
  if (video) await setTimelineDuration(page, 1);
  return session;
}
