import { CONFIG, type GameConfig } from "./config";
import {
  STOCK_CLASS_LABELS,
  tollyNadPerKgLive,
  totalCompositionHead,
} from "./cattleClasses";
import { horseKeepNad, repairCalloutNad, wageBill } from "./depth2";
import {
  dieselLitresForMonth,
  ensureStep2State,
  lickCostNad,
  lickLabel,
  pumpLabel,
  repairCostNad,
} from "./levers";
import { reconcileAnimals } from "./animals";
import type { HerdComposition, SaleChannel, SaleLine, StockClass } from "./storyTypes";
import type { GameState } from "./types";

/**
 * Liveweight prices (N$/kg live). See docs/STORY_RULES_REPORT.md for sources.
 */

export type PriceQuote = {
  baseNadPerKgLive: number;
  source: "sourced" | "placeholder";
  note: string;
};

export type MonthlyCostBreakdown = {
  total: number;
  labour: number;
  /** Cash wages inside the labour line. */
  wages: number;
  /** Ration allowance inside the labour line. */
  rations: number;
  lick: number;
  diesel: number;
  repairs: number;
  /** Horse feed, farrier, and vet. Folded into other when it fits. */
  horses: number;
  other: number;
  lines: string[];
};

export function farmHectares(state: GameState, config: GameConfig = CONFIG): number {
  return state.farmMeta?.hectares ?? config.farm.hectares;
}

export function operatingCostScale(
  hectares: number,
  head: number,
  config: GameConfig = CONFIG,
): number {
  const haR = hectares / config.economy.operatingCostAnchorHectares;
  const headR = head / config.economy.operatingCostAnchorHead;
  const haPart = Math.pow(Math.max(0.01, haR), config.economy.operatingCostHaExponent);
  const headPart = Math.pow(Math.max(0.01, headR), config.economy.operatingCostHeadExponent);
  return haPart * headPart;
}

export function monthlyOperatingTotalNad(
  state: GameState,
  config: GameConfig = CONFIG,
): number {
  const scale = operatingCostScale(farmHectares(state, config), state.herd.headCount, config);
  return config.economy.operatingCostAnchorMonthlyNad * scale;
}

export function monthlyOperatingCosts(state: GameState, config: GameConfig = CONFIG): MonthlyCostBreakdown {
  ensureStep2State(state);
  const totalBase = monthlyOperatingTotalNad(state, config);
  const labourEnvelope = totalBase * config.economy.operatingCostShareLabour;
  const lickBase = totalBase * config.economy.operatingCostShareLick;
  const repairsBase = totalBase * config.economy.operatingCostShareRepairs;
  const lick = lickCostNad(state, lickBase);
  // Bakkie diesel replaces the 18% fuel share. It is not added on top of it.
  const litres = dieselLitresForMonth(state, config);
  const diesel = Math.round(litres * config.economy.dieselNadPerLitre);
  const scaledRepairs = repairCostNad(state, repairsBase);
  const callout = repairCalloutNad(state);
  const alreadyPaid = state.story?.repairsPaidThisMonth ?? 0;
  // A callout above the repair share is the bill. A smaller one stays inside the share.
  const repairGross = Math.max(scaledRepairs, callout);
  const repairs = Math.max(0, repairGross - alreadyPaid);
  const pay = wageBill(state, config);
  // Wages replace the labour share. Extra hands above the share are the only addition.
  const labour = Math.max(pay.total, labourEnvelope);
  const horses = Math.round(horseKeepNad(state, config));
  // Vet and vaccines stay inside the 36% other share. Horse keep is paid from that
  // same share. Only the part above the share is added. It is not a second bill,
  // and it is not subtracted from the bill either.
  const otherEnvelope = totalBase * config.economy.operatingCostShareOther;
  const horseInside = Math.min(horses, otherEnvelope);
  const other = otherEnvelope - horseInside;
  const horseExcess = horses - horseInside;

  const total = labour + lick + diesel + repairs + otherEnvelope + horseExcess;

  const lines = [
    `Wages N$${Math.round(pay.wages)}`,
    `Rations N$${Math.round(pay.rations)}`,
    `Lick N$${Math.round(lick)}`,
    `Diesel N$${Math.round(diesel)}`,
    `Repairs N$${Math.round(repairGross)}`,
    `Horses N$${Math.round(horses)}`,
    `Other N$${Math.round(other)}`,
  ];
  return { total, labour, wages: pay.wages, rations: pay.rations, lick, diesel, repairs, horses, other, lines };
}

