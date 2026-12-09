import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { applySale, monthlyOperatingCosts, quoteSale } from "./economy";
import { realMsPerGameHour, type DayLengthSeconds } from "./clock";
import { queueHusbandryWarnings } from "./consequences";
import { LETTER_INBOX_CAP } from "./notifications";
import { beginSaleConvoy, tickSaleConvoyRealtime } from "./sales";
import { formatNad } from "./format";
import { cashAfterPurchase, generateFarmOffers } from "../picker/generateOffers";
import { stateFromOfferCard } from "../integration/pickerAdapter";
import { buildYearEndReport, createYearBaseline } from "../integration/goals";
import { campDaysRemaining, dayScaleFor } from "./grazing";
import { findCamp, createGame, stepDay } from "./simulation";
import { resetPlayerLoopForNewYear } from "./playerLoop";
import { detectMilestones } from "../integration/goals";
import { defaultFlowMeta } from "../integration/metaDefaults";
import { parseSlotPayload, SAVE_FORMAT_VERSION } from "../integration/saveSlots";
import { yearlyOfftake } from "./offtake";
import {
  acknowledgeWaterRound,
  activePrompt,
  bookedSalesNad,
  chooseSeasonLick,
  cutMonthlyBill,
  declineWaterRound,
  dismissWarning,
  failureOutlook,
  finalizeYearAims,
  gameOverText,
  noDash,
  pumpWaterRound,
  seasonAimLine,
  settleHiredWaterRound,
  startWaterRound,
  suggestSale,
  tickPlayerLoop,
  waterApproachFrom,
  waterYearLine,
  yearAimLines,
} from "./playerLoop";
import { freshDailyPlay, julyJobsBanner, tickDailyGoal } from "./workGrid";
import type { GameState } from "./types";

const flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };

function sellCarefulOfftake(state: GameState): void {
  if (state.date.month !== 5 || state.date.day !== 2) return;
  const offer = yearlyOfftake(state);
  for (const line of offer.lines) {
    const quote = quoteSale(state, line.stockClass, line.count, "auction");
    if ("totalNad" in quote) applySale(state, quote);
  }
}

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

  it("marks the sale aim met when this year's weaners and culls cover the year", () => {
    const missed = createGame(44);
    missed.date = { ...missed.date, month: 5, day: 2 };
    tickPlayerLoop(missed);
    finalizeYearAims(missed);
    expect(missed.story?.playerLoop?.aims.rains.met).toBe(false);
    const missedCard = yearAimLines(missed).find((row) => row.id === "saleBeforeMay");
    expect(missedCard?.label).toContain("weaners and culls");
    expect(noDash(missedCard?.label ?? "")).toBe(true);

    const met = createGame(45);
    met.date = { ...met.date, month: 5, day: 2 };
    tickPlayerLoop(met);
    const offer = yearlyOfftake(met);
    expect(offer.head).toBeGreaterThan(0);
    expect(offer.cashNad).toBeGreaterThanOrEqual(offer.yearBillNad);
    for (const line of offer.lines) {
      const quote = quoteSale(met, line.stockClass, line.count, "auction");
      if ("totalNad" in quote) applySale(met, quote);
    }
    tickPlayerLoop(met);
    finalizeYearAims(met);
    expect(met.story?.playerLoop?.aims.rains.met).toBe(true);
    const card = yearAimLines(met).find((row) => row.id === "saleBeforeMay");
    expect(card?.met).toBe(true);
    expect(card?.detail).toContain("Sold");
    expect(noDash(card?.detail ?? "")).toBe(true);
    expect(noDash(card?.label ?? "")).toBe(true);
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
      expect(prompt.body).toContain("weaners and culls");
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
      sellCarefulOfftake(state);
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
    expect(parsed?.version).toBe(SAVE_FORMAT_VERSION);
    expect(parsed?.yearStart?.meta.farmYear).toBe(2);
    expect(parsed?.yearStart?.state.cashNad).toBeGreaterThan(0);
    expect(parsed?.state.cashNad).toBe(-30000);
  });
});

function realMinutesBetweenWaterRounds(dayLength: DayLengthSeconds, speed: number): number {
  let dayMs = 0;
  for (let hour = 0; hour < 24; hour += 1) dayMs += realMsPerGameHour(hour, dayLength);
  return (dayMs * CONFIG.play.waterRoundIntervalDays) / speed / 60000;
}

