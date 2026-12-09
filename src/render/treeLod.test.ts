import { describe, expect, it } from "vitest";
import { generateFarm } from "../sim/generate";
import { bushesInRect, treesInRect } from "../sim/vegetation";
import { PIXELS_PER_METRE } from "./worldScale";
import {
  TREE_SPRITE_BUDGET,
  bushCanopyMarks,
  canopyDrawn,
  canopyWidthPx,
  treeCanopyMarks,
  treeFileAt,
  treeLodMode,
  treeSpeciesAt,
} from "./treeLod";
import { plantDrawState, zoomSweep } from "./zoomPresence";

describe("tree art stays the same sprite at every zoom", () => {
  const state = generateFarm(3300);
  const sample = treesInRect(state, 1800, 1800, 2400, 2400);
  const zooms = zoomSweep();

  it("keeps every tree's file, place, and full alpha across the zoom sweep", () => {
    expect(sample.length).toBeGreaterThan(40);
    expect(zooms.length).toBeGreaterThan(3);
    const first = sample.map((tree) => plantDrawState("tree", tree.x, tree.y, tree.scale, zooms[0]));
    for (const zoom of zooms) {
      const marks = sample.map((tree) => plantDrawState("tree", tree.x, tree.y, tree.scale, zoom));
      expect(marks, `zoom ${zoom}`).toEqual(first);
      for (const mark of marks) {
        expect(mark.visible).toBe(true);
        expect(mark.alpha).toBe(1);
        expect(mark.standIn).toBe("none");
        expect(mark.file).toBe(treeFileAt(mark.x, mark.y));
      }
    }
  });

  it("does not let zoom pick sprites versus the bake", () => {
    for (const zoom of zooms) {
      expect(treeLodMode(zoom, 20)).toBe("sprites");
      expect(treeLodMode(zoom, TREE_SPRITE_BUDGET)).toBe("sprites");
      expect(treeLodMode(zoom, TREE_SPRITE_BUDGET + 1)).toBe("baked");
    }
  });

  it("keeps crown size in world pixels, so zoom only changes the on-screen size", () => {
    const wide = canopyWidthPx("large", 1, zooms[0]);
    const far = canopyWidthPx("large", 1, zooms[zooms.length - 1]);
    expect(wide).toBe(far);
    expect(wide).toBeGreaterThan(0);
    expect(canopyWidthPx("large", 1, 0.2)).toBeGreaterThan(canopyWidthPx("small", 1, 0.2));
    expect(canopyDrawn("bushSparse", 0.8, 0.003)).toBe(true);
    const marks = treeCanopyMarks(sample, 0.01);
    expect(marks).toHaveLength(sample.length);
    expect(marks.every((mark) => mark.alpha === 1 && mark.width > 0 && !mark.speck)).toBe(true);
    const bushes = bushesInRect(state, 1800, 1800, 2400, 2400);
    const bushMarks = bushCanopyMarks(bushes, 0.003);
    expect(bushMarks).toHaveLength(bushes.length);
    expect(bushMarks.every((mark) => mark.alpha === 1 && mark.width > 0)).toBe(true);
  });

  it("uses the same species the close-zoom sprite would pick", () => {
    for (const tree of sample.slice(0, 24)) {
      const file = treeFileAt(tree.x, tree.y);
      const species = treeSpeciesAt(tree.x, tree.y);
      if (file.includes("large")) expect(species).toBe("large");
      else if (file.includes("shepherd")) expect(species).toBe("shepherd");
      else expect(species).toBe("small");
    }
    expect(canopyWidthPx("large", 1, 1)).toBeCloseTo(12 * 0.62 * PIXELS_PER_METRE, 4);
  });
});
