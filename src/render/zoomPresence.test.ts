import { describe, expect, it } from "vitest";
import { CONFIG } from "../sim/config";
import { generateFarm } from "../sim/generate";
import { bushesInRect, treesInRect } from "../sim/vegetation";
import { computeZoomLimits, fullMapZoom, maxOnScreenTileBudget, plantReadableMinZoom } from "./camera";
import { collectFenceSegments, farFenceStrokes } from "./fences";
import { isoLayout } from "./iso";
import { PIXELS_PER_METRE } from "./worldScale";
import { plantDrawState, scaleForMinScreen, worldDrawState, WORLD_DRAW_KINDS, zoomSweep } from "./zoomPresence";
import { plantSpeckScreenPx } from "./vegBake";

describe("nothing in the world changes visibility across a zoom sweep", () => {
  const zooms = zoomSweep();

  it("includes the closest zoom, the mid steps, and the verified furthest zoom", () => {
    expect(zooms[0]).toBeCloseTo(CONFIG.view.maxTilePx / CONFIG.view.tileWidth, 4);
    expect(zooms).toContain(0.75);
    expect(zooms).toContain(0.35);
    expect(zooms).toContain(0.19);
    expect(zooms).toContain(0.08);
    expect(zooms[zooms.length - 1]).toBe(CONFIG.view.verifiedRenderMinZoom);
  });

  it("keeps every world kind visible, at full alpha, with no stand-in", () => {
    for (const kind of WORLD_DRAW_KINDS) {
      const states = zooms.map((zoom) => worldDrawState(kind, zoom));
      expect(states.every((state) => state.visible && state.alpha === 1 && state.standIn === "none")).toBe(true);
      expect(new Set(states.map((state) => JSON.stringify(state))).size).toBe(1);
    }
  });

  it("keeps every tree and bush in a sample on the same file at every zoom", () => {
    const state = generateFarm(3300);
    const trees = treesInRect(state, 2200, 2200, 2800, 2800);
    const bushes = bushesInRect(state, 2200, 2200, 2800, 2800);
    expect(trees.length).toBeGreaterThan(10);
    expect(bushes.length).toBeGreaterThan(10);
    const treeFirst = trees.map((tree) => plantDrawState("tree", tree.x, tree.y, tree.scale, zooms[0]));
    const bushFirst = bushes.map((bush) => plantDrawState("bush", bush.x, bush.y, bush.scale, zooms[0]));
    for (const zoom of zooms) {
      expect(trees.map((tree) => plantDrawState("tree", tree.x, tree.y, tree.scale, zoom))).toEqual(treeFirst);
      expect(bushes.map((bush) => plantDrawState("bush", bush.x, bush.y, bush.scale, zoom))).toEqual(bushFirst);
    }
  });

  it("keeps every fence wire and every gate in the stroke list at every zoom", () => {
    const state = generateFarm(3300);
    const tileW = PIXELS_PER_METRE;
    const layout = isoLayout(state.width, state.height, tileW, tileW / 2, CONFIG.view.boundsPadPx);
    const segments = collectFenceSegments(state, layout, state.herd.campId, false);
    const gates = segments.filter((segment) => segment.gate).length;
    expect(segments.length).toBeGreaterThan(gates);
    const wires = zooms.map(
      (zoom) => farFenceStrokes(segments, zoom).filter((stroke) => stroke.role === "wire").length,
    );
    const ticks = zooms.map(
      (zoom) => farFenceStrokes(segments, zoom).filter((stroke) => stroke.role === "gate").length,
    );
    expect(new Set(wires).size).toBe(1);
    expect(wires[0]).toBeGreaterThan(0);
    expect(ticks.every((count) => count === gates)).toBe(true);
  });

  it("does not let the configured min zoom go below the verified render floor", () => {
    const state = generateFarm(3300);
    const tileW = PIXELS_PER_METRE;
    const layout = isoLayout(state.width, state.height, tileW, tileW / 2, CONFIG.view.boundsPadPx);
    for (const viewport of [
      { w: 390, h: 844 },
      { w: 1280, h: 800 },
    ]) {
      const limits = computeZoomLimits({
        layoutWidth: layout.width,
        layoutHeight: layout.height,
        mapWidth: state.width,
        mapHeight: state.height,
        viewportWidth: viewport.w,
        viewportHeight: viewport.h,
        tileWidth: CONFIG.view.tileWidth,
        tileHeight: CONFIG.view.tileHeight,
        fitMargin: CONFIG.view.fitMargin,
        maxTilePx: CONFIG.view.maxTilePx,
        maxOnScreenTiles: maxOnScreenTileBudget(viewport.w, viewport.h),
        terrainChunkTiles: CONFIG.view.terrainChunkTiles,
        campCount: state.camps.length,
      });
      const fitted = fullMapZoom(layout.width, layout.height, viewport.w, viewport.h, CONFIG.view.fitMargin);
      expect(fitted).toBeGreaterThanOrEqual(CONFIG.view.verifiedRenderMinZoom - 1e-9);
      expect(limits.minZoom).toBeGreaterThanOrEqual(CONFIG.view.verifiedRenderMinZoom);
      expect(limits.minZoom).toBeGreaterThanOrEqual(fitted - 1e-9);
      expect(limits.minZoom).toBeCloseTo(Math.max(fitted, CONFIG.view.verifiedRenderMinZoom), 4);
      expect(limits.maxZoom).toBeGreaterThan(limits.minZoom);
    }
  });

  it("keeps a far tree speck at least 2px and inside the gap to the next tree", () => {
    const zoom = plantReadableMinZoom();
    const speck = plantSpeckScreenPx("tree", zoom);
    const bush = plantSpeckScreenPx("bush", zoom);
    expect(speck).toBeGreaterThanOrEqual(2);
    expect(bush).toBeGreaterThanOrEqual(2);
    expect(speck).toBeLessThanOrEqual(CONFIG.view.minTreeScreenPx + 0.01);
  });

  it("only enlarges a sprite once it would be under the screen floor", () => {
    expect(scaleForMinScreen(0.4, 80, 1, 2)).toBeCloseTo(0.4, 5);
    expect(scaleForMinScreen(0.4, 80, 0.01, 2)).toBeCloseTo(2 / (80 * 0.01), 5);
  });
});
