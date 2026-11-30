import { expectToolcraftExportedArtifact } from "./browser-acceptance-outcome-helpers";
import {
  expectToolcraftImageExportArtifact,
  expectToolcraftVideoExportArtifact,
} from "./browser-media-export-evidence";
import { ONE_SECOND_SCHEDULE, STILL, VIDEO, inspectImage, prepareExport } from "./product-burning-export-scenarios";
import { domainScenariosExcept } from "./product-burning-scenarios";
import {
  BACKGROUND_RGBA,
  chooseOption,
  control,
  exportDownload,
  readPreviewExpectations,
  TEXT_RGBA,
  videoSchedule,
} from "./product-burning-support";
import { expect, test } from "./toolcraft-product-test";
import { inspectToolcraftVideoDownload } from "./video-artifact-inspection";

const INLINE = [
  "browser acceptance: video formats export decoded videos",
  "browser acceptance: video resolutions export exact sizes",
  "browser acceptance: image formats export decoded artifacts",
  "browser acceptance: image resolutions export exact sizes",
  "browser acceptance: footer exports burning image and video",
] as const;

domainScenariosExcept("e2e/product-export.spec.ts", INLINE);

test("browser acceptance: video formats export decoded videos", async ({ page }) => {
  const session = await prepareExport(page, { video: true });
  await chooseOption(page, control(page, "export.video.format"), "WebM");
  await expectToolcraftExportedArtifact(
    session.controlAction("export.video.format", (_control, currentPage) => exportDownload(currentPage, VIDEO)),
    async (download) => {
      const inspected = await inspectToolcraftVideoDownload({ backgroundRgba: BACKGROUND_RGBA, download, page, schedule: ONE_SECOND_SCHEDULE });
      expect(inspected.inspection.mediaType).toBe("video/webm");
      expect(inspected.inspection.frameCount).toBe(30);
      return inspected.inspection;
    },
    { requirementId: "export.video-format" },
  );
  await chooseOption(page, control(page, "export.video.format"), "MP4");
  await expectToolcraftExportedArtifact(
    session.controlAction("export.video.format", (_control, currentPage) => exportDownload(currentPage, VIDEO)),
    async (download) => {
      const inspected = await inspectToolcraftVideoDownload({ backgroundRgba: BACKGROUND_RGBA, download, page, schedule: ONE_SECOND_SCHEDULE });
      expect(inspected.inspection.mediaType).toBe("video/mp4");
      expect(inspected.inspection.frameCount).toBe(30);
      return inspected.inspection;
    },
    { requirementId: "export.video-format" },
  );
});

test("browser acceptance: video resolutions export exact sizes", async ({ page }) => {
  const session = await prepareExport(page, { video: true });
  for (const [label, edge] of [["4K", 2160], ["Current", 540]] as const) {
    await chooseOption(page, control(page, "export.video.resolution"), label);
    await expectToolcraftExportedArtifact(
      session.controlAction("export.video.resolution", (_control, currentPage) => exportDownload(currentPage, VIDEO)),
      async (download) => {
        const inspected = await inspectToolcraftVideoDownload({ backgroundRgba: BACKGROUND_RGBA, download, page, schedule: ONE_SECOND_SCHEDULE });
        expect([inspected.inspection.width, inspected.inspection.height]).toEqual([edge, edge]);
        return inspected.inspection;
      },
      { requirementId: "export.video-resolution" },
    );
  }
});

test("browser acceptance: image formats export decoded artifacts", async ({ page }) => {
  const session = await prepareExport(page);
  for (const [label, mediaType] of [["JPG", "image/jpeg"], ["PNG", "image/png"]] as const) {
    await chooseOption(page, control(page, "export.image.format"), label);
    await expect(page.getByRole("button", { name: `Export ${label}` })).toBeVisible();
    await expectToolcraftExportedArtifact(
      session.controlAction("export.image.format", (_control, currentPage) => exportDownload(currentPage, STILL)),
      async (download) => {
        const inspection = await inspectImage(page, download);
        expect(inspection.mediaType).toBe(mediaType);
        expect([inspection.width, inspection.height]).toEqual([2048, 2048]);
        return inspection;
      },
      { requirementId: "export.image-format" },
    );
  }
});

test("browser acceptance: image resolutions export exact sizes", async ({ page }) => {
  const session = await prepareExport(page);
  for (const [label, edge] of [["2K", 2048], ["4K", 4096], ["8K", 8192]] as const) {
    await chooseOption(page, control(page, "export.image.resolution"), label);
    await expectToolcraftExportedArtifact(
      session.controlAction("export.image.resolution", (_control, currentPage) => exportDownload(currentPage, STILL)),
      async (download) => {
        const inspection = await inspectImage(page, download);
        expect([inspection.width, inspection.height]).toEqual([edge, edge]);
        return inspection;
      },
      { requirementId: "export.image-resolution" },
    );
  }
});

test("browser acceptance: footer exports burning image and video", async ({ page }) => {
  const session = await prepareExport(page, { video: true });
  const preview = await readPreviewExpectations(page);
  await expectToolcraftImageExportArtifact(
    session.controlAction("actions.output", (_control, currentPage) => exportDownload(currentPage, STILL)),
    {
      backgroundRgba: BACKGROUND_RGBA,
      expectedBounds: preview.bounds,
      expectedHeight: 2048,
      expectedMediaType: "image/png",
      expectedPixels: [
        { rgba: [...TEXT_RGBA], ...preview.textPixel },
        { rgba: [...BACKGROUND_RGBA], xRatio: 0.01, yRatio: 0.01 },
      ],
      expectedWidth: 2048,
      page,
      requirementId: "export.actions",
    },
  );
  const schedule = videoSchedule(1);
  const sampleTimes = [...new Set([0, Math.floor(schedule.length / 2), schedule.length - 1])].map(
    (index) => schedule[index]!.timeSeconds,
  );
  await expectToolcraftVideoExportArtifact(
    session.controlAction("actions.output", (_control, currentPage) => exportDownload(currentPage, VIDEO)),
    {
      animated: true,
      backgroundRgba: BACKGROUND_RGBA,
      expectedDurationSeconds: 1,
      expectedHeight: 540,
      expectedMediaType: "video/mp4",
      expectedSamples: sampleTimes.map((timeSeconds) => ({
        pixels: [
          { rgba: [...TEXT_RGBA], ...preview.textPixel },
          { rgba: [...BACKGROUND_RGBA], xRatio: 0.01, yRatio: 0.01 },
        ],
        timeSeconds,
      })),
      expectedWidth: 540,
      page,
      requirementId: "export.actions",
      schedule,
    },
  );
});
