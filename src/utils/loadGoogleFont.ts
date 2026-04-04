import fs from "node:fs/promises";
import path from "node:path";

async function loadLocalFont(
  fontPath: string
): Promise<ArrayBuffer> {
  // 在构建时，字体文件在 public 目录
  const fullPath = path.join(process.cwd(), "public", fontPath);
  
  try {
    const buffer = await fs.readFile(fullPath);
    const arrayBuffer = new ArrayBuffer(buffer.length);
    const view = new Uint8Array(arrayBuffer);
    view.set(buffer);
    return arrayBuffer;
  } catch (error) {
    throw new Error(`Failed to load local font: ${fontPath}. Error: ${error}`);
  }
}

async function loadGoogleFonts(
  text: string
): Promise<
  Array<{ name: string; data: ArrayBuffer; weight: number; style: string }>
> {
  // 配置本地字体
  const fontsConfig = [
    {
      name: "LXGW WenKai",
      path: "/fonts/LXGWWenKai-Regular.ttf",
      weight: 400,
      style: "normal",
    },
    {
      name: "LXGW WenKai",
      path: "/fonts/LXGWWenKai-Medium.ttf",
      weight: 700,
      style: "bold",
    },
    {
      name: "LXGW WenKai Mono",
      path: "/fonts/LXGWWenKaiMono-Regular.ttf",
      weight: 400,
      style: "normal",
    },
    {
      name: "LXGW WenKai Mono",
      path: "/fonts/LXGWWenKaiMono-Medium.ttf",
      weight: 700,
      style: "bold",
    },
  ];

  const fonts = await Promise.all(
    fontsConfig.map(async ({ name, path, weight, style }) => {
      const data = await loadLocalFont(path);
      return { name, data, weight, style };
    })
  );

  return fonts;
}

export default loadGoogleFonts;
