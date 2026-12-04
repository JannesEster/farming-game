import { CONFIG, type GameConfig } from "./config";
import type { CampState, TilePoint } from "./types";
import type { FarmWaterPoint } from "./storyTypes";

export type WaterInstallation = {
  /** Where the round walks, off the fence line. */
  trough: TilePoint;
  /** Windmill or solar pump beside the trough. Null when this point has no pump. */
  pump: TilePoint | null;
  pumpKind: "windmill" | "solar" | null;
  /** A reservoir or tank, only when the water point already has one. */
  reservoir: TilePoint | null;
};

function towardCamp(point: FarmWaterPoint, camps: CampState[]): { x: number; y: number } {
  const origin = point.trough;
  let aimX = origin.x;
  let aimY = origin.y + 1;
  let best = Number.POSITIVE_INFINITY;
  for (const camp of camps) {
    if (!point.servedCampIds.includes(camp.id)) continue;
    const dx = camp.anchor.x - origin.x;
    const dy = camp.anchor.y - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1 && dist < best) {
      best = dist;
      aimX = camp.anchor.x;
      aimY = camp.anchor.y;
    }
  }
  const dx = aimX - origin.x;
  const dy = aimY - origin.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/**
 * The trough the water round walks to, plus the pump and reservoir
 * this water point already has. The trough is stepped off the fence
 * so it does not sit on the wire.
 */
export function waterInstallation(
  point: FarmWaterPoint,
  camps: CampState[],
  config: GameConfig = CONFIG,
): WaterInstallation {
  const stand = Math.max(4, config.play.waterStandOffM);
  const gap = Math.max(4, config.play.waterPumpSpacingM);
  const dir = towardCamp(point, camps);
  const sideX = -dir.y;
  const sideY = dir.x;
  const trough = {
    x: point.trough.x + dir.x * stand,
    y: point.trough.y + dir.y * stand,
  };
  const pump = {
    x: trough.x + sideX * gap,
    y: trough.y + sideY * gap,
  };
  const reservoir = point.reservoir
    ? {
        x: trough.x - sideX * gap,
        y: trough.y - sideY * (gap * 0.6),
      }
    : null;
  return {
    trough,
    pump,
    pumpKind: point.pump,
    reservoir,
  };
}
