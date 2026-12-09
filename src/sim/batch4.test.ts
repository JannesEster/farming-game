import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { applySale, quoteSale } from "./economy";
import { cashAfterPurchase, generateFarmOffers } from "../picker/generateOffers";
import { stateFromOfferCard } from "../integration/pickerAdapter";
import { buildYearEndReport, createYearBaseline, detectMilestones, herdAuctionValueNad } from "../integration/goals";
import { yearMoney } from "./seasonCycle";
import { campDaysRemaining, dayScaleFor } from "./grazing";
import { yearlyOfftake } from "./offtake";
import { carryingCapacityLsu } from "./pasture";
import { findCamp, stepDay } from "./simulation";
import {
  acknowledgeWaterRound,
  activePrompt,
  chooseSeasonLick,
  finalizeYearAims,
  noDash,
  pumpWaterRound,
  recommendedLick,
  resetPlayerLoopForNewYear,
  seasonAimLine,
  startWaterRound,
} from "./playerLoop";
import { waterInstallation } from "./waterVisit";
import type { GameState } from "./types";

const flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };

function boughtFarm(): GameState {
  const card = generateFarmOffers(88001).find((offer) => offer.id === "otjozondjupa-ranch");
  if (!card) throw new Error("missing offer");
  const state = stateFromOfferCard(card);
  state.cashNad = cashAfterPurchase(card.askingPriceNad);
  return state;
}

function care(state: GameState): void {
  const loop = state.story?.playerLoop;
  if (loop && (loop.waterStatus === "due" || loop.waterStatus === "walking")) {
    startWaterRound(state);
    pumpWaterRound(state, 100000);
    acknowledgeWaterRound(state);
  }
  if (state.story?.playerLoop?.lickStatus === "due") chooseSeasonLick(state, recommendedLick(state));
  const scale = dayScaleFor(state);
  const here = findCamp(state, state.herd.campId);
  const left = here ? campDaysRemaining(state.herd, here, state.date, CONFIG, scale) : 0;
  if (here && left >= 2) return;
  let best = here;
  let bestDays = left;
  for (const camp of state.camps) {
    if (camp.id < 0 || camp.id === state.herd.campId) continue;
    const days = campDaysRemaining({ ...state.herd, daysInCamp: 0 }, camp, state.date, CONFIG, scale);
    if (!best || days > bestDays) {
      best = camp;
      bestDays = days;
    }
  }
  if (best && best.id !== state.herd.campId) {
    state.herd.campId = best.id;
    state.herd.daysInCamp = 0;
    state.herd.transit = null;
  }
}

function sellOfftake(state: GameState): void {
  if (state.date.month !== 5 || state.date.day !== 2) return;
  const offer = yearlyOfftake(state);
  for (const line of offer.lines) {
    const quote = quoteSale(state, line.stockClass, line.count, "auction");
    if ("totalNad" in quote) applySale(state, quote);
  }
}

function sellBreeders(state: GameState): void {
  if (state.date.year !== 2027 || state.date.month !== 5 || state.date.day !== 2) return;
  const cows = state.story?.composition.cow ?? 0;
  const cowQuote = quoteSale(state, "cow", Math.max(0, cows - 15), "auction");
  if ("totalNad" in cowQuote) applySale(state, cowQuote);
  const heifers = state.story?.composition.heifer ?? 0;
  const heiferQuote = quoteSale(state, "heifer", heifers, "auction");
  if ("totalNad" in heiferQuote) applySale(state, heiferQuote);
  const pregnant = state.story?.composition.pregnant_heifer ?? 0;
  const pregnantQuote = quoteSale(state, "pregnant_heifer", pregnant, "auction");
  if ("totalNad" in pregnantQuote) applySale(state, pregnantQuote);
}

function sellBreedersThenOfftake(state: GameState): void {
  if (state.date.month !== 5 || state.date.day !== 2) return;
  if (state.date.year === 2027) sellBreeders(state);
  sellOfftake(state);
}

function wealth(row: YearRow): number {
  return row.cash + row.herdValue;
}

type YearRow = {
  year: number;
  cash: number;
  head: number;
  condition: number;
  score: number;
  cows: number;
  calves: number;
  heifers: number;
  saleMet: boolean;
  herdValue: number;
  income: number;
  spend: number;
};

