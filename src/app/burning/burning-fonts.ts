import { getFontPickerFontById } from "@/toolcraft/ui";

const registeredFaces = new Map<string, Promise<void>>();

export function resolveBurningFontFamily(fontId: string): string {
  return getFontPickerFontById(fontId)?.family ?? "Roboto Condensed";
}

function stylesheetHref(family: string, weight: string): string {
  const token = family.trim().replace(/ +/g, "+");
  return `https://fonts.googleapis.com/css2?family=${token}:wght@${weight}&display=swap`;
}

function parseFaces(css: string): Array<Readonly<{ src: string; unicodeRange?: string }>> {
  const faces: Array<Readonly<{ src: string; unicodeRange?: string }>> = [];
  for (const block of css.match(/@font-face\s*{[^}]*}/g) ?? []) {
    const src = /src:\s*([^;]+);/.exec(block)?.[1];
    if (!src) continue;
    const unicodeRange = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
    faces.push(unicodeRange ? { src, unicodeRange } : { src });
  }
  return faces;
}

/**
 * Registers the selected Font Picker family/weight with `document.fonts` through the
 * FontFace API (no global stylesheet), then loads the glyphs needed for `text`.
 * Resolves with the CSS family name; on network failure the browser fallback is used.
 */
export async function ensureBurningFont(
  fontId: string,
  weight: string,
  text: string,
): Promise<string> {
  const family = resolveBurningFontFamily(fontId);
  if (typeof document === "undefined" || !("fonts" in document)) return family;
  const key = `${family}:${weight}`;
  let registration = registeredFaces.get(key);
  if (!registration) {
    registration = (async () => {
      try {
        const response = await fetch(stylesheetHref(family, weight));
        if (!response.ok) return;
        for (const face of parseFaces(await response.text())) {
          const fontFace = new FontFace(family, face.src, {
            display: "swap",
            weight,
            ...(face.unicodeRange ? { unicodeRange: face.unicodeRange } : {}),
          });
          document.fonts.add(fontFace);
        }
      } catch {
        // Offline or blocked: the canvas falls back to the system grotesk stack.
      }
    })();
    registeredFaces.set(key, registration);
  }
  await registration;
  try {
    await document.fonts.load(`${weight} 64px "${family.replace(/"/g, '\\"')}"`, text || "H");
  } catch {
    // The fallback stack still renders the text.
  }
  return family;
}
