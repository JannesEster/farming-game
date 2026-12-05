import { describe, expect, it } from "vitest";
import { createYearBaseline, buildYearEndReport, detectMilestones, evaluateFirstYearGoals, scoreFarm } from "../integration/goals";
import { CONFIG } from "./config";
import { expectedRainToDate, droughtWatchScore, tickDrought } from "./drought";
import { applySale, quoteSale } from "./economy";
import { formatNad } from "./format";
import { campDaysRemaining, dayScaleFor, moveAdvice } from "./grazing";
import { createRng } from "./rng";
import { censusSeasonTargetMm, dailyRainMm } from "./rainfall";
import { beginSaleConvoy, tickSaleConvoyRealtime } from "./sales";
import { acknowledgeWaterRound, ensurePlayerLoop, pumpWaterRound, startWaterRound } from "./playerLoop";
import { julyJobsBanner, julyWaterLine } from "./workGrid";
import { yearMoney, closeMonth } from "./seasonCycle";
import { createStoryState } from "./story";
import { buildWorkerHouse } from "./housing";
import { findCamp, createGame, stepDay, stepDayWithRain } from "./simulation";
import { STEP3C } from "./step3cConfig";
import { ensureAnimals, filterAnimals, TOLLY_BAND } from "./animals";
import { campDutyCounts } from "./yearFeel";
import { gameDaysInMonth } from "./calendar";

const OTJO_CENSUS_MEAN_MM = Math.round((548 + 287 + 503) / 3);

describe("one rain number", () => {
  it("keeps the farm card annual figure that is already in the repo", () => {
    const table = CONFIG.rain.monthlyMeanMm.slice(1).reduce((sum, mm) => sum + mm, 0);
    expect(table).toBe(446);
    expect(OTJO_CENSUS_MEAN_MM).toBe(446);
    expect(table).toBe(OTJO_CENSUS_MEAN_MM);
  });

  it("makes a played year average the same 446 mm", () => {
    const months = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6];
    let total = 0;
    const seeds = 40;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const rng = createRng(seed);
      for (const month of months) {
        const year = month >= 7 ? 2026 : 2027;
        for (let day = 1; day <= 3; day += 1) {
          total += dailyRainMm({ year, month, day, hour: 12 }, rng, CONFIG, 3);
        }
      }
    }
    const mean = total / seeds;
    expect(mean).toBeGreaterThan(446 * 0.8);
    expect(mean).toBeLessThan(446 * 1.2);
  });

  it("feeds soil the same millimetres the book records", () => {
    const state = createGame(15);
    const camp = findCamp(state, state.herd.campId);
    if (!camp) throw new Error("expected camp");
    camp.soilMoistureMm = 0;
    const beforeSeason = state.seasonRainMm;
    stepDayWithRain(state, 12);
    expect(state.seasonRainMm - beforeSeason).toBeCloseTo(12);
    expect(state.rainLog?.[state.rainLog.length - 1]?.mm).toBe(12);
    expect(camp.soilMoistureMm).toBeCloseTo(12 * CONFIG.rain.moistureRetention, 5);
    const eco = dayScaleFor(state);
    expect(eco).toBeGreaterThan(1);
    expect(camp.soilMoistureMm).not.toBeCloseTo(12 * eco * CONFIG.rain.moistureRetention, 1);
  });

  it("does not send a drought letter in November when the same rain is on track", () => {
    const state = createGame(16);
    state.story = createStoryState(state.herd.headCount);
    state.date = { year: 2026, month: 11, day: 3, hour: 6 };
    state.seasonRainMm = expectedRainToDate(state);
    tickDrought(state);
    expect(droughtWatchScore(state)).toBe(0);
    expect(state.story?.pendingCards.some((card) => card.kind === "drought" || card.title === "Late rains")).toBe(
      false,
    );

    state.seasonRainMm = 0;
    tickDrought(state);
    expect(droughtWatchScore(state)).toBeGreaterThan(CONFIG.story.droughtWatchThreshold);
    expect(state.story?.drought.warnedAt).toBeNull();
    expect(state.story?.pendingCards.some((card) => card.title === "Drought building")).toBe(false);
  });

  it("keeps the closed season total when July opens", () => {
    const state = createGame(17);
    state.date = { year: 2027, month: 6, day: 3, hour: 6 };
    state.seasonRainMm = 410;
    stepDayWithRain(state, 0);
    expect(state.date.month).toBe(7);
    expect(state.date.day).toBe(1);
    expect(state.seasonRainMm).toBe(0);
    expect(state.closedSeasonRainMm).toBe(410);
  });

  it("counts the closing day's rain in that year's total", () => {
    const state = createGame(17);
    state.date = { year: 2027, month: 6, day: 3, hour: 6 };
    state.seasonRainMm = 410;
    stepDayWithRain(state, 7);
    expect(state.closedSeasonRainMm).toBeCloseTo(417);
    expect(state.seasonRainMm).toBe(0);
  });

  it("draws every season inside the three census totals", () => {
    const seasons = CONFIG.rain.censusSeasonMm;
    expect(seasons).toEqual([548, 287, 503]);
    const min = Math.min(...seasons);
    const max = Math.max(...seasons);
    const mean = seasons.reduce((sum, mm) => sum + mm, 0) / seasons.length;
    let sum = 0;
    let dry = 0;
    const draws = 400;
    const dryMm = Math.min(...seasons);
    for (let i = 0; i < draws; i += 1) {
      const total = censusSeasonTargetMm((i + 0.5) / draws);
      expect(seasons).toContain(total);
      expect(total).toBeGreaterThanOrEqual(min - 1e-6);
      expect(total).toBeLessThanOrEqual(max + 1e-6);
      if (total === dryMm) dry += 1;
      sum += total;
    }
    expect(dry / draws).toBeGreaterThan(0.3);
    expect(dry / draws).toBeLessThan(0.36);
    expect(sum / draws).toBeGreaterThan(mean * 0.97);
    expect(sum / draws).toBeLessThan(mean * 1.03);
  });
});

