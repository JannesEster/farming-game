export type WaterFrame = {
  zoom: number;
  centerX: number;
  centerY: number;
  /** Farmer height in screen pixels at this zoom. */
  farmerScreenPx: number;
  /** Both the farmer and the trough sit inside the clear view. */
  bothInView: boolean;
  /** Pump, reservoir, and the top of a tall mill sit inside the clear view. */
  gearInView: boolean;
};

/**
 * Camera for a water check.
 * The farmer stays large enough to read, and the trough stays in frame when the walk is short.
 */
export function frameWaterCheck(input: {
  farmerX: number;
  farmerY: number;
  troughX: number;
  troughY: number;
  /** Other gear that should stay in frame with the trough, such as the pump. */
  also?: { x: number; y: number }[];
  viewW: number;
  viewH: number;
  farmerWorldPx: number;
  minFarmerScreenPx: number;
  marginPx: number;
  minZoom: number;
  maxZoom: number;
}): WaterFrame {
  const farmerWorld = Math.max(1, input.farmerWorldPx);
  const minFarmer = Math.max(8, input.minFarmerScreenPx);
  const viewW = Math.max(1, input.viewW);
  const viewH = Math.max(1, input.viewH);
  const margin = Math.max(0, input.marginPx);
  const usableW = Math.max(1, viewW - margin * 2);
  const usableH = Math.max(1, viewH - margin * 2);
  const points = [
    { x: input.farmerX, y: input.farmerY },
    { x: input.troughX, y: input.troughY },
    ...(input.also ?? []),
  ];
  let minX = points[0]!.x;
  let maxX = points[0]!.x;
  let minY = points[0]!.y;
  let maxY = points[0]!.y;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  minX -= farmerWorld;
  maxX += farmerWorld;
  minY -= farmerWorld;
  maxY += farmerWorld;
  const spanX = Math.max(farmerWorld, maxX - minX);
  const spanY = Math.max(farmerWorld, maxY - minY);
  const zoomFit = Math.min(usableW / spanX, usableH / spanY);
  const zoomFarmer = minFarmer / farmerWorld;
  const zoomComfort = (minFarmer * 1.35) / farmerWorld;
  let zoom = Math.min(zoomFit, zoomComfort);
  if (zoom < zoomFarmer) zoom = zoomFarmer;
  zoom = Math.max(input.minZoom, Math.min(input.maxZoom, zoom));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const halfW = viewW / (2 * zoom);
  const halfH = viewH / (2 * zoom);
  const inside = (x: number, y: number): boolean =>
    Math.abs(x - centerX) <= halfW - margin / zoom && Math.abs(y - centerY) <= halfH - margin / zoom;
  const bothInView = inside(input.farmerX, input.farmerY) && inside(input.troughX, input.troughY);
  const gearInView = (input.also ?? []).every((point) => inside(point.x, point.y));
  return {
    zoom,
    centerX,
    centerY,
    farmerScreenPx: farmerWorld * zoom,
    bothInView,
    gearInView,
  };
}
