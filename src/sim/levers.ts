import { CONFIG, type GameConfig } from "./config";
import { isRainyMonth } from "./calendar";
import { STEP2, isSummerLickMonth } from "./step2Config";
import { workerStandTile } from "./housing";
import { defaultWorkGrid, freshDailyPlay } from "./workGrid";
import type { CostLevers, InfrastructureWear } from "./storyTypes";
import type { GameState } from "./types";

export function defaultCostLevers(month: number = CONFIG.calendar.startMonth): CostLevers {
  return {
    lick: seasonAppropriateLick(month),
    pump: "windmill",
    bakkieRunsPerMonth: STEP2.bakkieRunsDefault,
    maintenance: "maintain",
    solarPaid: false,
  };
}

export function defaultInfrastructureWear(): InfrastructureWear {
  return {
    fenceWear: 0.12,
    pumpReliability: 0.92,
    deferredMaintenanceMonths: 0,
  };
}

export function ensureStep2State(state: GameState): void {
  if (!state.story) return;
  if (!state.story.costLevers) state.story.costLevers = defaultCostLevers();
  if (!state.story.infrastructure) state.story.infrastructure = defaultInfrastructureWear();
  if (!state.story.workGrid) state.story.workGrid = defaultWorkGrid();
  if (!state.story.farmhandPresence) {
    const stand = workerStandTile(state);
    state.story.farmhandPresence = {
      tileX: stand.x,
      tileY: stand.y,
      targetTileX: stand.x,
      targetTileY: stand.y,
      activeJob: null,
      activityLabel: "At the worker house",
      walkProgress: 1,
    };
  }
  if (!state.story.dailyPlay) state.story.dailyPlay = freshDailyPlay();
  if (!state.story.monthDiary) state.story.monthDiary = [];
  if (state.story.pendingPlayerEvent === undefined) state.story.pendingPlayerEvent = null;
}

export function lickCostFactor(levers: CostLevers): number {
  switch (levers.lick) {
    case "summer_phosphate_p6":
      return STEP2.lickSummerP6Factor;
    case "summer_phosphate_p12":
      return STEP2.lickSummerP12Factor;
    case "winter_protein_urea":
      return STEP2.lickWinterProteinFactor;
    default:
      return 1;
  }
}

export function lickLabel(lick: CostLevers["lick"]): string {
  switch (lick) {
    case "summer_phosphate_p6":
      return "Summer phosphate P6";
    case "summer_phosphate_p12":
      return "Summer phosphate P12";
    case "winter_protein_urea":
      return "Winter protein urea lick";
    default:
      return "Lick";
  }
}

export function pumpLabel(pump: CostLevers["pump"]): string {
  switch (pump) {
    case "diesel":
      return "Diesel pump";
    case "solar":
      return "Solar pump";
    case "windmill":
      return "Windmill";
    default:
      return "Pump";
  }
}

/** Reuben's 600 L a month on 13,000 ha, scaled by hectares and by bakkie runs. */
export function dieselLitresForMonth(state: GameState, config: GameConfig = CONFIG): number {
  const hectares = state.farmMeta?.hectares ?? config.farm.hectares;
  const runs = state.story?.costLevers?.bakkieRunsPerMonth ?? STEP2.bakkieRunsDefault;
  const runRatio = runs / STEP2.bakkieRunsDefault;
  const haRatio = hectares / config.economy.operatingCostAnchorHectares;
  return config.economy.reubenBakkieLitresPerMonth * haRatio * runRatio;
}

export function dieselCostNad(state: GameState, _dieselShareBase: number, config: GameConfig = CONFIG): number {
  return Math.round(dieselLitresForMonth(state, config) * config.economy.dieselNadPerLitre);
}

export function lickCostNad(state: GameState, lickShareBase: number): number {
  const levers = state.story?.costLevers ?? defaultCostLevers();
  return Math.round(lickShareBase * lickCostFactor(levers));
}

export function repairCostNad(state: GameState, repairsShareBase: number): number {
  const infra = state.story?.infrastructure ?? defaultInfrastructureWear();
  const levers = state.story?.costLevers ?? defaultCostLevers();
  let mul = 1;
  if (levers.maintenance === "defer") mul += infra.deferredMaintenanceMonths * 0.15 + infra.fenceWear * 0.8;
  else mul += infra.fenceWear * 0.25;
  mul += (1 - infra.pumpReliability) * 0.6;
  return Math.round(repairsShareBase * mul);
}

