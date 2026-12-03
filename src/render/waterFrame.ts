export type WaterFrame = {
  zoom: number;
  centerX: number;
  centerY: number;
  /** Farmer height in screen pixels at this zoom. */
  farmerScreenPx: number;
  /** Both the farmer and the trough sit inside the clear view. */
  bothInView: boolean;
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
  const dx = input.troughX - input.farmerX;
  const dy = input.troughY - input.farmerY;
  const spanX = Math.max(farmerWorld, Math.abs(dx) + farmerWorld);
  const spanY = Math.max(farmerWorld, Math.abs(dy) + farmerWorld);
  const zoomFit = Math.min(usableW / spanX, usableH / spanY);
  const zoomFarmer = minFarmer / farmerWorld;
  const zoomComfort = (minFarmer * 1.35) / farmerWorld;
  let zoom = Math.min(zoomFit, zoomComfort);
  if (zoom < zoomFarmer) zoom = zoomFarmer;
  zoom = Math.max(input.minZoom, Math.min(input.maxZoom, zoom));
  const centerX = (input.farmerX + input.troughX) / 2;
  const centerY = (input.farmerY + input.troughY) / 2;
  const halfW = viewW / (2 * zoom);
  const halfH = viewH / (2 * zoom);
  const inside = (x: number, y: number): boolean =>
    Math.abs(x - centerX) <= halfW - margin / zoom && Math.abs(y - centerY) <= halfH - margin / zoom;
  const bothInView = inside(input.farmerX, input.farmerY) && inside(input.troughX, input.troughY);
  return {
    zoom,
    centerX,
    centerY,
    farmerScreenPx: farmerWorld * zoom,
    bothInView,
  };
}