/** @deprecated use buildMonthDiaryBody in monthDiary.ts */
export function monthlyCostExplainers(
  state: GameState,
  costs: MonthlyCostBreakdown,
  _config: GameConfig = CONFIG,
): string[] {
  const head = state.herd.headCount;
  const levers = state.story?.costLevers;
  const hired = state.story?.farmhand.hired
    ? `Wages N$${Math.round(costs.wages)} and rations N$${Math.round(costs.rations)}.`
    : "No farmhand wage. The labour line is the owner's time already in the running cost.";
  const lickNote = levers ? lickLabel(levers.lick) : "standard lick";
  const pumpNote = levers ? pumpLabel(levers.pump) : "windmill";
  return [
    `Labour N$${Math.round(costs.labour)}. Ranch size and head count. ${hired}`,
    `Lick N$${Math.round(costs.lick)}. ${head} head on ${lickNote}. Match season in Ranch ops.`,
    `Diesel N$${Math.round(costs.diesel)}. Bakkie runs and ${pumpNote.toLowerCase()}. Cut runs or upgrade pump to save.`,
    `Repairs N$${Math.round(costs.repairs)}. Fence and pump wear. Stay on maintenance to avoid callouts.`,
    `Other N$${Math.round(costs.other)}. Vet and vaccines are already in this share.`,
  ];
}

export function droughtSupplementCostNad(state: GameState, config: GameConfig = CONFIG): number {
  const head = state.herd.headCount;
  const days = config.story.droughtSupplementDays;
  const boskosKg = head * config.story.droughtBoskosKgPerHeadDay * days;
  const boskosCost = boskosKg * config.story.droughtBoskosNadPerKg;
  return Math.round(boskosCost);
}

export function baseLivePrice(
  stockClass: StockClass,
  config: GameConfig = CONFIG,
  state?: GameState,
): PriceQuote {
  switch (stockClass) {
    case "heifer":
      return {
        baseNadPerKgLive: config.cattle.heiferOpenNadPerKgLive,
        source: "sourced",
        note: "Jannes and Reuben, farm data, 12 Nov 2026",
      };
    case "pregnant_heifer":
      return {
        baseNadPerKgLive: config.cattle.heiferPregnantNadPerKgLive,
        source: "sourced",
        note: "Jannes and Reuben, farm data, 12 Nov 2026",
      };
    case "tolly": {
      const date = state?.date ?? { year: config.calendar.startYear, month: config.calendar.startMonth, day: 1, hour: 0 };
      const price = tollyNadPerKgLive(date, config);
      return {
        baseNadPerKgLive: price,
        source: "sourced",
        note: "Jannes tollies band; TODO confirm wet/dry mapping with Reuben",
      };
    }
    case "stoor":
      return {
        baseNadPerKgLive: config.cattle.stoorNadPerKgLive,
        source: "placeholder",
        note: "TODO confirm with Reuben; midpoint between tolly and ox",
      };
    case "ox":
      return {
        baseNadPerKgLive: config.cattle.oxNadPerKgLive,
        source: "sourced",
        note: "Jannes and Reuben, farm data, 12 Nov 2026",
      };
    case "cow":
      return { baseNadPerKgLive: 27.9, source: "sourced", note: "NAU 2025 lean cows live" };
    case "calf":
      return {
        baseNadPerKgLive: 33.5,
        source: "sourced",
        note: "NAU 2025 calves 1 to 350 kg N$33.50/kg live",
      };
    case "bull":
      return {
        baseNadPerKgLive: 33.93,
        source: "sourced",
        note: "NAU 2025 bulls 501 to 600 kg auction",
      };
    default:
      return { baseNadPerKgLive: 25, source: "placeholder", note: "TODO" };
  }
}