describe("grazing pressure", () => {
  it("spends grass and then condition when the herd stays, and lets a rested camp recover", () => {
    const state = createGame(18);
    for (const camp of state.camps) camp.soilMoistureMm = 0;
    const home = findCamp(state, state.herd.campId);
    const away = state.camps.find((camp) => camp.id !== state.herd.campId);
    if (!home || !away) throw new Error("expected two camps");
    const startGrass = home.standingDmKgPerHa;
    const startCondition = state.herd.condition;
    for (let day = 0; day < 16; day += 1) stepDayWithRain(state, 0);
    expect(home.standingDmKgPerHa).toBeLessThan(startGrass - 40);
    expect(state.herd.condition).toBeLessThan(startCondition);

    const low = home.standingDmKgPerHa;
    const awayBefore = away.standingDmKgPerHa;
    state.herd.campId = away.id;
    state.herd.daysInCamp = 0;
    state.herd.transit = null;
    home.soilMoistureMm = 0;
    for (let day = 0; day < 6; day += 1) stepDayWithRain(state, 18);
    expect(home.standingDmKgPerHa).toBeGreaterThan(low + 15);
    expect(away.standingDmKgPerHa).toBeLessThan(awayBefore);
    expect(home.playerGrazed).toBe(true);
    expect(home.id).not.toBe(state.herd.campId);
  });

  it("uses one days-left number for the grass line and due to move", () => {
    const state = createGame(19);
    const camp = findCamp(state, state.herd.campId);
    if (!camp) throw new Error("expected camp");
    const scale = dayScaleFor(state);
    const daysLeft = campDaysRemaining(state.herd, camp, state.date, CONFIG, scale);
    const advice = moveAdvice(state.herd, camp, state.date, CONFIG, scale);
    const duty = campDutyCounts(state);
    expect(advice.shouldWarn).toBe(daysLeft < 2);
    expect(duty.due > 0).toBe(daysLeft < 2);

    camp.standingDmKgPerHa = 0;
    state.herd.daysInCamp = 0;
    const bareDays = campDaysRemaining(state.herd, camp, state.date, CONFIG, scale);
    const bareAdvice = moveAdvice(state.herd, camp, state.date, CONFIG, scale);
    const bareDuty = campDutyCounts(state);
    expect(bareDays).toBeLessThan(2);
    expect(bareAdvice.shouldWarn).toBe(true);
    expect(bareDuty.due).toBe(1);
  });
});

