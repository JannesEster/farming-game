import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { applySale, monthlyOperatingCosts, quoteSale } from "./economy";
import { cashAfterPurchase, generateFarmOffers } from "../picker/generateOffers";
import { stateFromOfferCard } from "../integration/pickerAdapter";
import { buildYearEndReport, createYearBaseline } from "../integration/goals";
import { campDaysRemaining, dayScaleFor } from "./grazing";
import { findCamp, createGame, stepDay } from "./simulation";
import { resetPlayerLoopForNewYear } from "./playerLoop";
import { detectMilestones } from "../integration/goals";
import { defaultFlowMeta } from "../integration/metaDefaults";
import { parseSlotPayload, SAVE_FORMAT_VERSION } from "../integration/saveSlots";
import {
  acknowledgeWaterRound,
  activePrompt,
  chooseSeasonLick,
  cutMonthlyBill,
  declineWaterRound,
  failureOutlook,
  finalizeYearAims,
  gameOverText,
  noDash,
  pumpWaterRound,
  seasonAimLine,
  startWaterRound,
  suggestSale,
  tickPlayerLoop,
  waterYearLine,
  yearAimLines,
} from "./playerLoop";
import { freshDailyPlay, julyJobsBanner, tickDailyGoal } from "./workGrid";
import type { GameState } from "./types";

const flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };

function finishDueRound(state: GameState): void {
  const started = startWaterRound(state);
  expect(started.ok).toBe(true);
  pumpWaterRound(state, 100000);
  acknowledgeWaterRound(state);
}

describe("season aims", () => {
  it("marks the dry aim met when condition stays above the line, and missed when it falls", () => {
    const held = createGame(42);
    held.herd.condition = 70;
    held.date = { ...held.date, month: 9 };
    tickPlayerLoop(held);
    held.date = { ...held.date, month: 11 };
    tickPlayerLoop(held);
    expect(held.story?.playerLoop?.aims.late_dry.met).toBe(true);

    const dropped = createGame(43);
    dropped.herd.condition = 40;
    dropped.date = { ...dropped.date, month: 9 };
    tickPlayerLoop(dropped);
    dropped.date = { ...dropped.date, month: 11 };
    tickPlayerLoop(dropped);
    expect(dropped.story?.playerLoop?.aims.late_dry.met).toBe(false);
    const line = seasonAimLine(dropped);
    expect(line).toContain("Aim");
    expect(noDash(line)).toBe(true);
    expect(noDash(julyJobsBanner())).toBe(true);
  });

  it("marks the sale aim met only after a real sale covers May and June", () => {
    const missed = createGame(44);
    missed.date = { ...missed.date, month: 4, day: 1 };
    tickPlayerLoop(missed);
    missed.date = { ...missed.date, month: 5, day: 1 };
    tickPlayerLoop(missed);
    expect(missed.story?.playerLoop?.aims.rains.met).toBe(false);

    const met = createGame(45);
    met.date = { ...met.date, month: 4, day: 1 };
    const need = monthlyOperatingCosts(met).total * 2;
    const quote = quoteSale(met, "ox", met.story?.composition.ox ?? 0, "auction");
    expect("totalNad" in quote).toBe(true);
    if (!("totalNad" in quote)) return;
    expect(quote.totalNad).toBeGreaterThan(need);
    applySale(met, quote);
    tickPlayerLoop(met);
    met.date = { ...met.date, month: 5, day: 1 };
    tickPlayerLoop(met);
    expect(met.story?.playerLoop?.aims.rains.met).toBe(true);
    const card = yearAimLines(met).find((row) => row.id === "saleBeforeMay");
    expect(card?.met).toBe(true);
    expect(card?.detail).toContain("Sold");
    expect(noDash(card?.detail ?? "")).toBe(true);
  });
});

