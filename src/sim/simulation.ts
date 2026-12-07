import { CONFIG, type GameConfig } from "./config";
import { defaultRanchClock, ecologyScalePerGameDay, rollGameDayFromState } from "./clock";
import { defaultNotificationState } from "./notifications";
import { isSeasonStart, gameDaysInMonth, seasonOpenedOn } from "./calendar";
import { syncSeasonLick } from "./playerLoop";
import {
  createGameFromDefinition,
  isFarmDefinition,
  loadDefaultFarmDefinition,
} from "./farmDefinition";
import { generateFarm } from "./generate";
import { pointCampId, usesMetreCoords } from "./metreFarm";
import {
  dailyDemandKg,
  grazeStanding,
  growthKgPerHa,
  nextCondition,
  nextSoil,
  residualDmKgPerHa,
  tramplingLossKgPerHa,
} from "./pasture";
import { dailyRainMm, seasonRainFactorFromUnit } from "./rainfall";
import { applyRestAfterRain, ensureYearFeel, recordDayRain } from "./yearFeel";
import { rngFromState } from "./rng";
import { afterFeedDay } from "./story";
import { requestHerdMove, tryDispatchHerdQueue } from "./herding";
import { herdInTransit } from "./transit";
import { waterGrazeMultiplier } from "./water";
import { TILE_OUTSIDE, type CampState, type GameState, type MoveResult } from "./types";

function isDefaultRuntimeConfig(config: GameConfig): boolean {
  return (
    config.worldSeed === CONFIG.worldSeed &&
    config.farm.hectares === CONFIG.farm.hectares &&
    config.map.campCountMin === CONFIG.map.campCountMin &&
    config.map.campCountMax === CONFIG.map.campCountMax &&
    config.herd.headCount === CONFIG.herd.headCount &&
    !config.map.herdStartNearYard
  );
}

export function createGame(seed = CONFIG.worldSeed, config: GameConfig = CONFIG): GameState {
  if (seed === CONFIG.worldSeed && cachedDefaultState && isDefaultRuntimeConfig(config)) {
    return cloneGameState(cachedDefaultState);
  }
  return generateFarm(seed, config);
}

let cachedDefaultState: GameState | null = null;

function cloneGameState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

/** Load public/farms/default-farm.json once; used for seed 3300 at runtime. */
export async function preloadDefaultFarm(config: GameConfig = CONFIG): Promise<boolean> {
  const def = await loadDefaultFarmDefinition();
  if (!def || def.seed !== config.worldSeed) return false;
  cachedDefaultState = createGameFromDefinition(def, config);
  return true;
}

/** Vitest: avoid regenerating seed 3300 from scratch. */
export function primeDefaultFarmCache(def: unknown, config: GameConfig = CONFIG): boolean {
  if (!isFarmDefinition(def) || def.seed !== config.worldSeed) return false;
  cachedDefaultState = createGameFromDefinition(def, config);
  return true;
}

export function clearDefaultFarmCacheForTests(): void {
  cachedDefaultState = null;
}

export function generateFarmState(seed: number, config: GameConfig = CONFIG): GameState {
  return generateFarm(seed, config);
}

export function findCamp(state: GameState, campId: number): CampState | undefined {
  return state.camps.find((camp) => camp.id === campId);
}

export function campIdAt(state: GameState, x: number, y: number): number | null {
  if (usesMetreCoords(state)) {
    const id = pointCampId(state, x, y);
    return id === TILE_OUTSIDE ? null : id;
  }
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  return state.campIds[y * state.width + x];
}

/**
 * One game day with a known rainfall.
 * Herd walk progress is not advanced here; see tickTransitRealtime in transit.ts.
 */
