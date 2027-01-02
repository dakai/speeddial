export type AccentTheme = {
  accent: string;
  accentStrong: string;
};

export const DEFAULT_THEME: AccentTheme = {
  accent: "#7f9cff",
  accentStrong: "#4f6ef7",
};

type Hsl = { h: number; s: number; l: number };
type Rgb = [number, number, number];

const HUE_BINS = 24;
// Dark panel surface the accent must stay readable on.
const PANEL_SURFACE: Rgb = [15, 19, 28];
const MIN_CONTRAST = 4.5;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;
  if (max === rn) h = ((gn - bn) / delta + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / delta + 2) * 60;
  else h = ((rn - gn) / delta + 4) * 60;
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = ((((h % 360) + 360) % 360) / 60);
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else[r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0")).join("")}`;
}

function fromHex(hex: string): Rgb {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function channelLuminance(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: Rgb): number {
  return 0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

function pixelWeight(hsl: Hsl): number {
  return hsl.s ** 1.2 * Math.max(0.1, 1 - Math.abs(hsl.l - 0.5) * 1.1);
}

/**
 * Pick an accent color from RGBA pixels.
 *
 * Pixels are weighted by saturation and mid-lightness, binned by hue, and the
 * strongest hue band wins. The result is clamped to a vivid, readable range and
 * lightened until it has at least 4.5:1 contrast against the dark panel surface.
 * Returns null when the image has no usable color (for example, grayscale).
 */
export function pickAccent(pixels: ArrayLike<number>): AccentTheme | null {
  const binWeights = new Float64Array(HUE_BINS);
  let samples = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const hsl = rgbToHsl(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    if (hsl.s < 0.22 || hsl.l < 0.12 || hsl.l > 0.9) continue;
    const bin = Math.floor(hsl.h / (360 / HUE_BINS)) % HUE_BINS;
    binWeights[bin] = (binWeights[bin] ?? 0) + pixelWeight(hsl);
    samples += 1;
  }
  if (samples === 0) return null;

  // Smooth across neighbors so a hue split over two bins still wins.
  let bestBin = 0;
  let bestScore = -1;
  for (let bin = 0; bin < HUE_BINS; bin += 1) {
    const prev = binWeights[(bin + HUE_BINS - 1) % HUE_BINS]!;
    const next = binWeights[(bin + 1) % HUE_BINS]!;
    const score = prev * 0.25 + binWeights[bin]! * 0.5 + next * 0.25;
    if (score > bestScore) {
      bestScore = score;
      bestBin = bin;
    }
  }

  const binWidth = 360 / HUE_BINS;
  const center = (bestBin + 0.5) * binWidth;
  let x = 0;
  let y = 0;
  let sumWeight = 0;
  let sumSaturation = 0;
  let sumLightness = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const hsl = rgbToHsl(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    if (hsl.s < 0.22 || hsl.l < 0.12 || hsl.l > 0.9) continue;
    const rawDistance = Math.abs(hsl.h - center);
    if (Math.min(rawDistance, 360 - rawDistance) > binWidth * 1.5) continue;
    const weight = pixelWeight(hsl);
    const radians = (hsl.h * Math.PI) / 180;
    x += Math.cos(radians) * weight;
    y += Math.sin(radians) * weight;
    sumWeight += weight;
    sumSaturation += hsl.s * weight;
    sumLightness += hsl.l * weight;
  }
  if (sumWeight === 0) return null;

  const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const saturation = clamp(sumSaturation / sumWeight, 0.55, 0.95);
  let lightness = clamp(sumLightness / sumWeight, 0.66, 0.78);

  let accentRgb = hslToRgb(hue, saturation, lightness);
  while (contrastRatio(accentRgb, PANEL_SURFACE) < MIN_CONTRAST && lightness < 0.9) {
    lightness = Math.min(0.9, lightness + 0.01);
    accentRgb = hslToRgb(hue, saturation, lightness);
  }
  const strongRgb = hslToRgb(hue, Math.min(0.95, saturation + 0.05), clamp(lightness - 0.11, 0.5, 0.8));
  return { accent: toHex(accentRgb), accentStrong: toHex(strongRgb) };
}

/** Read the background image into a small canvas and pick an accent from it. */
export async function deriveAccentFromImage(url: string): Promise<AccentTheme> {
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return DEFAULT_THEME;
    context.drawImage(image, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    return pickAccent(data) ?? DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function readStoredTheme(storage: Storage | null, key: string): AccentTheme | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { accent, accentStrong } = parsed as Record<string, unknown>;
    if (typeof accent !== "string" || typeof accentStrong !== "string") return null;
    if (!HEX_COLOR.test(accent) || !HEX_COLOR.test(accentStrong)) return null;
    return { accent, accentStrong };
  } catch {
    return null;
  }
}

export function writeStoredTheme(storage: Storage | null, key: string, theme: AccentTheme): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(theme));
  } catch {
    // Private mode or full storage: the theme still applies for this page view.
  }
}

export { contrastRatio, fromHex, luminance };
