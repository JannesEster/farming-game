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

const EXTRA_COTTAGE_OFFSETS = [
  { dx: 28, dy: -8 },
  { dx: 30, dy: 14 },
  { dx: 46, dy: -6 },
  { dx: 44, dy: 16 },
];

export function nextWorkerHouseTile(state: GameState): TilePoint | null {
  const legacy = STEP3A.workerHouseBuildTile;
  const legacyFree = !state.features.some(
    (feature) => feature.kind === "worker_house" && feature.x === legacy.x && feature.y === legacy.y,
  );
  if (legacyFree && !usesMetre(state)) return { ...legacy };
  const main = state.features.find((feature) => feature.kind === "house");
  const origin = main ?? { x: legacy.x, y: legacy.y };
  for (const offset of EXTRA_COTTAGE_OFFSETS) {
    const tile = { x: origin.x + offset.dx, y: origin.y + offset.dy };
    const taken = state.features.some(
      (feature) => feature.kind !== "track" && Math.hypot(feature.x - tile.x, feature.y - tile.y) < 4,
    );
    if (!taken) return tile;
  }
  if (legacyFree) return { ...legacy };
  return null;
}

function usesMetre(state: GameState): boolean {
  return state.camps.some((camp) => camp.rect);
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