export function stepDayWithRain(state: GameState, rainMm: number, config: GameConfig = CONFIG): void {
  if (!state.clock) state.clock = defaultRanchClock();
  if (!state.notifications) state.notifications = defaultNotificationState();
  ensureYearFeel(state);
  recordDayRain(state, state.date, rainMm, config);
  const usefulRain = rainMm >= config.rain.usefulRainMm;
  const nextDate = rollGameDayFromState(state, config);
  state.todayRainMm = rainMm;
  const dpm = gameDaysInMonth(state, config);
  const eco = ecologyScalePerGameDay(dpm, config.calendar.ecologyReferenceDaysPerMonth);
  state.seasonRainMm += rainMm;
  if (isSeasonStart(nextDate, config)) {
    state.closedSeasonRainMm = state.seasonRainMm;
    state.seasonRainMm = 0;
  }

  // One played day stands for `eco` real days. Offtake uses that scale.
  // The rain millimetres above are already the month's rain, so soil gets
  // rainMm itself. Growth still uses eco so a short month can regrow.
  const demand = dailyDemandKg(state.herd, config) * eco;
  const walking = herdInTransit(state.herd);
  let eaten = 0;
  for (const camp of state.camps) {
    const occupied = !walking && camp.id === state.herd.campId;
    const soil = nextSoil(camp.soilMoistureMm, rainMm, config);
    let growth = growthKgPerHa(soil.soilForGrowth, camp.restDays, occupied, config) * eco;
    const droughtMul = state.story?.drought.forageMultiplier ?? 1;
    growth *= droughtMul;
    camp.soilMoistureMm = soil.soilAfter;
    camp.standingDmKgPerHa = Math.min(camp.peakDmKgPerHa, camp.standingDmKgPerHa + growth);
    if (occupied) {
      const grazed = grazeStanding(
        camp.standingDmKgPerHa,
        camp.peakDmKgPerHa,
        camp.hectares,
        demand,
        config,
      );
      const waterMul = waterGrazeMultiplier(state, camp, config);
      const eatenKg = grazed.eatenKg * waterMul;
      const floor = residualDmKgPerHa(camp.peakDmKgPerHa, config);
      camp.standingDmKgPerHa = Math.max(
        floor,
        camp.standingDmKgPerHa - eatenKg / Math.max(1, camp.hectares),
      );
      eaten = eatenKg;
      const trample = tramplingLossKgPerHa(camp.hectares, state.herd, config) * eco;
      camp.standingDmKgPerHa = Math.max(floor, camp.standingDmKgPerHa - trample);
      camp.playerGrazed = true;
      camp.restDays = 0;
    } else {
      // fullRestDays is the NAU six weeks. Counting real days lets a camp finish that rest in a played year.
      camp.restDays += eco;
    }
    applyRestAfterRain(camp, occupied, usefulRain, config);
  }

  if (!walking) {
    state.herd.condition = nextCondition(state.herd.condition, eaten, demand, config);
    state.herd.daysInCamp += 1;
    afterFeedDay(state, eaten, demand, config, eco);
  }

  state.date = nextDate;
  if (state.story) syncSeasonLick(state);
  tryDispatchHerdQueue(state, config);
}

export function stepDay(state: GameState, config: GameConfig = CONFIG): void {
  const rng = rngFromState(state.rngState);
  const seasonYear = seasonOpenedOn(state.date, config).year;
  let factor = state.seasonRainFactor;
  if (factor === undefined || state.seasonRainFactorYear !== seasonYear) {
    factor = seasonRainFactorFromUnit(rng.next(), config);
    state.seasonRainFactor = factor;
    state.seasonRainFactorYear = seasonYear;
  }
  const rain = dailyRainMm(state.date, rng, config, gameDaysInMonth(state, config), factor);
  state.rngState = rng.getState();
  stepDayWithRain(state, rain, config);
}

export function moveHerd(state: GameState, campId: number, config: GameConfig = CONFIG): MoveResult {
  if (state.herd.transit && (state.herd.transit.phase !== "drive" || state.herd.transit.progress < 1)) {
    if (state.herd.transit.phase === "approach" || herdInTransit(state.herd)) {
      return { ok: false, reason: "moving" };
    }
  }
  return requestHerdMove(state, campId, config);
}