function play(policy: (state: GameState) => void, limit: number): { rows: YearRow[]; broke: boolean } {
  const state = boughtFarm();
  let baseline = createYearBaseline(state, 1);
  let milestones = { ...flags };
  const rows: YearRow[] = [];
  let broke = false;
  for (let guard = 0; guard < 220 && rows.length < limit; guard += 1) {
    care(state);
    policy(state);
    stepDay(state);
    milestones = detectMilestones(state, milestones);
    if (state.cashNad <= CONFIG.economy.bankruptFloorNad || state.herd.headCount < 8) {
      broke = true;
      const books = yearMoney(state);
      rows.push({
        year: rows.length + 1,
        cash: Math.round(state.cashNad),
        head: state.herd.headCount,
        condition: Math.round(state.herd.condition * 10) / 10,
        score: 0,
        cows: state.story?.composition.cow ?? 0,
        calves: state.story?.composition.calf ?? 0,
        heifers: state.story?.composition.heifer ?? 0,
        saleMet: false,
        herdValue: Math.round(herdAuctionValueNad(state)),
        income: Math.round(books.incomeNad),
        spend: Math.round(books.expenseNad),
      });
      break;
    }
    if (state.date.month === 7 && state.date.day === 1 && guard > 2) {
      const report = buildYearEndReport(state, rows.length + 1, baseline, milestones, {
        bankrupt: false,
        herdLost: false,
      });
      const books = yearMoney(state);
      rows.push({
        year: rows.length + 1,
        cash: Math.round(state.cashNad),
        head: state.herd.headCount,
        condition: Math.round(state.herd.condition * 10) / 10,
        score: report.score,
        cows: state.story?.composition.cow ?? 0,
        calves: state.story?.composition.calf ?? 0,
        heifers: state.story?.composition.heifer ?? 0,
        saleMet: report.goalResults.find((row) => row.id === "saleBeforeMay")?.met === true,
        herdValue: Math.round(herdAuctionValueNad(state)),
        income: Math.round(books.incomeNad),
        spend: Math.round(books.expenseNad),
      });
      if (state.story) {
        state.story.yearLedger = { incomeNad: 0, expenseNad: 0 };
        state.story.ledger.incomeNad = 0;
        state.story.ledger.expenseNad = 0;
      }
      resetPlayerLoopForNewYear(state);
      milestones = { ...flags };
      baseline = createYearBaseline(state, rows.length + 1);
    }
  }
  return { rows, broke };
}

describe("yearly offtake", () => {
  it("keeps a careful herd solvent for 5 years, inside what the camps can carry", () => {
    const { rows, broke } = play(sellOfftake, 5);
    expect(broke).toBe(false);
    expect(rows).toHaveLength(5);
    const carry = carryingCapacityLsu();
    for (const row of rows) {
      expect(row.cash).toBeGreaterThan(150000);
      expect(row.head).toBeGreaterThan(70);
      expect(row.head).toBeLessThanOrEqual(carry);
      expect(row.condition).toBeGreaterThan(CONFIG.story.breedingResumeCondition);
      expect(row.saleMet).toBe(true);
      expect(row.score).toBeGreaterThanOrEqual(75);
    }
    const first = rows[0]!;
    const late = rows[4]!;
    expect(late.head).toBeGreaterThan(first.head);
    expect(late.cows).toBeGreaterThan(first.cows);
    expect(late.head).toBeGreaterThan(carry * 0.45);
    expect(late.cash).toBeGreaterThan(150000);
    for (const row of rows.slice(1)) {
      expect(row.income).toBeGreaterThan(row.spend);
    }
    expect(first.income).toBeGreaterThan(rows[1]!.income);
    expect(first.income).toBeLessThan(rows[1]!.income * 1.4);
  });

  it("lets a herd that never sells run out of cash", () => {
    const start = boughtFarm().herd.headCount;
    const { rows, broke } = play(() => {}, 4);
    expect(broke).toBe(true);
    expect(rows.length).toBeLessThanOrEqual(3);
    const last = rows[rows.length - 1]!;
    expect(last.cash).toBeLessThanOrEqual(CONFIG.economy.bankruptFloorNad);
    expect(Math.max(...rows.map((row) => row.head))).toBeGreaterThan(start);
  });

  it("makes selling the breeding herd shrink the calf crop in later years", () => {
    const careful = play(sellOfftake, 3);
    const breeders = play(sellBreeders, 3);
    expect(breeders.broke).toBe(false);
    expect(breeders.rows).toHaveLength(3);
    const sold = breeders.rows[0]!;
    const later = breeders.rows[2]!;
    expect(sold.head).toBeLessThan(110);
    expect(sold.cows).toBeLessThanOrEqual(20);
    expect(later.cows).toBeLessThanOrEqual(sold.cows + 5);
    expect(later.head).toBeLessThan(careful.rows[2]!.head - 30);
    // July is after weaning, so the calf pen is empty. The smaller breeding herd shows up in cows and heifers.
    expect(later.cows + later.heifers).toBeLessThan(careful.rows[2]!.cows + careful.rows[2]!.heifers);
    expect(later.cash).toBeGreaterThan(sold.cash * 0.4);
    expect(sold.score).toBeLessThan(50);
    expect(sold.score).toBeLessThan(careful.rows[0]!.score - 40);
  });

  it("leaves a breeding-herd sale worse than careful play after 5 years", () => {
    const careful = play(sellOfftake, 5);
    const liquidated = play(sellBreeders, 5);
    const liquidatedThenSold = play(sellBreedersThenOfftake, 5);
    expect(careful.broke).toBe(false);
    expect(careful.rows).toHaveLength(5);
    const carefulEnd = careful.rows[4]!;
    const carefulWealth = wealth(carefulEnd);
    for (const run of [liquidated, liquidatedThenSold]) {
      const last = run.rows[run.rows.length - 1]!;
      const endWealth = run.broke ? last.cash + last.herdValue : wealth(last);
      expect(run.rows[0]!.score).toBeLessThan(50);
      expect(endWealth).toBeLessThan(carefulWealth - 500000);
      expect(last.cash).toBeLessThan(carefulEnd.cash);
    }
  });
});