export function classLiveweightKg(
  stockClass: StockClass,
  state: GameState,
  config: GameConfig = CONFIG,
): number {
  const story = state.story;
  const weights = story?.classLiveweights;
  switch (stockClass) {
    case "calf":
      return Math.max(120, state.herd.averageLiveweightKg * 0.35);
    case "heifer":
      return weights?.heifer ?? config.economy.defaultWeanerLiveKg;
    case "pregnant_heifer":
      return weights?.heifer ?? config.economy.defaultWeanerLiveKg;
    case "tolly":
      return weights?.tolly ?? config.economy.defaultWeanerLiveKg;
    case "stoor":
      return weights?.stoor ?? (config.cattle.stoorWeightMinKg + config.cattle.stoorWeightMaxKg) / 2;
    case "ox":
      return weights?.ox ?? config.cattle.oxWeightMinKg;
    case "bull":
      return config.pasture.lsuLiveweightKg * 1.1;
    case "cow":
      return config.pasture.lsuLiveweightKg * 0.95;
    default:
      return state.herd.averageLiveweightKg;
  }
}

export function conditionPriceFactor(condition: number): number {
  const c = Math.max(0, Math.min(100, condition));
  if (c >= 70) return 1;
  if (c >= 50) return 0.92;
  if (c >= 30) return 0.82;
  if (c >= 15) return 0.7;
  return 0.55;
}

export function channelPriceFactor(channel: SaleChannel, config: GameConfig = CONFIG): number {
  switch (channel) {
    case "auction":
      return 1;
    case "speculator":
      return 0.94;
    case "feedlot":
      return config.economy.feedlotPriceFactor;
    default:
      return 1;
  }
}

export function sellingCosts(
  totalNad: number,
  channel: SaleChannel,
  headCount: number,
  config: GameConfig = CONFIG,
): number {
  let levy = totalNad * config.economy.llpbnLevyRate;
  let commission = 0;
  let grading = 0;
  if (channel === "auction") {
    commission = totalNad * config.economy.auctionCommissionRate;
    grading = headCount * config.economy.ncaGradingNadPerHead;
  }
  if (channel === "feedlot") {
    levy = totalNad * config.economy.liveExportLevyRate;
  }
  return levy + commission + grading;
}

/** A sale that would leave the farm with no cows or no bulls. */
export function saleClearsBreedingStock(
  composition: HerdComposition,
  stockClass: StockClass,
  count: number,
): "cows" | "bulls" | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (stockClass === "cow" && composition.cow - count <= 0) return "cows";
  if (stockClass === "bull" && composition.bull - count <= 0) return "bulls";
  return null;
}

export function quoteSale(
  state: GameState,
  stockClass: StockClass,
  count: number,
  channel: SaleChannel,
  config: GameConfig = CONFIG,
): SaleLine | { reason: string } {
  const story = state.story;
  if (!story) return { reason: "missing story" };
  const available = story.composition[stockClass] ?? 0;
  if (count <= 0 || count > available) {
    const label = STOCK_CLASS_LABELS[stockClass].toLowerCase();
    if (available <= 0) return { reason: `You have no ${label} to sell.` };
    return { reason: `You have ${available} ${label}. You asked to sell ${count}.` };
  }
  const base = baseLivePrice(stockClass, config, state);
  const lw = classLiveweightKg(stockClass, state, config);
  const unit =
    base.baseNadPerKgLive * lw * conditionPriceFactor(state.herd.condition) * channelPriceFactor(channel, config);
  const gross = unit * count;
  const costs = sellingCosts(gross, channel, count, config);
  return {
    stockClass,
    count,
    channel,
    pricePerKgLive:
      base.baseNadPerKgLive * conditionPriceFactor(state.herd.condition) * channelPriceFactor(channel, config),
    totalNad: Math.max(0, gross - costs),
  };
}

/** Any paid sale in the July to June year counts, including May and June weaners. */
export function saleCountsBeforeDryPinch(month: number): boolean {
  return month >= 1 && month <= 12;
}

function noteSaleBeforeDryPinch(state: GameState): void {
  const story = state.story;
  if (!story) return;
  if (!saleCountsBeforeDryPinch(state.date.month)) return;
  story.soldBeforeDryPinch = true;
}

/**
 * Head from this sale that belongs in the year's weaner and cull aim.
 * Extra breeding cows, pregnant heifers, and replacement heifers do not raise the aim.
 * Composition is already reduced. cowsSold is already increased.
 */
