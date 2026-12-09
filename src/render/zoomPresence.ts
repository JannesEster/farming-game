import { CONFIG } from "../sim/config";
import { bushFileAt, treeFileAt, treeLodMode, type TreeLodMode } from "./treeLod";

/**
 * What the camera is allowed to do to a world object.
 * The same record at every zoom. A bake of the real sprite is still the sprite.
 * A fence stroke is the wire, not a stand-in colour.
 */
export const WORLD_DRAW_KINDS = [
  "tree",
  "bush",
  "fence",
  "gate",
  "trough",
  "windmill",
  "building",
  "road",
  "campLabel",
  "cattle",
  "horse",
  "worker",
  "ring",
  "marker",
  "ground",
] as const;

export type WorldDrawKind = (typeof WORLD_DRAW_KINDS)[number];

export type WorldDrawState = {
  visible: true;
  alpha: number;
  /** none: the object's own art or a bake of it. Never a flat substitute. */
  standIn: "none";
};

/** Closest zoom, the named mid steps, and the verified furthest zoom. */
export function zoomSweep(): number[] {
  const min = CONFIG.view.verifiedRenderMinZoom;
  const max = CONFIG.view.maxTilePx / CONFIG.view.tileWidth;
  const steps = [max, 0.75, 0.35, 0.19, 0.08, min];
  const kept = steps.filter((zoom) => zoom >= min - 1e-6 && zoom <= max + 1e-6);
  return [...new Set(kept.map((zoom) => Number(zoom.toFixed(4))))];
}

/** Zoom does not hide, fade, or replace any of these. */
export function worldDrawState(kind: WorldDrawKind, zoom: number): WorldDrawState {
  if (!WORLD_DRAW_KINDS.includes(kind)) {
    return { visible: true, alpha: 1, standIn: "none" };
  }
  if (!Number.isFinite(zoom)) return { visible: true, alpha: 1, standIn: "none" };
  return { visible: true, alpha: 1, standIn: "none" };
}

export type PlantDrawState = WorldDrawState & {
  file: string;
  x: number;
  y: number;
  scale: number;
};

/** One plant, same file and full alpha at every zoom. */
export function plantDrawState(
  kind: "tree" | "bush",
  x: number,
  y: number,
  scale: number,
  zoom: number,
): PlantDrawState {
  const base = worldDrawState(kind, zoom);
  const jitter = Number.isFinite(scale) && scale > 0 ? scale : 1;
  return {
    ...base,
    file: kind === "tree" ? treeFileAt(x, y) : bushFileAt(x, y),
    x,
    y,
    scale: jitter,
  };
}

/** Live sprites or a bake of those sprites. The choice follows the count, not the zoom. */
export function vegetationMode(zoom: number, count: number): TreeLodMode {
  return treeLodMode(zoom, count);
}

/**
 * World scale that keeps `framePx` at least `minScreenPx` tall.
 * The sprite is unchanged when it is already that tall.
 */
export function scaleForMinScreen(naturalScale: number, framePx: number, zoom: number, minScreenPx: number): number {
  const natural = Number.isFinite(naturalScale) && naturalScale > 0 ? naturalScale : 1;
  const frame = Math.max(1, framePx);
  const z = Math.max(Number.isFinite(zoom) && zoom > 0 ? zoom : 0.0004, 0.0004);
  const screen = natural * frame * z;
  if (!(minScreenPx > 0) || screen >= minScreenPx) return natural;
  return minScreenPx / (frame * z);
}