describe("year card truth", () => {
  it("formats a loss as -N$ and can score well below 100", () => {
    expect(formatNad(-330413)).toBe("-N$330,413");
    expect(formatNad(12500)).toBe("N$12,500");
    expect(formatNad(-330413)).not.toContain("N$-");

    const state = createGame(20);
    const baseline = createYearBaseline(state, 1);
    state.herd.condition = 30;
    state.cashNad = baseline.cashNad * 0.35;
    const milestones = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };
    const goals = evaluateFirstYearGoals(state, baseline);
    const scored = scoreFarm(state, goals, milestones, baseline);
    expect(scored.score).toBeLessThan(60);
    expect(scored.score).toBeLessThan(100);

    const held = createGame(21);
    const heldBase = createYearBaseline(held, 1);
    held.herd.headCount += 1;
    const loop = ensurePlayerLoop(held);
    loop.saleIncomeBeforeMayNad = loop.aims.rains.costTargetNad;
    loop.aims.rains.salesNad = loop.aims.rains.costTargetNad;
    loop.lickMatched = 1;
    loop.lickMissed = 0;
    const perfect = scoreFarm(
      held,
      evaluateFirstYearGoals(held, heldBase),
      { restCamp: true, sellBeforeDrought: true, keepWaterRunning: true },
      heldBase,
    );
    expect(perfect.score).toBe(100);

    const unpaidOnly = scoreFarm(
      held,
      evaluateFirstYearGoals(held, heldBase),
      milestones,
      heldBase,
    );
    expect(unpaidOnly.score).toBe(100 - 3 * CONFIG.score.unpaidMilestonePenalty);
    expect(unpaidOnly.score).toBeLessThan(100);
  });

  it("matches the year ledger to the cash that actually moved", () => {
    const state = createGame(22);
    const start = state.cashNad;
    const built = buildWorkerHouse(state);
    expect(built.ok).toBe(true);
    state.date.day = gameDaysInMonth(state);
    closeMonth(state);
    const books = yearMoney(state);
    expect(books.expenseNad).toBeGreaterThan(0);
    expect(books.netNad).toBeCloseTo(state.cashNad - start, 0);
    state.closedSeasonRainMm = 400;
    state.date = { year: 2027, month: 7, day: 1, hour: 6 };
    state.cashNad = start - 50000;
    const report = buildYearEndReport(
      state,
      1,
      createYearBaseline({ ...state, cashNad: start, herd: { ...state.herd } }, 1),
      { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false },
      { bankrupt: false, herdLost: false },
    );
    const text = report.summaryLines.join(" ");
    expect(text).toContain("-N$50,000");
    expect(text).not.toMatch(/N\$-/);
    expect(text).toContain("Rain this year 400 mm");
    expect(text).toContain("Income");
    expect(text).toContain("Spend");
    expect(text).toContain("Herd sale value");
    expect(text).toContain("Cost");
    const missed = report.milestoneResults.find((row) => row.id === "sellBeforeDrought");
    const done = report.milestoneResults.find((row) => row.id === "restCamp");
    expect(missed?.note.startsWith("Missed.")).toBe(true);
    expect(missed?.note).toContain(`Cost ${CONFIG.score.unpaidMilestonePenalty} points`);
    expect(missed?.note).toContain("weaners and culls");
    expect(done?.note.startsWith("Missed.")).toBe(true);
    expect(julyJobsBanner()).toContain("weaners and culls");
    expect(julyJobsBanner()).toContain("Check water");
    expect(julyJobsBanner()).toContain("earns");
    expect(julyJobsBanner()).toContain(String(CONFIG.score.missedGoalPenalty));
  });

  it("does not tick a rest just because the farm opened with a windmill", () => {
    const state = createGame(23);
    const flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };
    const next = detectMilestones(state, flags);
    expect(next.restCamp).toBe(false);
    expect(state.features.some((feature) => feature.kind === "windmill")).toBe(true);
  });

  it("does not tick water checks from the standing order until the player finishes a round", () => {
    const flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };
    const on = createGame(40);
    expect(on.date.month).toBe(8);
    expect(on.story?.workGrid?.check_water).toBe(2);
    expect(detectMilestones(on, flags).keepWaterRunning).toBe(false);
    expect(julyWaterLine()).toContain("finish a round");
    expect(julyWaterLine()).toContain("dry");
  });
});

