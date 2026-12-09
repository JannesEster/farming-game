import { CONFIG, type GameConfig } from "./config";
import { monthlyOperatingCosts, quoteSale } from "./economy";
import type { StockClass } from "./storyTypes";
import type { GameState } from "./types";

export type OfftakeLine = {
  stockClass: StockClass;
  count: number;
};

export type YearlyOfftake = {
  lines: OfftakeLine[];
  head: number;
  cashNad: number;
  yearBillNad: number;
};

/** Twelve months at the bill the herd is paying now. */
export function yearRunningBillNad(state: GameState, config: GameConfig = CONFIG): number {
  return monthlyOperatingCosts(state, config).total * 12;
}

function pushLine(lines: OfftakeLine[], stockClass: StockClass, count: number): void {
  const n = Math.max(0, Math.floor(count));
  if (n <= 0) return;
  lines.push({ stockClass, count: n });
}

/**
 * This year's sale animals: tollies, stoors and oxen (the steer crop),
 * heifers above the replacement keep, and a cull of cows.
 * The cull count is fixed the first time the sale season asks, so a
 * second look does not cull the same cows again.
 */
export function yearlyOfftake(state: GameState, config: GameConfig = CONFIG): YearlyOfftake {
  const story = state.story;
  const lines: OfftakeLine[] = [];
  const cows = story?.composition.cow ?? 0;
  const heifers = story?.composition.heifer ?? 0;
  const loop = story?.playerLoop;
  const month = state.date.month;
  if (loop && loop.cullTargetHead == null && month >= 4 && month <= 6) {
    const base = cows + loop.cowsSold;
    loop.cullTargetHead = Math.max(0, Math.round(base * config.economy.offtakeCullShareOfCows));
  }
  const cullTarget = loop?.cullTargetHead ?? Math.round(cows * config.economy.offtakeCullShareOfCows);
  const cowsLeft = Math.max(0, cullTarget - (loop?.cowsSold ?? 0));

  pushLine(lines, "tolly", story?.composition.tolly ?? 0);
  pushLine(lines, "stoor", story?.composition.stoor ?? 0);
  pushLine(lines, "ox", story?.composition.ox ?? 0);
  const keepHeifers = Math.round((cows + (loop?.cowsSold ?? 0)) * config.economy.offtakeHeiferKeepShareOfCows);
  pushLine(lines, "heifer", heifers - keepHeifers);
  pushLine(lines, "cow", Math.min(cows, cowsLeft));

  let cashNad = 0;
  let head = 0;
  for (const line of lines) {
    head += line.count;
    const quote = quoteSale(state, line.stockClass, line.count, "auction", config);
    if ("totalNad" in quote) cashNad += quote.totalNad;
  }
  return {
    lines,
    head,
    cashNad,
    yearBillNad: yearRunningBillNad(state, config),
  };
}

export function offtakeSentence(head: number): string {
  const n = Math.max(0, Math.round(head));
  const who = "the young cattle you will not keep, and the old cows";
  if (n <= 0) return `Sell this year's weaners and culls, ${who}, to cover the year.`;
  return `Sell this year's weaners and culls, about ${n} head (${who}), to cover the year.`;
}
