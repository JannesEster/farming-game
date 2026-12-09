import { CONFIG } from "../sim/config";

export type ScreenRect = { x: number; y: number; right: number; bottom: number };

/**
 * Camp names stay drawn at every zoom. Zoom used to hide them once the camera
 * came in past campLabelMaxZoom. That cutoff is gone.
 */
export function campNamesShown(zoom: number): boolean {
  return Number.isFinite(zoom);
}

/** World scale that keeps the "N head" line about one font-size tall on screen. */
export function herdLabelWorldScale(zoom: number): number {
  const safe = Number.isFinite(zoom) && zoom > 0 ? zoom : 0.002;
  return 1 / Math.max(safe, 0.002);
}

/**
 * Where a camp name is drawn.
 * On-screen homes stay put. The camp under the camera is pinned into the view
 * when its home is off-screen, so the camp is still named when its fence is
 * outside the frame. Other off-screen camps stay hidden.
 */
export function campLabelAnchor(
  home: { x: number; y: number },
  view: ScreenRect,
  options: { namesOn: boolean; campCoversCenter: boolean; margin: number },
): { x: number; y: number } | null {
  if (!options.namesOn) return null;
  if (!Number.isFinite(home.x) || !Number.isFinite(home.y)) return null;
  const width = view.right - view.x;
  const height = view.bottom - view.y;
  if (!(width > 0) || !(height > 0)) return null;
  const margin = Math.max(0, Math.min(options.margin, width / 2 - 1, height / 2 - 1));
  const inside =
    home.x >= view.x + margin &&
    home.x <= view.right - margin &&
    home.y >= view.y + margin &&
    home.y <= view.bottom - margin;
  if (inside) return { x: home.x, y: home.y };
  if (!options.campCoversCenter) return null;
  return {
    x: Math.min(view.right - margin, Math.max(view.x + margin, home.x)),
    y: Math.min(view.bottom - margin, Math.max(view.y + margin, home.y)),
  };
}

/** Which road stroke to use. The farm map already paints its own line on the camp layer. */
export function roadStrokeMode(zoom: number, farmMap: boolean): "two-track" | "centerline" | "camp-map" {
  const safe = Number.isFinite(zoom) ? zoom : 0;
  if (safe >= CONFIG.view.twoTrackMinZoom) return "two-track";
  if (farmMap) return "camp-map";
  return "centerline";
}

/**
 * Close views draw fence wires as separate graphics. Gate sprites are skipped
 * once the opening is only a few pixels, and those views still need a gate bar.
 */
export function closeViewNeedsGateTicks(closeFence: boolean, paintedFence: boolean, gateSprites: boolean): boolean {
  return closeFence && paintedFence && !gateSprites;
}