describe("early warnings", () => {
  it("warns when cash covers few months, and stays quiet when the purse is comfortable", () => {
    const state = createGame(46);
    const bill = monthlyOperatingCosts(state).total;
    state.cashNad = bill * (CONFIG.play.cashWarnMonths + 2);
    const quiet = failureOutlook(state);
    expect(quiet.cashWarn).toBe(false);
    expect(failureOutlook(state).warningKey).toBeNull();

    state.cashNad = bill * (CONFIG.play.cashWarnMonths - 1);
    const watch = failureOutlook(state);
    expect(watch.cashWarn).toBe(true);
    expect(watch.cashUrgent).toBe(false);
    expect(watch.warningKey).toBe("cash-watch");
    expect(watch.line).toContain("month");
    expect(watch.line).toContain("Grass");
    expect(noDash(watch.line)).toBe(true);

    state.cashNad = bill * (CONFIG.play.cashWarnUrgentMonths - 0.2);
    const urgent = failureOutlook(state);
    expect(urgent.cashUrgent).toBe(true);
    expect(urgent.warningKey).toBe("cash-urgent");
    const prompt = activePrompt(state);
    expect(prompt?.kind).toBe("warning");
    if (prompt?.kind === "warning") {
      expect(prompt.body).toContain("Sell stock");
      expect(prompt.sale).not.toBeNull();
      expect(noDash(prompt.body)).toBe(true);
    }
  });

  it("warns when grass days or condition cross the line", () => {
    const state = createGame(47);
    state.cashNad = monthlyOperatingCosts(state).total * 20;
    const loud = {
      ...CONFIG,
      play: { ...CONFIG.play, grassWarnDays: 100000 },
    };
    const grass = failureOutlook(state, loud);
    expect(grass.grassWarn).toBe(true);
    expect(grass.line).toContain("days");

    state.herd.condition = CONFIG.play.conditionWarn - 1;
    const thin = failureOutlook(state);
    expect(thin.conditionWarn).toBe(true);
    expect(gameOverText(state, "herdLost")).toContain("herd failed");
    expect(gameOverText({ ...state, cashNad: -30000 }, "bankrupt")).toContain("cash ran out");
    expect(noDash(gameOverText(state, "herdLost"))).toBe(true);
  });
});

describe("player jobs", () => {
  it("does not tick the water goal or the year card until the player finishes the round", () => {
    const state = createGame(48);
    state.story!.dailyPlay = freshDailyPlay();
    state.story!.workGrid!.check_water = 3;
    tickDailyGoal(state);
    expect(state.story?.dailyPlay?.goalMet).toBe(false);
    expect(detectMilestones(state, flags).keepWaterRunning).toBe(false);

    finishDueRound(state);
    expect(state.story?.playerLoop?.waterRoundsDone).toBe(1);
    expect(state.story?.dailyPlay?.goalMet).toBe(true);
    expect(detectMilestones(state, flags).keepWaterRunning).toBe(true);
    expect(waterYearLine(state)).toContain("Met");
  });

  it("drops condition and misses the dry round when the player skips it", () => {
    const skipped = createGame(49);
    const kept = createGame(49);
    for (let day = 0; day < CONFIG.play.waterRoundIntervalDays - 1; day += 1) {
      stepDay(skipped);
      stepDay(kept);
    }
    finishDueRound(kept);
    stepDay(skipped);
    stepDay(kept);
    expect(skipped.story?.playerLoop?.waterRoundsMissedDry).toBeGreaterThan(0);
    expect(kept.story?.playerLoop?.waterRoundsMissedDry ?? 0).toBe(0);
    expect(skipped.herd.condition).toBeLessThan(kept.herd.condition);
    expect(detectMilestones(skipped, flags).keepWaterRunning).toBe(false);
    expect(detectMilestones(kept, flags).keepWaterRunning).toBe(true);
    expect(waterYearLine(skipped)).toContain("Missed");
  });

  it("ticks the season lick only when the player chooses it", () => {
    const state = createGame(50);
    tickPlayerLoop(state);
    expect(state.story?.playerLoop?.lickMatched).toBe(0);
    expect(yearAimLines(state).find((row) => row.id === "seasonLick")?.met).toBe(false);
    chooseSeasonLick(state, "summer_phosphate_p12");
    expect(state.story?.playerLoop?.lickMissed).toBe(1);
    state.story!.playerLoop!.lickMissed = 0;
    state.story!.playerLoop!.lickMatched = 0;
    state.story!.playerLoop!.lickStatus = "due";
    chooseSeasonLick(state, "winter_protein_urea");
    expect(state.story?.playerLoop?.lickMatched).toBe(1);
    expect(state.story?.playerLoop?.lickMissed).toBe(0);
    finalizeYearAims(state);
    expect(yearAimLines(state).find((row) => row.id === "seasonLick")?.met).toBe(true);
  });

  it("offers a real sale, a cheaper bill, and does not invent the warning numbers", () => {
    const state = createGame(51);
    state.cashNad = monthlyOperatingCosts(state).total * 2;
    const sale = suggestSale(state);
    expect(sale).not.toBeNull();
    const before = monthlyOperatingCosts(state).total;
    state.story!.costLevers!.lick = "summer_phosphate_p12";
    state.story!.costLevers!.bakkieRunsPerMonth = 8;
    state.story!.costLevers!.pump = "diesel";
    const note = cutMonthlyBill(state);
    expect(note).toContain("Bakkie");
    expect(note).toContain("windmill");
    expect(monthlyOperatingCosts(state).total).toBeLessThan(before);
    expect(declineWaterRound(state)).toContain("Condition");
  });
});

