import fs from "node:fs/promises";
import path from "node:path";

let cachedFontBuffer: ArrayBuffer | null = null;

async function loadOgFont(): Promise<ArrayBuffer> {
  if (cachedFontBuffer) return cachedFontBuffer;
  const fullPath = path.join(
    process.cwd(),
    "src",
    "assets",
    "fonts",
    "LXGWWenKai-Regular.ttf"
  );
  const buffer = await fs.readFile(fullPath);
  const arrayBuffer = new ArrayBuffer(buffer.length);
  new Uint8Array(arrayBuffer).set(buffer);
  cachedFontBuffer = arrayBuffer;
  return arrayBuffer;
}

async function loadGoogleFonts(
  _text?: string
): Promise<
  Array<{ name: string; data: ArrayBuffer; weight: number; style: string }>
> {
  const data = await loadOgFont();

  return [
    { name: "LXGW WenKai", data, weight: 400, style: "normal" },
    { name: "LXGW WenKai", data, weight: 700, style: "normal" },
    { name: "LXGW WenKai Mono", data, weight: 400, style: "normal" },
    { name: "LXGW WenKai Mono", data, weight: 700, style: "normal" },
  ];
}

export default loadGoogleFonts;
