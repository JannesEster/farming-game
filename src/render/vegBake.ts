import type Phaser from "phaser";
import { CONFIG } from "../sim/config";
import { BUSH_SPACING_M, TREE_SPACING_M } from "../sim/vegetation";
import { tileCenter, type IsoLayout } from "./iso";
import { vegetationPose } from "./v2Art";
import { PIXELS_PER_METRE } from "./worldScale";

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
 * On-screen size of one far speck. It stays at the configured floor, and it
 * stays under half the gap to the next plant so the dots do not join up.
 */
export function plantSpeckScreenPx(kind: "tree" | "bush", zoom: number): number {
  const floor = kind === "tree" ? CONFIG.view.minTreeScreenPx : CONFIG.view.minBushScreenPx;
  const spacingM = kind === "tree" ? TREE_SPACING_M : BUSH_SPACING_M;
  const gap = spacingM * PIXELS_PER_METRE * Math.max(zoom, 0.0004);
  return Math.min(Math.max(floor, 2), Math.max(2, gap * 0.45));
}

/**
 * Paint every plant with its real sprite. Once that sprite would be under the
 * screen floor, a dark speck of that floor stands in so the plant still reads.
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
  _ink: Map<string, string>,
  zoom = 1,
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
    const screenH = source.height * pose.scale * Math.max(zoom, 0.0004);
    const floor = plant.kind === "tree" ? CONFIG.view.minTreeScreenPx : CONFIG.view.minBushScreenPx;
    if (dw >= 6 && dh >= 6 && screenH >= floor) {
      ctx.drawImage(source, px - dw * pose.originX, py - dh * pose.originY, dw, dh);
      imageStamps += 1;
    } else {
      const screen = plantSpeckScreenPx(plant.kind, zoom);
      const side = Math.max(2, (screen / Math.max(zoom, 0.0004)) * texScale);
      ctx.fillStyle = plant.kind === "tree" ? "#0c1408" : "#6d6244";
      ctx.fillRect(px - side / 2, py - side * 0.8, side, side * 0.85);
      inkStamps += 1;
    }
    drew += 1;
  }
  ctx.globalAlpha = 1;
  return { drew, imageStamps, inkStamps };
}