describe("a careful year", () => {
  it("reaches a third year solvent with the sale aim met", () => {
    const card = generateFarmOffers(88001).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    state.cashNad = cashAfterPurchase(card.askingPriceNad);
    let baseline = createYearBaseline(state, 1);
    let milestones = { ...flags };
    const scores: number[] = [];
    for (let guard = 0; guard < 80 && scores.length < 2; guard += 1) {
      const loop = state.story?.playerLoop;
      if (!loop || loop.waterStatus === "due") finishDueRound(state);
      if (state.story?.playerLoop?.lickStatus === "due") {
        chooseSeasonLick(state, state.date.month >= 5 && state.date.month <= 10 ? "winter_protein_urea" : "summer_phosphate_p12");
      }
      if (state.date.month === 4) {
        const target = state.story?.playerLoop?.aims.rains.costTargetNad ?? 0;
        const sold = state.story?.playerLoop?.saleIncomeBeforeMayNad ?? 0;
        if (sold < target) {
          for (const stockClass of ["tolly", "ox", "heifer", "stoor"] as const) {
            const have = state.story?.composition[stockClass] ?? 0;
            const keep = stockClass === "ox" ? 2 : 0;
            if (have <= keep) continue;
            const quote = quoteSale(state, stockClass, have - keep, "auction");
            if ("totalNad" in quote) applySale(state, quote);
          }
        }
      }
      const scale = dayScaleFor(state);
      const here = findCamp(state, state.herd.campId);
      const left = here ? campDaysRemaining(state.herd, here, state.date, CONFIG, scale) : 0;
      if (!here || left < 2) {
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
      stepDay(state);
      milestones = detectMilestones(state, milestones);
      if (state.date.month === 7 && state.date.day === 1 && guard > 0) {
        const report = buildYearEndReport(state, scores.length + 1, baseline, milestones, {
          bankrupt: false,
          herdLost: false,
        });
        scores.push(report.score);
        expect(state.cashNad).toBeGreaterThan(0);
        expect(state.herd.headCount).toBeGreaterThan(0);
        expect(state.herd.condition).toBeGreaterThan(CONFIG.story.breedingResumeCondition);
        expect(report.goalResults.find((row) => row.id === "saleBeforeMay")?.met).toBe(true);
        if (state.story) {
          state.story.yearLedger = { incomeNad: 0, expenseNad: 0 };
          state.story.ledger.incomeNad = 0;
          state.story.ledger.expenseNad = 0;
        }
        resetPlayerLoopForNewYear(state);
        milestones = { ...flags };
        baseline = createYearBaseline(state, scores.length + 1);
      }
    }
    expect(scores).toHaveLength(2);
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(75);
    expect(state.date.year).toBeGreaterThanOrEqual(2028);
  });
});

describe("save migration", () => {
  it("loads v3 through v6 and round-trips a v7 year-start snapshot", () => {
    for (const version of [3, 4, 5, 6]) {
      const state = createGame(version + 3);
      delete state.story?.playerLoop;
      const meta = defaultFlowMeta();
      delete (meta as { gameOverDetail?: string | null }).gameOverDetail;
      const parsed = parseSlotPayload(
        JSON.stringify({
          version,
          savedAt: "2026-08-01T06:00:00.000Z",
          slotId: 0,
          meta,
          state,
        }),
      );
      expect(parsed?.version).toBe(SAVE_FORMAT_VERSION);
      expect(parsed?.yearStart ?? null).toBeNull();
      expect(parsed?.meta.gameOverDetail).toBeNull();
      expect(parsed?.state.story?.playerLoop?.waterStatus).toBe("due");
    }

    const state = createGame(70);
    const meta = defaultFlowMeta();
    meta.farmYear = 2;
    const snapshot = {
      savedAt: "2027-07-01T06:00:00.000Z",
      meta: { ...meta, farmYear: 2, gameOverReason: null, gameOverDetail: null },
      state,
    };
    const parsed = parseSlotPayload(
      JSON.stringify({
        version: 7,
        savedAt: "2028-03-01T06:00:00.000Z",
        slotId: 0,
        meta: { ...meta, gameOverReason: "bankrupt", gameOverDetail: "The cash ran out." },
        state: { ...state, cashNad: -30000 },
        yearStart: snapshot,
      }),
    );
    expect(parsed?.version).toBe(7);
    expect(parsed?.yearStart?.meta.farmYear).toBe(2);
    expect(parsed?.yearStart?.state.cashNad).toBeGreaterThan(0);
    expect(parsed?.state.cashNad).toBe(-30000);
  });
});
