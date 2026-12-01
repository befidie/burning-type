import {
  defineToolcraft,
  imageExportModule,
  mediaSourceModule,
  timelineModule,
  videoExportModule,
} from "@/toolcraft/runtime";

import appDefaults from "./app-defaults.json" with { type: "json" };
import { appIdentity } from "./app-identity";
import {
  backgroundSection,
  dissolveSection,
  embersSection,
  fireLookSection,
  flamesSection,
  morphSection,
  placementSection,
  textSection,
  windSection,
} from "./burning/burning-controls";
import {
  BURNING_DEFAULT_CANVAS,
  BURNING_DEFAULT_DURATION_SECONDS,
} from "./burning/burning-values";

export const appSchema = defineToolcraft({
  defaults: appDefaults,
  base: {
    canvas: {
      enabled: true,
      renderScale: true,
      size: {
        height: BURNING_DEFAULT_CANVAS.height,
        unit: "px",
        width: BURNING_DEFAULT_CANVAS.width,
      },
      sizing: { mode: "editable-output" },
      upload: false,
    },
    identity: appIdentity,
    panels: {
      controls: {
        sections: [
          textSection,
          morphSection,
          placementSection,
          flamesSection,
          windSection,
          dissolveSection,
          embersSection,
          fireLookSection,
          backgroundSection,
        ],
        title: "Burning Type",
      },
    },
    toolbar: {
      history: true,
      radar: true,
      theme: true,
      zoom: true,
    },
  },
  modules: [
    mediaSourceModule(),
    imageExportModule(),
    videoExportModule(),
    timelineModule({
      defaultDurationSeconds: BURNING_DEFAULT_DURATION_SECONDS,
      mode: "playback",
    }),
  ],
});
