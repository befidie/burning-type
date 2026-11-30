import type { ToolcraftControlSchema } from "@/toolcraft/runtime";

import {
  BURNING_DEFAULT_BACKGROUND,
  BURNING_DEFAULT_FOREGROUND,
  BURNING_DEFAULT_TEXT,
} from "./burning-values";

type Section = Readonly<{
  controls: Readonly<Record<string, ToolcraftControlSchema>>;
  description?: string;
  id: string;
  layoutGroups?: readonly Readonly<{
    columns: 2;
    controls: readonly string[];
    layout: "inline";
  }>[];
  title: string;
}>;

const always = { mode: "always" } as const;

const UNIFORM_REASON = "Changes one shader uniform; the text mask and flame source stay cached.";
const SOURCE_REASON =
  "Rebuilds the text mask and the low-resolution flame source field (fixed 1024px long edge).";

const textOnly = {
  all: [{ equals: "text", target: "source.mode" }],
  mode: "conditional",
} as const;
const imageOnly = {
  all: [{ equals: "image", target: "source.mode" }],
  mode: "conditional",
} as const;

export const textSection = {
  controls: {
    mode: {
      applicability: always,
      defaultValue: "text",
      description: "Burn typed text, or an uploaded image or logo turned into a 1-bit mask.",
      label: "Burn from",
      options: [
        { label: "Text", value: "text" },
        { label: "Image", value: "image" },
      ],
      target: "source.mode",
      type: "segmented",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    content: {
      applicability: textOnly,
      defaultValue: BURNING_DEFAULT_TEXT,
      label: "Content",
      target: "text.content",
      textValueKind: "multiline",
      type: "code",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    typography: {
      applicability: textOnly,
      defaultValue: {
        color: "#D8D8D8",
        fontId: "roboto-condensed",
        fontSize: 192,
        fontWeight: "700",
        letterSpacing: "normal",
        lineHeight: "none",
        opacity: 100,
        textCase: "uppercase",
      },
      label: "Typography",
      target: "text.typography",
      type: "fontPicker",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    image: {
      applicability: imageOnly,
      assetKind: "image",
      label: "Image",
      target: "source.image",
      type: "fileDrop",
      performanceReason:
        "Decodes the upload once, then rasterizes it into the text-mask and flame-source passes at their fixed resolutions.",
      performanceRole: "responsiveness",
    },
    imageMask: {
      applicability: imageOnly,
      defaultValue: "alpha",
      description: "Which pixels of the image burn: opaque pixels (transparent PNG logos), light pixels, or dark pixels.",
      label: "Mask from",
      options: [
        { label: "Alpha", value: "alpha" },
        { label: "Light", value: "light" },
        { label: "Dark", value: "dark" },
      ],
      target: "source.imageMask",
      type: "segmented",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    imageScale: {
      applicability: imageOnly,
      defaultValue: 0.6,
      description: "Largest share of the canvas width or height the image may fill.",
      label: "Image size",
      max: 1,
      min: 0.1,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "source.imageScale",
      type: "slider",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "source",
  title: "Source",
} as const satisfies Section;

export const placementSection = {
  controls: {
    positionY: {
      applicability: always,
      defaultValue: 0.755,
      description: "Vertical centre of the text block within the canvas (0 top, 1 bottom).",
      label: "Vertical position",
      max: 0.95,
      min: 0.2,
      sliderValueKind: "continuous",
      step: 0.005,
      target: "text.positionY",
      type: "slider",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "placement",
  title: "Placement",
} as const satisfies Section;

export const flamesSection = {
  controls: {
    amount: {
      applicability: always,
      defaultValue: 0.38,
      description: "How much of the flame field passes the 1-bit threshold.",
      label: "Intensity",
      max: 1,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "fire.amount",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    height: {
      applicability: always,
      defaultValue: 0.4,
      description: "How far flames reach above their source, as a fraction of canvas height.",
      label: "Height",
      max: 0.8,
      min: 0.05,
      sliderValueKind: "continuous",
      step: 0.005,
      target: "fire.height",
      type: "slider",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    base: {
      applicability: always,
      defaultValue: 0.3,
      description: "Share of the text block, from the bottom, that does not emit flames.",
      label: "Flame base",
      max: 1,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "fire.base",
      type: "slider",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    scale: {
      applicability: always,
      defaultValue: 6,
      description: "Size of the flame ribbons; higher values give more, thinner tongues.",
      label: "Detail",
      max: 16,
      min: 1,
      sliderValueKind: "continuous",
      step: 0.1,
      target: "fire.scale",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    turbulence: {
      applicability: always,
      defaultValue: 0.13,
      description: "Curl of the flame ribbons and their hooked tips.",
      label: "Turbulence",
      max: 0.3,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.001,
      target: "fire.turbulence",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    softness: {
      applicability: always,
      defaultValue: 0.012,
      description: "Anti-aliased width of the 1-bit flame edge.",
      label: "Edge softness",
      max: 0.2,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.001,
      target: "fire.softness",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    seed: {
      applicability: always,
      defaultValue: 7,
      description: "Chooses a different but equally seamless flame pattern.",
      label: "Seed",
      max: 100,
      min: 0,
      sliderValueKind: "discrete",
      step: 1,
      target: "fire.seed",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "flames",
  title: "Flames",
} as const satisfies Section;

export const windSection = {
  controls: {
    angle: {
      applicability: always,
      defaultValue: 20,
      description: "Lean of the flames at their base; positive blows to the right.",
      label: "Angle",
      max: 70,
      min: -70,
      sliderValueKind: "continuous",
      step: 1,
      target: "motion.windAngle",
      type: "slider",
      unit: "°",
      performanceReason: SOURCE_REASON,
      performanceRole: "responsiveness",
    },
    bend: {
      applicability: always,
      defaultValue: 0.2,
      description: "Extra downwind curl at the flame tips.",
      label: "Tip bend",
      max: 0.4,
      min: -0.4,
      sliderValueKind: "continuous",
      step: 0.005,
      target: "motion.bend",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    speed: {
      applicability: always,
      defaultValue: 0.85,
      description: "Flame travel per loop; the loop stays seamless at any timeline duration.",
      label: "Speed",
      max: 3,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "motion.speed",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "wind",
  title: "Wind",
} as const satisfies Section;

export const embersSection = {
  controls: {
    amount: {
      applicability: always,
      defaultValue: 0.62,
      description: "Small detached fragments drifting beyond the flame tips.",
      label: "Amount",
      max: 1,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "embers.amount",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "embers",
  title: "Embers",
} as const satisfies Section;

export const fireLookSection = {
  controls: {
    fireColor: {
      applicability: always,
      defaultValue: BURNING_DEFAULT_FOREGROUND,
      label: "Flame color",
      target: "appearance.fireColor",
      type: "color",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    blend: {
      applicability: always,
      defaultValue: "xor",
      description: "Cut out: flames crossing letters punch them out (as in the reference). Behind: letters stay on top.",
      label: "Blend",
      options: [
        { label: "Cut out", value: "xor" },
        { label: "Behind", value: "union" },
      ],
      target: "appearance.blend",
      type: "segmented",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    protect: {
      applicability: { all: [{ equals: "xor", target: "appearance.blend" }], mode: "conditional" },
      defaultValue: 0.8,
      description: "Suppresses flames inside letter strokes so the cut-out text stays readable.",
      label: "Keep letters",
      max: 1,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.01,
      target: "appearance.protect",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
    grain: {
      applicability: always,
      defaultValue: 0.02,
      description: "Film grain on the text and flame pixels.",
      label: "Grain",
      max: 0.15,
      min: 0,
      sliderValueKind: "continuous",
      step: 0.001,
      target: "appearance.grain",
      type: "slider",
      performanceReason: UNIFORM_REASON,
      performanceRole: "responsiveness",
    },
  },
  id: "fire-look",
  title: "Fire Look",
} as const satisfies Section;

export const backgroundSection = {
  controls: {
    includeBackground: {
      applicability: always,
      defaultValue: true,
      label: "Background",
      target: "export.includeBackground",
      type: "switch",
      performanceReason: "Runtime background composite only; the product foreground is unchanged.",
      performanceRole: "responsiveness",
    },
    background: {
      applicability: always,
      defaultValue: BURNING_DEFAULT_BACKGROUND,
      label: "Background color",
      target: "appearance.background",
      type: "color",
      performanceReason: "Runtime background fill only; the product foreground is unchanged.",
      performanceRole: "responsiveness",
    },
  },
  id: "background",
  title: "Background",
} as const satisfies Section;