export function tickLickCondition(state: GameState, config: GameConfig = CONFIG): void {
  const levers = state.story?.costLevers;
  if (!levers) return;
  const summer = isSummerLickMonth(state.date.month);
  const match =
    (summer && levers.lick.startsWith("summer")) || (!summer && levers.lick === "winter_protein_urea");
  const delta = match ? STEP2.lickMatchConditionBonus : -STEP2.lickMismatchConditionPenalty;
  state.herd.condition = Math.max(
    config.herd.conditionMin,
    Math.min(config.herd.conditionMax, state.herd.condition + delta),
  );
}

export function tickInfrastructureWear(state: GameState, _config: GameConfig = CONFIG): void {
  const story = state.story;
  if (!story?.infrastructure) return;
  const infra = story.infrastructure;
  const grid = story.workGrid;
  const fixPri = grid?.fix_fences ?? 0;
  if (fixPri > 0 && story.farmhand.hired) {
    infra.fenceWear = Math.max(0, infra.fenceWear - STEP2.fenceWearRepairPerDayJob);
  } else {
    infra.fenceWear = Math.min(1, infra.fenceWear + STEP2.fenceWearPerDayNoJob);
  }
  const levers = story.costLevers ?? defaultCostLevers();
  if (levers.maintenance === "maintain") {
    infra.pumpReliability = Math.min(1, infra.pumpReliability + 0.004);
    infra.deferredMaintenanceMonths = 0;
  } else {
    infra.deferredMaintenanceMonths += 1 / _config.calendar.daysPerMonthDefault;
    infra.pumpReliability = Math.max(0.4, infra.pumpReliability - 0.006);
  }
}

export function payForSolarUpgrade(state: GameState): { ok: boolean; message: string } {
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story." };
  const levers = story.costLevers ?? defaultCostLevers();
  if (levers.solarPaid) return { ok: false, message: "Solar pump already paid for." };
  if (state.cashNad < STEP2.solarPumpUpfrontNad) {
    return { ok: false, message: `Need N$${STEP2.solarPumpUpfrontNad.toLocaleString("en-NA")} for solar pump.` };
  }
  state.cashNad -= STEP2.solarPumpUpfrontNad;
  levers.solarPaid = true;
  levers.pump = "solar";
  story.ledger.expenseNad += STEP2.solarPumpUpfrontNad;
  markMainBoreholeSolar(state);
  return { ok: true, message: "Solar pump installed on the main borehole." };
}

/** The paid solar pump replaces the windmill nearest the farmhouse, on the map and in the water point. */
export function markMainBoreholeSolar(state: GameState): void {
  const house = state.features.find((feature) => feature.kind === "house");
  const mills = state.features.filter((feature) => feature.kind === "windmill");
  if (mills.length === 0) return;
  const origin = house ?? mills[0];
  mills.sort(
    (a, b) =>
      Math.hypot(a.x - origin.x, a.y - origin.y) - Math.hypot(b.x - origin.x, b.y - origin.y),
  );
  const mill = mills[0];
  mill.kind = "solar_pump";
  let nearest = state.farmWaterPoints?.[0];
  let best = Number.POSITIVE_INFINITY;
  for (const point of state.farmWaterPoints ?? []) {
    const dist = Math.hypot(point.tile.x - mill.x, point.tile.y - mill.y);
    if (dist < best) {
      best = dist;
      nearest = point;
    }
  }
  if (nearest && best < 80) nearest.pump = "solar";
}

export function seasonAppropriateLick(month: number): CostLevers["lick"] {
  return isRainyMonth(month, CONFIG) ? "summer_phosphate_p12" : "winter_protein_urea";
}

/** At a season change, use the lick that season's prompt names. A matching choice stays. */
export function applySeasonLick(state: GameState): void {
  const levers = state.story?.costLevers;
  if (!levers) return;
  const wanted = seasonAppropriateLick(state.date.month);
  const summer = wanted.startsWith("summer");
  const onSummer = levers.lick.startsWith("summer");
  if (summer !== onSummer) levers.lick = wanted;
}
