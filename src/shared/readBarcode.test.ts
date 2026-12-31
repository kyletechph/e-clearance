import JsBarcode from "jsbarcode";
import { expect, it } from "vitest";
import { STUDENTS } from "../data/sampleData";
import { readBarcode } from "./readBarcode";

/** Draws a barcode with noise, and dark stripes beside it like text or a phone's edge. */
function picture(id: string, { unit = 2.4, turn = 0, clutter = true } = {}) {
  const out: { encodings?: { data: string }[] } = {};
  JsBarcode(out, id, { format: "CODE128" });
  const bits = out.encodings!.map((e) => e.data).join("");
  const w = 720, h = 720, start = (w - bits.length * unit) / 2;
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [a, b] = [[x, y], [y, x], [w - 1 - x, y], [y, w - 1 - x]][turn];
      const at = Math.floor((a + 0.5 - start) / unit), quiet = at >= -10 && at < bits.length + 10;
      seed = (seed * 16807) % 2147483647;
      let v = 225;
      if (b > 250 && b < 470 && quiet) v = bits[at] === "1" ? 35 : 225;
      else if (clutter && !quiet) v = Math.floor(a / 5) % 3 ? 90 : 215;
      data.fill(v + (seed % 21) - 10, (y * w + x) * 4, (y * w + x) * 4 + 3);
    }
  return { data, width: w, height: h } as ImageData;
}

it("reads every sample ID, in all four directions, with clutter around it", () => {
  for (const { id } of STUDENTS) for (const turn of [0, 1, 2, 3]) expect(readBarcode(picture(id, { turn })), `${id} turn ${turn}`).toBe(id);
});
it("reads small and large barcodes", () => {
  for (const unit of [1.7, 2, 3.1]) expect(readBarcode(picture("2025-9142-1", { unit }))).toBe("2025-9142-1");
});
it("finds nothing when there is no barcode", () => {
  const blank = picture("2025-9142-1", { unit: 0.01 });
  expect(readBarcode(blank)).toBeNull();
});
