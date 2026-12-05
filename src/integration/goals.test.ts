import { describe, expect, it } from "vitest";
import { CONFIG } from "../sim/config";
import { createGame } from "../sim/simulation";
import { ensurePlayerLoop } from "../sim/playerLoop";
import {
  buildYearEndReport,
  createYearBaseline,
  evaluateFirstYearGoals,
  scoreFarm,
} from "./goals";

const metMilestones = { restCamp: true, sellBeforeDrought: true, keepWaterRunning: true };

function metAims(state: ReturnType<typeof createGame>): void {
  const loop = ensurePlayerLoop(state);
  for (const aim of [loop.aims.late_dry, loop.aims.rains, loop.aims.early_dry]) {
    aim.locked = true;
    aim.met = true;
    aim.lowCondition = 80;
  }
  loop.lickMatched = 1;
  loop.lickMissed = 0;
  loop.aims.rains.salesNad = loop.aims.rains.costTargetNad + 1;
}

describe("goals and farm score", () => {
  it("scores the dry aim on the condition line", () => {
    const state = createGame(42);
    const baseline = createYearBaseline(state, 1);
    const loop = ensurePlayerLoop(state);
    loop.aims.late_dry.lowCondition = 40;
    loop.aims.late_dry.locked = false;
    const low = evaluateFirstYearGoals(state, baseline).find((row) => row.id === "lateDry");
    expect(low?.met).toBe(false);
    expect(low?.label).toContain("55");
  });

  it("misses the sale aim when nothing has been sold", () => {
    const state = createGame(42);
    const baseline = createYearBaseline(state, 1);
    const results = evaluateFirstYearGoals(state, baseline);
    const sale = results.find((row) => row.id === "saleBeforeMay");
    expect(sale?.met).toBe(false);
    expect(sale?.detail).toContain("Sold");
  });

  it("builds a year-end report with rating", () => {
    const state = createGame(99);
    const baseline = createYearBaseline(state, 1);
    const milestones = {
      restCamp: true,
      sellBeforeDrought: false,
      keepWaterRunning: true,
    };
    const report = buildYearEndReport(state, 1, baseline, milestones, {
      bankrupt: false,
      herdLost: false,
    });
    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.score).toBeLessThanOrEqual(100);
    expect(["Struggling", "Steady", "Thriving"]).toContain(report.rating);
    const { rating, score } = scoreFarm(state, report.goalResults, milestones, baseline);
    expect(score).toBe(report.score);
    expect(rating).toBe(report.rating);
  });

  it("scores condition under 10 below 40, and does not rise when condition and the herd both fall", () => {
    const state = createGame(7);
    metAims(state);
    const baseline = createYearBaseline(state, 1);
    state.herd.condition = 9;
    const thin = scoreFarm(state, evaluateFirstYearGoals(state, baseline), metMilestones, baseline);
    expect(thin.score).toBeLessThan(40);
    expect(CONFIG.score.missedGoalPenalty).toBe(25);
    expect(CONFIG.score.unpaidMilestonePenalty).toBe(8);

    const again = createYearBaseline(state, 2);
    state.herd.condition = 3;
    state.herd.headCount = Math.max(0, again.headCount - 8);
    const worse = scoreFarm(state, evaluateFirstYearGoals(state, again), metMilestones, again);
    expect(worse.score).toBeLessThan(40);
    expect(worse.score).toBeLessThanOrEqual(thin.score);
  });
});
