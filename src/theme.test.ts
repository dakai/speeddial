import { describe, expect, test } from "bun:test";
import { DEFAULT_THEME, contrastRatio, fromHex, pickAccent, readStoredTheme, writeStoredTheme } from "./theme.ts";

function pixels(colors: Array<[number, number, number]>, repeats = 1): number[] {
  const out: number[] = [];
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    for (const [r, g, b] of colors) out.push(r, g, b, 255);
  }
  return out;
}

function channelDominant(hex: string): "r" | "g" | "b" {
  const [r, g, b] = fromHex(hex);
  if (r >= g && r >= b) return "r";
  if (g >= r && g >= b) return "g";
  return "b";
}

describe("dynamic accent extraction", () => {
  test("returns null for a grayscale image", () => {
    expect(pickAccent(pixels([[40, 40, 40], [120, 120, 120], [220, 220, 220]]))).toBeNull();
  });

  test("picks the dominant hue", () => {
    const blue = pickAccent(pixels([[70, 110, 235], [90, 130, 250]], 200));
    expect(blue).not.toBeNull();
    expect(channelDominant(blue!.accent)).toBe("b");

    const green = pickAccent(pixels([[40, 190, 80], [60, 210, 100]], 200));
    expect(green).not.toBeNull();
    expect(channelDominant(green!.accent)).toBe("g");

    const red = pickAccent(pixels([[220, 70, 60], [240, 90, 80]], 200));
    expect(red).not.toBeNull();
    expect(channelDominant(red!.accent)).toBe("r");
  });

  test("a large dull area does not beat a smaller vivid one", () => {
    const dull = Array.from({ length: 600 }, () => [90, 110, 130] as [number, number, number]);
    const vivid = Array.from({ length: 40 }, () => [240, 140, 40] as [number, number, number]);
    const picked = pickAccent(pixels([...dull, ...vivid]));
    expect(picked).not.toBeNull();
    expect(channelDominant(picked!.accent)).toBe("r");
  });

  test("accent is readable on the dark panel and strong is darker", () => {
    const darkBlue = pickAccent(pixels([[10, 20, 90], [20, 30, 110]], 200));
    expect(darkBlue).not.toBeNull();
    const panel = fromHex("#0f131c");
    expect(contrastRatio(fromHex(darkBlue!.accent), panel)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(fromHex(darkBlue!.accent), panel)).toBeGreaterThan(
      contrastRatio(fromHex(darkBlue!.accentStrong), panel),
    );
  });

  test("stored theme round-trips and rejects invalid data", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    } as Storage;
    expect(readStoredTheme(storage, "missing")).toBeNull();
    writeStoredTheme(storage, "accent", DEFAULT_THEME);
    expect(readStoredTheme(storage, "accent")).toEqual(DEFAULT_THEME);
    store.set("bad", JSON.stringify({ accent: "red", accentStrong: "#fff" }));
    expect(readStoredTheme(storage, "bad")).toBeNull();
    store.set("broken", "{");
    expect(readStoredTheme(storage, "broken")).toBeNull();
  });
});
