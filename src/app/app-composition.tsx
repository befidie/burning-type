import { composeToolcraftApp } from "@/toolcraft/runtime/react";

import { appSchema } from "./app-schema";
import { burningExportRenderer, getBurningSceneBounds } from "./burning/burning-export";
import { burningRendererPipelineRegistration } from "./burning/burning-pipeline";
import { BurningRenderer } from "./burning/burning-renderer";

export const appComposition = composeToolcraftApp(appSchema, {
  renderer: { pipelineRegistration: burningRendererPipelineRegistration },
  scene: {
    canvasContent: <BurningRenderer />,
    rasterFrameRenderer: burningExportRenderer,
    renderDefaultCanvasMedia: false,
    sceneBoundsProvider: getBurningSceneBounds,
  },
});
