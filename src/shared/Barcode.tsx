import JsBarcode from "jsbarcode";
import { useMemo } from "react";

/** A Code 128 barcode with the 10-bar blank margin that scanners need on both sides. Always black on white, also in dark. */
export function Barcode({ value, height = 86, vertical }: { value: string; height?: number; vertical?: boolean }) {
  const { path, width } = useMemo(() => {
    const out: { encodings?: { data: string }[] } = {};
    JsBarcode(out, value, { format: "CODE128" });
    const bits = out.encodings!.map((e) => e.data).join("");
    const bars = [...bits.matchAll(/1+/g)].map((m) => `M${m.index + 10} 0h${m[0].length}v1h-${m[0].length}z`).join("");
    return { path: bars, width: bits.length + 20 };
  }, [value]);
  return (
    <svg className={`barcode ${vertical ? "vertical" : ""}`} viewBox={vertical ? `0 0 1 ${width}` : `0 0 ${width} 1`} preserveAspectRatio="none" height={vertical ? undefined : height} shapeRendering="crispEdges" role="img" aria-label={`Barcode for student ID ${value}`}>
      <g transform={vertical ? "matrix(0 1 1 0 0 0)" : undefined}><rect width={width} height="1" fill="white" /><path d={path} fill="black" /></g>
    </svg>
  );
}
