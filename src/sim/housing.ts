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
 * Two rows west of the farmhouse, clear of the pump, the tanks and the track
 * (the track runs east of the house). 26 m between doors, so 3 to 6 cottages
 * read as separate buildings at close and mid zoom.
 */
export const WORKER_HOUSE_PLOTS = [
  { dx: -58, dy: -24 },
  { dx: -84, dy: -24 },
  { dx: -110, dy: -24 },
  { dx: -58, dy: 10 },
  { dx: -84, dy: 10 },
  { dx: -110, dy: 10 },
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
  "track",
]);

/** Closer than this, a cottage sits inside the farmhouse picture. */
const FARMHOUSE_CLEAR_M = 48;
/** Closer than this, two cottages read as one building. */
const COTTAGE_GAP_M = 22;
/** Closer than this, a cottage is hidden under a pump, tank or shed. */
const YARD_CLEAR_M = 16;
/** Closer than this, a cottage sits on the two-track. */
const TRACK_CLEAR_M = 12;

function usesMetre(state: GameState): boolean {
  return state.camps.some((camp) => camp.rect);
}

function cottageCrowded(state: GameState, x: number, y: number, self: Feature | null): boolean {
  for (const feature of state.features) {
    if (feature === self) continue;
    if (!YARD_BLOCK_KINDS.has(feature.kind)) continue;
    let limit = YARD_CLEAR_M;
    if (feature.kind === "house") limit = FARMHOUSE_CLEAR_M;
    else if (feature.kind === "worker_house") limit = COTTAGE_GAP_M;
    else if (feature.kind === "track") limit = TRACK_CLEAR_M;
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
