import { BinaryBitmap, Code128Reader, DecodeHintType, GlobalHistogramBinarizer, NotFoundException, RGBLuminanceSource, type BitArray } from "@zxing/library";

// @zxing/library 0.23.0 loses its place when anything dark comes before the barcode (text, a phone's
// edge), because it writes past the end of a shortened typed array. This is the same search, fixed.
// readBarcode.test.ts covers it, so this can go once a library update passes those tests without it.
const START_CODES: [code: number, widths: number[]][] = [[103, [2, 1, 1, 4, 1, 2]], [104, [2, 1, 1, 2, 1, 4]], [105, [2, 1, 1, 2, 3, 2]]];

function findStart(row: BitArray): Int32Array {
  const edges: number[] = [];
  for (let i = 0, dark = false; i < row.getSize(); i++)
    if (row.get(i) !== dark) {
      dark = !dark;
      edges.push(i);
    }
  // edges[0], [2], [4]... are where dark bars begin.
  for (let e = 0; e + 6 < edges.length; e += 2) {
    const from = edges[e], to = edges[e + 6], unit = (to - from) / 11;
    const blankBefore = from - (e ? edges[e - 1] : 0);
    if (unit < 1 || blankBefore < 5 * unit) continue;
    let best = -1, bestError = 0.25 * 11 * unit;
    for (const [code, widths] of START_CODES) {
      const errors = widths.map((w, k) => Math.abs(edges[e + k + 1] - edges[e + k] - w * unit));
      const total = errors.reduce((a, b) => a + b);
      if (Math.max(...errors) <= 0.7 * unit && total < bestError) [best, bestError] = [code, total];
    }
    if (best >= 0) return Int32Array.of(from, to, best);
  }
  throw new NotFoundException();
}
(Code128Reader as unknown as { findStartPattern: typeof findStart }).findStartPattern = findStart;

const reader = new Code128Reader();
const hints = new Map([[DecodeHintType.TRY_HARDER, true]]);

/** Finds a Code 128 barcode in a picture, upright or turned sideways. The enlarged barcode on a phone is sideways. */
export function readBarcode({ data, width, height }: Pick<ImageData, "data" | "width" | "height">): string | null {
  const upright = new Uint8ClampedArray(width * height);
  const turned = new Uint8ClampedArray(width * height);
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i += 4) {
      const gray = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
      upright[y * width + x] = gray;
      turned[x * height + y] = gray;
    }
  for (const [gray, w, h] of [[upright, width, height], [turned, height, width]] as const) {
    try {
      return reader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(gray, w, h))), hints).getText();
    } catch { /* not found this way */ }
  }
  return null;
}
