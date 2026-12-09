import { describe, expect, it } from "vitest";
import { CONFIG } from "../sim/config";
import {
  campLabelAnchor,
  campNamesShown,
  closeViewNeedsGateTicks,
  herdLabelWorldScale,
  roadStrokeMode,
} from "./zoomReadability";

describe("zoom readability", () => {
  const view = { x: 0, y: 0, right: 1000, bottom: 600 };

  it("keeps a camp name on from the closest zoom to the furthest", () => {
    expect(campNamesShown(0.22)).toBe(true);
    expect(campNamesShown(0.2)).toBe(true);
    expect(campNamesShown(CONFIG.view.campLabelMaxZoom - 0.01)).toBe(true);
    expect(campNamesShown(CONFIG.view.campLabelMaxZoom)).toBe(true);
    expect(campNamesShown(1.2)).toBe(true);
    expect(campNamesShown(CONFIG.view.verifiedRenderMinZoom)).toBe(true);
  });

  it("pins the camp under the camera when its home is off-screen, and leaves other camps off", () => {
    const home = { x: 2400, y: -800 };
    const pinned = campLabelAnchor(home, view, { namesOn: true, campCoversCenter: true, margin: 36 });
    expect(pinned).toEqual({ x: 964, y: 36 });
    expect(campLabelAnchor(home, view, { namesOn: true, campCoversCenter: false, margin: 36 })).toBeNull();
    expect(campLabelAnchor(home, view, { namesOn: false, campCoversCenter: true, margin: 36 })).toBeNull();
    expect(campLabelAnchor({ x: 400, y: 200 }, view, { namesOn: true, campCoversCenter: false, margin: 36 })).toEqual({
      x: 400,
      y: 200,
    });
  });

  it("holds the herd head-count at a readable screen size", () => {
    expect(herdLabelWorldScale(0.22) * 0.22).toBeCloseTo(1, 5);
    expect(herdLabelWorldScale(1)).toBe(1);
    expect(herdLabelWorldScale(0.01) * 0.01).toBeCloseTo(1, 5);
  });

  it("keeps a road stroke between the two-track zoom and the farm map", () => {
    expect(roadStrokeMode(0.22, false)).toBe("two-track");
    expect(roadStrokeMode(CONFIG.view.twoTrackMinZoom, false)).toBe("two-track");
    expect(roadStrokeMode(0.1, false)).toBe("centerline");
    expect(roadStrokeMode(0.012, true)).toBe("camp-map");
    expect(roadStrokeMode(0.05, false)).toBe("centerline");
    expect(roadStrokeMode(0.05, true)).toBe("camp-map");
  });

  it("draws gate bars on a close view once the gate sprite would be unreadably small", () => {
    expect(closeViewNeedsGateTicks(true, true, false)).toBe(true);
    expect(closeViewNeedsGateTicks(true, true, true)).toBe(false);
    expect(closeViewNeedsGateTicks(false, true, false)).toBe(false);
    expect(closeViewNeedsGateTicks(true, false, false)).toBe(false);
  });
});