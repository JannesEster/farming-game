import type Phaser from "phaser";
import { tileCenter, type IsoLayout } from "./iso";
import { vegetationPose } from "./v2Art";

export type BakePlant = { x: number; y: number; scale: number; kind: "tree" | "bush" };

export type VegBakeStats = {
  drew: number;
  imageStamps: number;
  inkStamps: number;
};

type Paintable = HTMLImageElement | HTMLCanvasElement;

function sourceOf(image: HTMLImageElement | HTMLCanvasElement | Phaser.GameObjects.RenderTexture): Paintable | null {
  if (image instanceof HTMLImageElement || image instanceof HTMLCanvasElement) return image;
  return null;
}

/** Average of the opaque pixels, so a one-texel stamp keeps that sprite's colour. */
export function spriteInk(
  key: string,
  source: Paintable,
  width: number,
  height: number,
  cache: Map<string, string>,
): string {
  const cached = cache.get(key);
  if (cached) return cached;
  const sample = document.createElement("canvas");
  sample.width = 8;
  sample.height = 8;
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  let css = "rgba(61,74,40,1)";
  if (ctx && width > 0 && height > 0) {
    ctx.drawImage(source, 0, 0, width, height, 0, 0, 8, 8);
    const data = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 24) continue;
      r += data[i] * alpha;
      g += data[i + 1] * alpha;
      b += data[i + 2] * alpha;
      a += alpha;
    }
    if (a > 0) css = `rgba(${Math.round(r / a)},${Math.round(g / a)},${Math.round(b / a)},1)`;
  }
  cache.set(key, css);
  return css;
}

/**
 * Paint every plant with its real sprite. Under two texture pixels, a 2px
 * stamp of that sprite's own colour stands in so the plant is still there.
 */
export function paintVegBake(
  ctx: CanvasRenderingContext2D,
  textures: Phaser.Textures.TextureManager,
  plants: readonly BakePlant[],
  layout: IsoLayout,
  tileW: number,
  tileH: number,
  minWX: number,
  minWY: number,
  texScale: number,
  ink: Map<string, string>,
): VegBakeStats {
  const ordered = plants.slice().sort((a, b) => a.y - b.y);
  let drew = 0;
  let imageStamps = 0;
  let inkStamps = 0;
  ctx.globalAlpha = 1;
  for (const plant of ordered) {
    const pose = vegetationPose(plant.kind, plant.x, plant.y, plant.scale);
    if (!pose || !textures.exists(pose.key)) continue;
    const source = sourceOf(textures.get(pose.key).getSourceImage());
    const at = tileCenter(plant.x, plant.y, layout, tileW, tileH);
    const px = (at.x - minWX) * texScale;
    const py = (at.y - minWY) * texScale;
    if (!source) continue;
    const dw = source.width * pose.scale * texScale;
    const dh = source.height * pose.scale * texScale;
    if (dw >= 6 && dh >= 6) {
      ctx.drawImage(source, px - dw * pose.originX, py - dh * pose.originY, dw, dh);
      imageStamps += 1;
    } else {
      const color = spriteInk(pose.key, source, source.width, source.height, ink);
      ctx.fillStyle = color;
      ctx.fillRect(px - 1, py - 2, 2, 2);
      inkStamps += 1;
    }
    drew += 1;
  }
  ctx.globalAlpha = 1;
  return { drew, imageStamps, inkStamps };
}