function runPlayedYear(seed: number, mode: "stay" | "rotate") {
  const state = createGame(seed);
  const baseline = createYearBaseline(state, 1);
  const homeId = state.herd.campId;
  let flags = { restCamp: false, sellBeforeDrought: false, keepWaterRunning: false };
  let guard = 0;
  while (guard < 80) {
    guard += 1;
    if (guard > 1 && state.date.month === 7 && state.date.day === 1) break;
    if (state.story?.playerLoop?.waterStatus === "due" || !state.story?.playerLoop) {
      if (startWaterRound(state).ok) {
        pumpWaterRound(state, 100000);
        acknowledgeWaterRound(state);
      }
    }
    if (mode === "rotate") {
      const scale = dayScaleFor(state);
      const here = findCamp(state, state.herd.campId);
      const left = here ? campDaysRemaining(state.herd, here, state.date, CONFIG, scale) : 0;
      if (!here || left < 2) {
        let best = here;
        let bestDays = left;
        for (const camp of state.camps) {
          if (!best || camp.id === best.id) continue;
          const days = campDaysRemaining({ ...state.herd, daysInCamp: 0 }, camp, state.date, CONFIG, scale);
          if (days > bestDays) {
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
    }
    stepDay(state);
    flags = detectMilestones(state, flags);
  }
  const home = findCamp(state, homeId);
  const scored = scoreFarm(state, evaluateFirstYearGoals(state, baseline), flags, baseline);
  return {
    date: { ...state.date },
    condition: state.herd.condition,
    head: state.herd.headCount,
    cash: state.cashNad,
    rain: state.closedSeasonRainMm ?? state.seasonRainMm,
    homeGrass: home?.standingDmKgPerHa ?? 0,
    homePeak: home?.peakDmKgPerHa ?? 1,
    score: scored.score,
    rating: scored.rating,
    flags,
  };
}

describe("a stayed year and a rotated year", () => {
  it("ends with different grass, condition, and a stay score under 100", () => {
    const stay = runPlayedYear(31, "stay");
    const moved = runPlayedYear(31, "rotate");
    expect(stay.date).toEqual({ year: 2027, month: 7, day: 1, hour: 6 });
    expect(moved.date).toEqual(stay.date);
    expect(stay.condition).toBeGreaterThan(1);
    expect(moved.condition).toBeGreaterThan(stay.condition + 5);
    expect(stay.homeGrass / stay.homePeak).toBeLessThan(moved.homeGrass / moved.homePeak);
    expect(stay.head).toBeGreaterThan(0);
    expect(moved.rain).toBeCloseTo(stay.rain, 5);
    expect(moved.score).toBeGreaterThan(stay.score);
    expect(stay.score).toBeLessThan(100);
    const min = Math.min(...CONFIG.rain.censusSeasonMm);
    const max = Math.max(...CONFIG.rain.censusSeasonMm);
    expect(moved.rain).toBeGreaterThanOrEqual(min - 0.2);
    expect(moved.rain).toBeLessThanOrEqual(max + 0.2);
  });

  it("does not open the stock farm on a near zero rain year", () => {
    const min = Math.min(...CONFIG.rain.censusSeasonMm);
    const max = Math.max(...CONFIG.rain.censusSeasonMm);
    for (const seed of [CONFIG.worldSeed, 1, 8, 42]) {
      const played = runPlayedYear(seed, "stay");
      expect(played.rain).toBeGreaterThanOrEqual(min - 0.2);
      expect(played.rain).toBeLessThanOrEqual(max + 0.2);
      expect(played.rain).toBeGreaterThan(100);
    }
  });
});

describe("a sale before May", () => {
  it("counts a paid sale even after calving puts the herd back over the start", () => {
    const state = createGame(26);
    state.date = { year: 2026, month: 11, day: 2, hour: 8 };
    const line = quoteSale(state, "tolly", 1, "auction");
    expect("totalNad" in line).toBe(true);
    if (!("totalNad" in line)) return;
    applySale(state, line);
    state.herd.headCount = CONFIG.herd.headCount + 10;
    const flags = detectMilestones(state, {
      restCamp: false,
      sellBeforeDrought: false,
      keepWaterRunning: false,
    });
    expect(flags.sellBeforeDrought).toBe(true);

    const late = createGame(27);
    late.date = { year: 2027, month: 5, day: 2, hour: 8 };
    const lateLine = quoteSale(late, "tolly", 1, "auction");
    expect("totalNad" in lateLine).toBe(true);
    if (!("totalNad" in lateLine)) return;
    applySale(late, lateLine);
    const lateFlags = detectMilestones(late, {
      restCamp: false,
      sellBeforeDrought: false,
      keepWaterRunning: false,
    });
    expect(lateFlags.sellBeforeDrought).toBe(true);
    expect(late.story?.soldBeforeDryPinch).toBe(true);
  });
});

describe("one tolly table", () => {
  it("generates tollies inside config.cattle and the herd filter uses that band", () => {
    expect("tollyWeightMaxKg" in STEP3C).toBe(false);
    expect("tollyWeightMinKg" in STEP3C).toBe(false);
    const state = createGame(24);
    ensureAnimals(state);
    const tollies = (state.story?.animals ?? []).filter((animal) => animal.stockClass === "tolly");
    expect(tollies.length).toBeGreaterThan(0);
    expect(filterAnimals(state.story?.animals ?? [], TOLLY_BAND)).toEqual(tollies);
    for (const animal of tollies) {
      expect(animal.weightKg).toBeGreaterThanOrEqual(CONFIG.cattle.tollyWeightMinKg);
      expect(animal.weightKg).toBeLessThanOrEqual(CONFIG.cattle.tollyWeightMaxKg);
      expect(animal.weightKg).toBeLessThan(CONFIG.cattle.stoorWeightMinKg);
    }
  });
});

describe("sale head count", () => {
  it("keeps the head count until the sale is paid, and says why a sale is refused", () => {
    const state = createGame(25);
    const before = state.herd.headCount;
    const refused = quoteSale(state, "pregnant_heifer", 2, "auction");
    expect("reason" in refused).toBe(true);
    if ("reason" in refused) {
      expect(refused.reason.toLowerCase()).toContain("pregnant heifers");
      expect(refused.reason.toLowerCase()).toMatch(/no pregnant heifers|have \d+ pregnant heifers/);
    }
    expect(state.herd.headCount).toBe(before);
    const line = quoteSale(state, "tolly", 1, "auction");
    expect("reason" in line).toBe(false);
    if ("reason" in line) return;
    const began = beginSaleConvoy(state, "tolly", 1, "auction", line);
    expect(began.ok).toBe(true);
    expect(state.herd.headCount).toBe(before);
    if (state.story?.saleConvoy) {
      state.story.saleConvoy.phase = "truck_depart";
      state.story.saleConvoy.phaseProgress = 0;
    }
    tickSaleConvoyRealtime(state, 1_000_000, 1);
    expect(state.story?.saleConvoy?.paid).toBe(true);
    expect(state.herd.headCount).toBe(before - 1);
  });
});