describe("sale words", () => {
  it("points the sale aim and the trouble card at this year's weaners and culls", () => {
    const state = boughtFarm();
    state.date = { ...state.date, month: 5, day: 2 };
    const line = seasonAimLine(state);
    expect(line).toContain("weaners and culls");
    expect(line).toContain("to cover the year");
    expect(line).toMatch(/about \d+ head/);
    expect(noDash(line)).toBe(true);

    state.cashNad = 1000;
    const prompt = activePrompt(state);
    expect(prompt?.kind).toBe("warning");
    if (prompt?.kind !== "warning") return;
    expect(prompt.body).toContain("weaners and culls");
    expect(prompt.body).toContain("to cover the year");
    expect(noDash(prompt.body)).toBe(true);
    finalizeYearAims(state);
    const card = state.story?.playerLoop;
    expect(card?.aims.rains.met).toBe(false);
  });
});

describe("water installations", () => {
  it("puts a trough, and the pump or reservoir the point already has, off the fence", () => {
    const state = boughtFarm();
    const points = state.farmWaterPoints ?? [];
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      const gear = waterInstallation(point, state.camps);
      expect(Math.hypot(gear.trough.x - point.trough.x, gear.trough.y - point.trough.y)).toBeGreaterThanOrEqual(12);
      expect(gear.pump).not.toBeNull();
      expect(gear.pumpKind).toBe(point.pump);
      if (point.reservoir) expect(gear.reservoir).not.toBeNull();
      if (!point.reservoir) expect(gear.reservoir).toBeNull();
    }
    const started = startWaterRound(state);
    expect(started.ok).toBe(true);
    const loop = state.story?.playerLoop;
    const camp = findCamp(state, state.herd.campId);
    const point = state.farmWaterPoints?.find((water) => camp && water.servedCampIds.includes(camp.id));
    if (!loop || !point) throw new Error("missing water round");
    const gear = waterInstallation(point, state.camps);
    expect(loop.waterMarkX).toBeCloseTo(gear.trough.x, 3);
    expect(loop.waterMarkY).toBeCloseTo(gear.trough.y, 3);
    expect(Math.hypot(loop.waterToX - gear.trough.x, loop.waterToY - gear.trough.y)).toBeLessThanOrEqual(20);
    expect(Math.hypot(loop.waterToX - gear.trough.x, loop.waterToY - gear.trough.y)).toBeGreaterThan(4);
    expect(Math.hypot(loop.waterMarkX - point.trough.x, loop.waterMarkY - point.trough.y)).toBeGreaterThanOrEqual(12);
  });
});