describe("review fixes", () => {
  it("spaces water rounds further apart than a couple of real minutes at every speed", () => {
    for (const dayLength of [180, 240, 300] as const) {
      expect(realMinutesBetweenWaterRounds(dayLength, 1)).toBeGreaterThan(2);
      expect(realMinutesBetweenWaterRounds(dayLength, 2)).toBeGreaterThan(2);
      expect(realMinutesBetweenWaterRounds(dayLength, 3)).toBeGreaterThan(2);
    }
  });

  it("starts the water walk where the farmer is, not on the trough", () => {
    const state = createGame(80);
    state.date = { ...state.date, hour: 10 };
    const started = startWaterRound(state);
    expect(started.ok).toBe(true);
    const loop = state.story?.playerLoop;
    const farmer = state.story?.farmerPresence;
    if (!loop || !farmer) throw new Error("missing loop");
    expect(Math.hypot(farmer.tileX - loop.waterFromX, farmer.tileY - loop.waterFromY)).toBeLessThan(1.5);
    expect(loop.waterLengthM ?? 0).toBeGreaterThan(CONFIG.play.waterApproachTiles);
    const far = waterApproachFrom({ x: 0, y: 0 }, { x: 100, y: 0 }, CONFIG.play.waterApproachTiles);
    expect(far.x).toBeCloseTo(100 - CONFIG.play.waterApproachTiles, 5);
    const start = { x: farmer.tileX, y: farmer.tileY };
    pumpWaterRound(state, 80);
    const step = Math.hypot(farmer.tileX - start.x, farmer.tileY - start.y);
    expect(step).toBeGreaterThan(1);
    if (loop.waterStatus === "walking") expect(step).toBeLessThan((loop.waterLengthM ?? 1) * 0.85);
  });

  it("charges a dry skip harder than a rainy one, and one skip does not empty the herd", () => {
    const dry = createGame(81);
    dry.date = { ...dry.date, month: 8 };
    const dryHead = dry.herd.headCount;
    const dryBefore = dry.herd.condition;
    declineWaterRound(dry);
    expect(dry.herd.headCount).toBe(dryHead);
    expect(dryBefore - dry.herd.condition).toBeCloseTo(CONFIG.play.missedWaterRoundConditionDry, 5);
    expect(dry.herd.condition).toBeGreaterThan(CONFIG.story.deathMaxCondition);

    const wet = createGame(82);
    wet.date = { ...wet.date, month: 1 };
    const wetBefore = wet.herd.condition;
    declineWaterRound(wet);
    expect(wetBefore - wet.herd.condition).toBeCloseTo(CONFIG.play.missedWaterRoundCondition, 5);
    expect(CONFIG.play.missedWaterRoundConditionDry).toBeGreaterThan(CONFIG.play.missedWaterRoundCondition);
  });

  it("lets a hired farmhand finish the round without a miss", () => {
    const state = createGame(83);
    const unpaid = monthlyOperatingCosts(state).total;
    state.story!.farmhand.hired = true;
    const paid = monthlyOperatingCosts(state).total;
    const wage = CONFIG.crewUpkeep.workerCashWageNadPerMonth + CONFIG.crewUpkeep.workerRationNadPerMonth;
    expect(paid - unpaid).toBeGreaterThanOrEqual(0);
    expect(paid - unpaid).toBeLessThan(wage);
    const before = state.herd.condition;
    expect(settleHiredWaterRound(state)).toBe(true);
    expect(state.story?.playerLoop?.waterRoundsDone).toBe(1);
    expect(state.story?.playerLoop?.waterRoundsMissed).toBe(0);
    expect(state.herd.condition).toBe(before);
    expect(activePrompt(state)?.kind).not.toBe("water");
    expect(state.story?.lastDailyNote).toContain("Farmhand");
  });

  it("updates the sale aim when the cheque is paid, and a second confirm does not pay twice", () => {
    const state = createGame(84);
    state.date = { ...state.date, month: 4, day: 2 };
    tickPlayerLoop(state);
    const beforeSales = bookedSalesNad(state);
    const quote = quoteSale(state, "tolly", 2, "auction");
    expect("totalNad" in quote).toBe(true);
    if (!("totalNad" in quote)) return;
    const cash = state.cashNad;
    const head = state.herd.headCount;
    const first = beginSaleConvoy(state, "tolly", 2, "auction", quote);
    expect(first.ok).toBe(true);
    const second = beginSaleConvoy(state, "tolly", 2, "auction", quote);
    expect(second.ok).toBe(false);
    expect(state.herd.headCount).toBe(head);
    const convoy = state.story?.saleConvoy;
    if (!convoy) throw new Error("missing convoy");
    convoy.phase = "truck_depart";
    convoy.phaseProgress = 0;
    tickSaleConvoyRealtime(state, 1_000_000, 1);
    expect(state.story?.saleConvoy?.paid).toBe(true);
    expect(state.cashNad).toBeCloseTo(cash + quote.totalNad, 0);
    expect(bookedSalesNad(state)).toBeCloseTo(beforeSales + quote.totalNad, 0);
    expect(seasonAimLine(state)).toContain(formatNad(Math.round(beforeSales + quote.totalNad)));
    const paidCash = state.cashNad;
    const booked = bookedSalesNad(state);
    tickSaleConvoyRealtime(state, 1_000_000, 1);
    expect(state.cashNad).toBe(paidCash);
    expect(bookedSalesNad(state)).toBe(booked);
    expect(state.herd.headCount).toBeLessThan(head);
  });

  it("does not bring the same trouble card back the next morning", () => {
    const state = createGame(85);
    const bill = monthlyOperatingCosts(state).total;
    state.cashNad = bill * 3.2;
    tickPlayerLoop(state);
    const first = activePrompt(state);
    expect(first?.kind).toBe("warning");
    if (first?.kind !== "warning") return;
    dismissWarning(state, first.key);
    expect(activePrompt(state)?.kind).not.toBe("warning");
    stepDay(state);
    stepDay(state);
    const again = activePrompt(state);
    const shown = again?.kind === "warning" ? again.key : null;
    expect(shown).not.toBe(first.key);
  });

  it("keeps letters to a handful and does not stack worn camps", () => {
    const state = createGame(86);
    for (let day = 0; day < 48; day += 1) stepDay(state);
    const letters = state.notifications?.letters ?? [];
    expect(letters.length).toBeLessThanOrEqual(LETTER_INBOX_CAP);
    expect(letters.length).toBeGreaterThan(0);
    expect(new Set(letters.map((letter) => letter.title)).size).toBe(letters.length);

    const camps = state.camps.filter((camp) => camp.id >= 0);
    state.herd.campId = camps[0]!.id;
    state.herd.daysInCamp = 999;
    queueHusbandryWarnings(state);
    state.herd.campId = camps[1]!.id;
    state.herd.daysInCamp = 999;
    queueHusbandryWarnings(state);
    const worn = (state.notifications?.alerts ?? []).filter((alert) => alert.key.startsWith("worn-"));
    expect(worn).toHaveLength(1);
    expect(worn[0]?.key).toBe(`worn-${camps[1]!.id}`);
  });

  it("skipping every water round is clearly worse than doing them, and the herd is still there", () => {
    const play = (skipWater: boolean): { score: number; condition: number; head: number; cash: number } => {
      const card = generateFarmOffers(88021).find((offer) => offer.id === "otjozondjupa-ranch");
      if (!card) throw new Error("missing offer");
      const state = stateFromOfferCard(card);
      state.cashNad = cashAfterPurchase(card.askingPriceNad);
      let baseline = createYearBaseline(state, 1);
      let milestones = { ...flags };
      let score = 0;
      for (let guard = 0; guard < 40; guard += 1) {
        const loop = state.story?.playerLoop;
        if (!skipWater && (!loop || loop.waterStatus === "due")) finishDueRound(state);
        if (skipWater && loop && (loop.waterStatus === "due" || loop.waterStatus === "walking")) {
          declineWaterRound(state);
        }
        if (state.story?.playerLoop?.lickStatus === "due") {
          chooseSeasonLick(
            state,
            state.date.month >= 5 && state.date.month <= 10 ? "winter_protein_urea" : "summer_phosphate_p12",
          );
        }
        sellCarefulOfftake(state);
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
          const report = buildYearEndReport(state, 1, baseline, milestones, { bankrupt: false, herdLost: false });
          score = report.score;
          return {
            score,
            condition: state.herd.condition,
            head: state.herd.headCount,
            cash: state.cashNad,
          };
        }
      }
      throw new Error("year did not finish");
    };

    const careful = play(false);
    const skipped = play(true);
    expect(careful.score).toBeGreaterThanOrEqual(75);
    expect(careful.condition).toBeGreaterThan(CONFIG.story.breedingResumeCondition);
    expect(skipped.score).toBeLessThan(75);
    expect(skipped.score).toBeLessThan(careful.score - 15);
    expect(skipped.condition).toBeLessThan(careful.condition - 20);
    expect(skipped.condition).toBeGreaterThan(CONFIG.story.deathMaxCondition);
    expect(skipped.head).toBeGreaterThan(60);
    expect(skipped.cash).toBeGreaterThan(0);
  });
});
