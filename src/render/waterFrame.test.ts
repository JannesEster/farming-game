import { describe, expect, it } from "vitest";
import { frameWaterCheck } from "./waterFrame";

describe("water round camera", () => {
  it("keeps the farmer readable and the trough in the same view on a short walk", () => {
    const framed = frameWaterCheck({
      farmerX: 0,
      farmerY: 0,
      troughX: 160,
      troughY: 40,
      viewW: 390,
      viewH: 520,
      farmerWorldPx: 37,
      minFarmerScreenPx: 48,
      marginPx: 28,
      minZoom: 0.05,
      maxZoom: 1.5,
    });
    expect(framed.farmerScreenPx).toBeGreaterThanOrEqual(48);
    expect(framed.bothInView).toBe(true);
    expect(framed.zoom).toBeLessThanOrEqual(1.5);
  });

  it("keeps the top of a windmill in the phone view with the trough", () => {
    const framed = frameWaterCheck({
      farmerX: 100,
      farmerY: 220,
      troughX: 150,
      troughY: 240,
      also: [
        { x: 40, y: 200 },
        { x: 40, y: 200 - 182 },
      ],
      viewW: 390,
      viewH: 520,
      farmerWorldPx: 37,
      minFarmerScreenPx: 48,
      marginPx: 28,
      minZoom: 0.05,
      maxZoom: 2,
    });
    expect(framed.bothInView).toBe(true);
    expect(framed.gearInView).toBe(true);
    expect(framed.farmerScreenPx).toBeGreaterThanOrEqual(48);
  });

  it("does not shrink the farmer to fit a walk that crosses the farm", () => {
    const framed = frameWaterCheck({
      farmerX: 0,
      farmerY: 0,
      troughX: 8000,
      troughY: 2000,
      viewW: 1280,
      viewH: 800,
      farmerWorldPx: 37,
      minFarmerScreenPx: 48,
      marginPx: 28,
      minZoom: 0.02,
      maxZoom: 1.5,
    });
    expect(framed.farmerScreenPx).toBeGreaterThanOrEqual(48);
  });
});
