import type { ToolcraftState } from "@/toolcraft/runtime";
import type { FontPickerValue } from "@/toolcraft/ui";

/** Reference-derived defaults (720×720 Instagram reference scaled to the 1080×1080 artboard). */
export const BURNING_DEFAULT_CANVAS = { height: 1080, width: 1080 } as const;
/** The reference clip is ten seconds long; the product loop uses the same period. */
export const BURNING_DEFAULT_DURATION_SECONDS = 10;
export const BURNING_DEFAULT_TEXT = "HIGH RISK\nNO REWARD";
export const BURNING_DEFAULT_FONT_ID = "roboto-condensed";
export const BURNING_DEFAULT_FOREGROUND = "#D8D8D8";
export const BURNING_DEFAULT_BACKGROUND = "#0B0B0B";

export type BurningBlendMode = "union" | "xor";
export type BurningSourceMode = "image" | "text";
export type BurningImageMask = "alpha" | "dark" | "light";

export type BurningTypography = Readonly<{
  color: string;
  fontId: string;
  fontSize: number;
  fontWeight: string;
  letterSpacing: string;
  lineHeight: string;
  opacity: number;
  textCase: string;
}>;

export type BurningSettings = Readonly<{
  appearance: Readonly<{
    blend: BurningBlendMode;
    fireColor: string;
    grain: number;
    protect: number;
  }>;
  embers: number;
  source: Readonly<{
    imageMask: BurningImageMask;
    imageScale: number;
    mode: BurningSourceMode;
  }>;
  fire: Readonly<{
    amount: number;
    base: number;
    height: number;
    scale: number;
    seed: number;
    softness: number;
    turbulence: number;
  }>;
  motion: Readonly<{
    bend: number;
    speed: number;
    windAngle: number;
  }>;
  text: Readonly<{
    content: string;
    positionY: number;
    typography: BurningTypography;
  }>;
}>;

export const BURNING_DEFAULT_TYPOGRAPHY: FontPickerValue = {
  color: BURNING_DEFAULT_FOREGROUND,
  fontId: BURNING_DEFAULT_FONT_ID,
  fontSize: 192,
  fontWeight: "700",
  letterSpacing: "normal",
  lineHeight: "none",
  opacity: 100,
  textCase: "uppercase",
};

function readNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function readString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function readTypography(value: unknown): BurningTypography {
  if (!value || typeof value !== "object") return BURNING_DEFAULT_TYPOGRAPHY;
  const record = value as Record<string, unknown>;
  return {
    color: readString(record.color, BURNING_DEFAULT_TYPOGRAPHY.color),
    fontId: readString(record.fontId, BURNING_DEFAULT_TYPOGRAPHY.fontId),
    fontSize: readNumber(record.fontSize, BURNING_DEFAULT_TYPOGRAPHY.fontSize),
    fontWeight: readString(record.fontWeight, BURNING_DEFAULT_TYPOGRAPHY.fontWeight),
    letterSpacing: readString(record.letterSpacing, BURNING_DEFAULT_TYPOGRAPHY.letterSpacing),
    lineHeight: readString(record.lineHeight, BURNING_DEFAULT_TYPOGRAPHY.lineHeight),
    opacity: readNumber(record.opacity, BURNING_DEFAULT_TYPOGRAPHY.opacity),
    textCase: readString(record.textCase, BURNING_DEFAULT_TYPOGRAPHY.textCase),
  };
}

export function readBurningSettings(
  values: Readonly<ToolcraftState["values"]>,
): BurningSettings {
  return {
    appearance: {
      blend: values["appearance.blend"] === "union" ? "union" : "xor",
      fireColor: readString(values["appearance.fireColor"], BURNING_DEFAULT_FOREGROUND),
      grain: readNumber(values["appearance.grain"], 0.02),
      protect: readNumber(values["appearance.protect"], 0.8),
    },
    embers: readNumber(values["embers.amount"], 0.62),
    source: {
      imageMask:
        values["source.imageMask"] === "light" || values["source.imageMask"] === "dark"
          ? values["source.imageMask"]
          : "alpha",
      imageScale: readNumber(values["source.imageScale"], 0.6),
      mode: values["source.mode"] === "image" ? "image" : "text",
    },
    fire: {
      amount: readNumber(values["fire.amount"], 0.38),
      base: readNumber(values["fire.base"], 0.3),
      height: readNumber(values["fire.height"], 0.4),
      scale: readNumber(values["fire.scale"], 6),
      seed: readNumber(values["fire.seed"], 7),
      softness: readNumber(values["fire.softness"], 0.012),
      turbulence: readNumber(values["fire.turbulence"], 0.13),
    },
    motion: {
      bend: readNumber(values["motion.bend"], 0.2),
      speed: readNumber(values["motion.speed"], 0.85),
      windAngle: readNumber(values["motion.windAngle"], 20),
    },
    text: {
      content: readString(values["text.content"], BURNING_DEFAULT_TEXT),
      positionY: readNumber(values["text.positionY"], 0.755),
      typography: readTypography(values["text.typography"]),
    },
  };
}

const LETTER_SPACING_EM: Readonly<Record<string, number>> = {
  normal: 0,
  tight: -0.025,
  tighter: -0.05,
  tightest: -0.1,
  wide: 0.025,
  wider: 0.05,
  widest: 0.1,
};

const LINE_HEIGHT_MULTIPLIER: Readonly<Record<string, number>> = {
  loose: 2,
  none: 1,
  normal: 1.5,
  relaxed: 1.625,
  snug: 1.375,
  spacious: 1.75,
  tight: 1.25,
};

export function letterSpacingEm(preset: string): number {
  return LETTER_SPACING_EM[preset] ?? 0;
}

export function lineHeightMultiplier(preset: string): number {
  return LINE_HEIGHT_MULTIPLIER[preset] ?? 1.5;
}

export function applyTextCase(text: string, textCase: string): string {
  switch (textCase) {
    case "uppercase":
      return text.toUpperCase();
    case "lowercase":
      return text.toLowerCase();
    case "capitalize":
    case "titleCase":
      return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
    default:
      return text;
  }
}

/** Expanded `#RRGGBB` → linear 0..1 sRGB components. */
export function hexToRgb(hex: string): readonly [number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const value = match ? Number.parseInt(match[1], 16) : 0xd8d8d8;
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
