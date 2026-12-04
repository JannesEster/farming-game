import { describe, expect, it } from "vitest";
import { createGame } from "../sim/simulation";
import { ensurePlayerLoop } from "../sim/playerLoop";
import {
  buildYearEndReport,
  createYearBaseline,
  evaluateFirstYearGoals,
  scoreFarm,
} from "./goals";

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
});