function offtakeHeadInSale(state: GameState, stockClass: StockClass | undefined, count: number): number {
  const story = state.story;
  const loop = story?.playerLoop;
  if (!story || !loop || !stockClass || count <= 0) return 0;
  if (stockClass === "tolly" || stockClass === "stoor" || stockClass === "ox") return count;
  if (stockClass === "cow") {
    const basis = story.composition.cow + loop.cowsSold;
    const allowance =
      loop.cullTargetHead ?? Math.round(basis * CONFIG.economy.offtakeCullShareOfCows);
    const soldBefore = loop.cowsSold - count;
    return Math.max(0, Math.min(count, allowance - soldBefore));
  }
  if (stockClass === "heifer") {
    const cows = story.composition.cow + loop.cowsSold;
    const keep = Math.round(cows * CONFIG.economy.offtakeHeiferKeepShareOfCows);
    const before = story.composition.heifer + count;
    return Math.max(0, Math.min(count, before - keep));
  }
  return 0;
}

/** The season aim counts a paid sale now, including May and June weaner sales. */
function noteSaleOnAim(state: GameState, totalNad: number, stockClass?: StockClass, count = 0): void {
  const loop = state.story?.playerLoop;
  if (!loop || loop.aims.rains.locked) return;
  if (!(totalNad > 0)) return;
  if (stockClass === "cow") loop.cowsSold = (loop.cowsSold ?? 0) + count;
  if (stockClass === "pregnant_heifer") loop.pregnantHeifersSold = (loop.pregnantHeifersSold ?? 0) + count;
  const portion = offtakeHeadInSale(state, stockClass, count);
  if (portion > 0) loop.offtakeSoldHead = (loop.offtakeSoldHead ?? 0) + portion;
  const income = (state.story?.yearLedger?.incomeNad ?? 0) + (state.story?.ledger.incomeNad ?? 0);
  loop.saleIncomeBeforeMayNad = income;
  loop.aims.rains.salesNad = income;
}

export function applySale(state: GameState, line: SaleLine): void {
  const story = state.story;
  if (!story) return;
  story.composition[line.stockClass] -= line.count;
  state.cashNad += line.totalNad;
  story.ledger.incomeNad += line.totalNad;
  story.ledger.sales.push(line);
  noteSaleBeforeDryPinch(state);
  noteSaleOnAim(state, line.totalNad, line.stockClass, line.count);
  syncHeadFromComposition(state);
}

export function syncHeadFromComposition(state: GameState): void {
  const c = state.story?.composition;
  if (!c) return;
  state.herd.headCount = Math.max(0, totalCompositionHead(c));
  if (state.story?.animals) reconcileAnimals(state);
}

/** Pay one or more class lines and drop the loaded animals, then reconcile the herd. */
export function applySaleLines(state: GameState, lines: SaleLine[], animalIds?: string[]): void {
  const story = state.story;
  if (!story) return;
  for (const line of lines) {
    story.composition[line.stockClass] = Math.max(0, (story.composition[line.stockClass] ?? 0) - line.count);
    state.cashNad += line.totalNad;
    story.ledger.incomeNad += line.totalNad;
    story.ledger.sales.push(line);
    noteSaleBeforeDryPinch(state);
    noteSaleOnAim(state, line.totalNad, line.stockClass, line.count);
  }
  if (animalIds?.length && story.animals) {
    const drop = new Set(animalIds);
    story.animals = story.animals.filter((animal) => !drop.has(animal.id));
  }
  syncHeadFromComposition(state);
}

export function chargeMonthlyCosts(state: GameState, config: GameConfig = CONFIG): MonthlyCostBreakdown {
  const story = state.story;
  const costs = monthlyOperatingCosts(state, config);
  if (!story) return costs;
  state.cashNad -= costs.total;
  story.lastCosts = {
    wages: costs.wages,
    rations: costs.rations,
    labour: costs.labour,
    lick: costs.lick,
    diesel: costs.diesel,
    repairs: costs.repairs,
    horses: costs.horses,
    other: costs.other,
    total: costs.total,
  };
  story.ledger.expenseNad += costs.total;
  story.ledger.notes.push(`Running costs N$${Math.round(costs.total)}`);
  return costs;
}
