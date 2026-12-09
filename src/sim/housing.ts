import { CONFIG, type GameConfig } from "./config";
import { STEP3A } from "./step3aConfig";
import type { Feature, GameState, TilePoint } from "./types";

export function workerHouseFeatures(state: GameState): Feature[] {
  return state.features.filter((f) => f.kind === "worker_house");
}

export function countWorkerHouses(state: GameState): number {
  return workerHouseFeatures(state).length;
}

export function yardWorkerHouseLine(count: number, lang: "en" | "af" = "en"): string {
  const n = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
  if (lang === "af") {
    if (n === 1) return "Huis, kraal, 1 werkershuis";
    return `Huis, kraal, ${n} werkershuise`;
  }
  if (n === 1) return "House, kraal, 1 worker house";
  return `House, kraal, ${n} worker houses`;
}

export function countHousedWorkers(state: GameState): number {
  const story = state.story;
  if (!story) return 0;
  if (story.crew) return story.crew.length;
  return story.farmhand.hired ? 1 : 0;
}

export function freeWorkerHouseSlots(state: GameState): number {
  return Math.max(0, countWorkerHouses(state) - countHousedWorkers(state));
}

export function mainHouseTile(state: GameState): TilePoint {
  const house = state.features.find((f) => f.kind === "house");
  if (house) return { x: house.x, y: house.y };
  return {
    x: CONFIG.map.yard.house.x + 11,
    y: CONFIG.map.yard.house.y + 11,
  };
}

export function workerHouseForFarmhand(state: GameState): TilePoint | null {
  const houses = workerHouseFeatures(state);
  if (houses.length === 0) return null;
  return workerHouseDoorTile(state, houses[0]);
}

/** Where a hired hand stands before a job: the cottage door, or the farmhouse. */
export function workerStandTile(state: GameState): TilePoint {
  return workerHouseForFarmhand(state) ?? mainHouseTile(state);
}

/** Tile just outside the cottage door, facing the main homestead yard. */
export function workerHouseDoorTile(state: GameState, house: Feature): TilePoint {
  const main = state.features.find((f) => f.kind === "house");
  if (!main) return { x: house.x, y: house.y + 1 };
  const dx = main.x - house.x;
  const dy = main.y - house.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: house.x + Math.round((dx / len) * 0.85),
    y: house.y + Math.round((dy / len) * 0.85),
  };
}

/**
 * Open plots beside the homestead, in metres from the farmhouse.
 * The first two are the houses that come with the farm. They sit off the
 * windmill and the tanks. The old spots (14 m east, and 12 m east) were
 * under those sprites, so the buy card's two houses did not read on the map.
 */
export const WORKER_HOUSE_PLOTS = [
  { dx: -28, dy: 18 },
  { dx: -10, dy: 28 },
  { dx: -36, dy: -6 },
  { dx: 24, dy: 30 },
  { dx: -22, dy: -20 },
  { dx: 12, dy: 40 },
] as const;

const YARD_BLOCK_KINDS = new Set([
  "house",
  "shed",
  "windmill",
  "reservoir",
  "worker_house",
  "kraal",
  "solar_pump",
  "trough",
  "lick_feeder",
  "loading_ramp",
  "crush",
  "race",
  "handling_roof",
  "holding_pen",
]);

/** A cottage this close to the farmhouse is inside the house sprite. */
const FARMHOUSE_CLEAR_M = 16;
/** A cottage this close to another yard building is hidden under it. */
const YARD_CLEAR_M = 12;

function usesMetre(state: GameState): boolean {
  return state.camps.some((camp) => camp.rect);
}

function cottageCrowded(state: GameState, x: number, y: number, self: Feature | null): boolean {
  for (const feature of state.features) {
    if (feature === self) continue;
    if (!YARD_BLOCK_KINDS.has(feature.kind)) continue;
    const limit = feature.kind === "house" ? FARMHOUSE_CLEAR_M : YARD_CLEAR_M;
    if (Math.hypot(feature.x - x, feature.y - y) < limit) return true;
  }
  return false;
}

function plotTile(state: GameState, self: Feature | null): TilePoint | null {
  const main = state.features.find((feature) => feature.kind === "house");
  const legacy = STEP3A.workerHouseBuildTile;
  const origin = main ?? legacy;
  for (const plot of WORKER_HOUSE_PLOTS) {
    const tile = { x: Math.round(origin.x + plot.dx), y: Math.round(origin.y + plot.dy) };
    if (!cottageCrowded(state, tile.x, tile.y, self)) return tile;
  }
  return null;
}

export function nextWorkerHouseTile(state: GameState): TilePoint | null {
  const legacy = STEP3A.workerHouseBuildTile;
  if (!usesMetre(state)) {
    const legacyFree = !state.features.some(
      (feature) => feature.kind === "worker_house" && feature.x === legacy.x && feature.y === legacy.y,
    );
    if (legacyFree) return { ...legacy };
  }
  const tile = plotTile(state, null);
  if (tile) return tile;
  const legacyFree = !state.features.some(
    (feature) => feature.kind === "worker_house" && feature.x === legacy.x && feature.y === legacy.y,
  );
  return legacyFree ? { ...legacy } : null;
}

/**
 * Move cottages that sit under the windmill, the tanks, or the farmhouse
 * onto an open plot. Old saves keep the same houses, just where you can see them.
 * Returns how many moved.
 */
export function revealWorkerHouses(state: GameState): number {
  if (!usesMetre(state)) return 0;
  let moved = 0;
  for (const house of workerHouseFeatures(state)) {
    if (!cottageCrowded(state, house.x, house.y, house)) continue;
    const tile = plotTile(state, house);
    if (!tile) continue;
    house.x = tile.x;
    house.y = tile.y;
    moved += 1;
  }
  return moved;
}

export function buildWorkerHouse(state: GameState, _config: GameConfig = CONFIG): { ok: boolean; message: string } {
  if (countWorkerHouses(state) >= 6) return { ok: false, message: "The yard already has enough worker houses." };
  const tile = nextWorkerHouseTile(state);
  if (!tile) return { ok: false, message: "No open plot for another worker house." };
  if (state.cashNad < STEP3A.workerHouseBuildCostNad) {
    return { ok: false, message: `Need N$${STEP3A.workerHouseBuildCostNad.toLocaleString("en-NA")} to build.` };
  }
  state.cashNad -= STEP3A.workerHouseBuildCostNad;
  if (state.story) state.story.ledger.expenseNad += STEP3A.workerHouseBuildCostNad;
  state.features.push({ kind: "worker_house", x: tile.x, y: tile.y, scale: 1 });
  return { ok: true, message: "Worker house built. You can hire another hand when ready." };
}
