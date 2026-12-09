import { describe, expect, it } from "vitest";
import { generateFarmOffers } from "../picker/generateOffers";
import { generateFarm } from "./generate";
import { countWorkerHouses, revealWorkerHouses, yardWorkerHouseLine } from "./housing";
import { migrateState } from "./stateMigrate";
import type { Feature } from "./types";

function buryLikeTheShippedFarm(features: Feature[], house: Feature): void {
  const cottages = features.filter((feature) => feature.kind === "worker_house");
  cottages[0].x = house.x + 14;
  cottages[0].y = house.y - 6;
  cottages[1].x = house.x + 12;
  cottages[1].y = house.y + 10;
}

describe("worker houses from the buy card", () => {
  it("names two houses and puts both on open ground beside the homestead", () => {
    const offer = generateFarmOffers(88001).find((card) => card.playable);
    if (!offer) throw new Error("expected a playable farm");
    const state = offer.previewState;
    const houses = countWorkerHouses(state);
    expect(houses).toBe(2);
    expect(yardWorkerHouseLine(houses)).toBe("House, kraal, 2 worker houses");
    revealWorkerHouses(state);
    const main = state.features.find((feature) => feature.kind === "house");
    const windmill = state.features.find((feature) => feature.kind === "windmill");
    const cottages = state.features.filter((feature) => feature.kind === "worker_house");
    expect(main).toBeTruthy();
    expect(windmill).toBeTruthy();
    expect(cottages).toHaveLength(2);
    for (const cottage of cottages) {
      expect(Math.hypot(cottage.x - main!.x, cottage.y - main!.y)).toBeGreaterThan(48);
      expect(Math.hypot(cottage.x - windmill!.x, cottage.y - windmill!.y)).toBeGreaterThan(16);
    }
    expect(Math.hypot(cottages[0].x - cottages[1].x, cottages[0].y - cottages[1].y)).toBeGreaterThan(22);
  });

  it("moves houses that an old save left under the windmill, and keeps them after reload", () => {
    const state = generateFarm(3300);
    const main = state.features.find((feature) => feature.kind === "house");
    if (!main) throw new Error("expected a farmhouse");
    buryLikeTheShippedFarm(state.features, main);
    const moved = revealWorkerHouses(state);
    expect(moved).toBe(2);
    const placed = state.features
      .filter((feature) => feature.kind === "worker_house")
      .map((feature) => ({ x: feature.x, y: feature.y }));
    const saved = JSON.parse(JSON.stringify(state)) as typeof state;
    const loaded = migrateState(saved);
    const again = loaded.features
      .filter((feature) => feature.kind === "worker_house")
      .map((feature) => ({ x: feature.x, y: feature.y }));
    expect(again).toEqual(placed);
    expect(revealWorkerHouses(loaded)).toBe(0);
  });
});
