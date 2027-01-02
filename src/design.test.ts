// Keeps the design rules in docs/DESIGN_GUIDELINES.md true.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const tokens = readFileSync("src/tokens.css", "utf8"), styles = readFileSync("src/styles.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const colors = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const [lightCss, darkCss] = tokens.split("/* Dark:");
const light = colors(lightCss), dark = colors(darkCss);

const shine = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [shine(a), shine(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT: [string, string[]][] = [
  ["text", ["page", "sheet", "raised", "main-tint", "cleared-tint", "hold-tint", "next-tint", "locked-tint"]], ["muted", ["page", "sheet", "raised", "main-tint", "next-tint", "hold-tint", "locked-tint"]],
  ["main", ["page", "sheet", "raised", "main-tint"]], ["cleared", ["page", "sheet", "raised", "cleared-tint"]], ["hold", ["page", "sheet", "raised", "hold-tint"]],
  ["next", ["page", "sheet", "raised", "next-tint"]], ["locked", ["page", "sheet", "raised", "locked-tint"]],
  ["on-fill", ["main", "main-strong", "cleared", "hold", "hold-strong"]], ["on-brand", ["brand", "brand-active", "deep"]], ["brand", ["on-brand", "gold"]], ["on-gold", ["gold"]],
];
const SHAPES: [string, string[]][] = [["line-strong", ["page", "sheet", "raised"]], ["gold", ["brand", "deep", "brand-active"]], ["next", ["page", "sheet"]], ["locked", ["sheet"]]];

describe("design", () => {
  it("has every color in light and dark", () => expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort()));

  for (const [name, set] of [["light", light], ["dark", dark]] as const) it(`is readable in ${name}`, () => {
    const poor = ([[TEXT, 4.5], [SHAPES, 3]] as const).flatMap(([list, least]) => list.flatMap(([on, under]) =>
      under.filter((u) => contrast(set[on], set[u]) < least).map((u) => `${on} on ${u}: ${contrast(set[on], set[u]).toFixed(2)}`)));
    expect(poor).toEqual([]);
  });

  it("uses only named colors, and spacing in steps of 4", () => {
    expect(styles.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi)).toBeNull();
    const odd = [...styles.matchAll(/(?<![\w-])((?:padding|margin)(?:-[a-z]+)*|(?:row-|column-)?gap):([^;}]+)/g)]
      .flatMap((m) => [...m[2].matchAll(/(\d+(?:\.\d+)?)px/g)].filter(([, n]) => Number(n) % 4 && Number(n) !== 1).map(() => m[0]));
    expect(odd).toEqual([]);
  });

  it("uses only names that exist", () => {
    const known = new Set([...(tokens + styles).matchAll(/--([a-z0-9-]+):/g)].map((m) => m[1]));
    expect([...new Set([...styles.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]))].filter((n) => !known.has(n))).toEqual([]);
  });
});
