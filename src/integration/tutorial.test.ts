import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIRST_YEAR_GOALS, MILESTONE_LABELS } from "./goals";
import { TUTORIAL_STEPS, advanceTutorial, freshTutorial } from "./tutorial";

const proseDash = /\u2013|\u2014|\s-\s/;

describe("tutorial progress", () => {
  it("counts a tap on one animal as selecting the herd", () => {
    const source = readFileSync("src/render/FarmScene.ts", "utf8");
    const start = source.indexOf("private toggleAnimal");
    const end = source.indexOf("private applyAnimalFilter");
    expect(start).toBeGreaterThan(0);
    expect(source.slice(start, end)).toContain('notifySim("herdSelected")');
  });

  it("advances only the step the player is on", () => {
    let progress = freshTutorial();
    progress = advanceTutorial(progress, "sellAtMarket");
    expect(progress.currentStepId).toBe("selectHerd");
    progress = advanceTutorial(progress, "selectHerd");
    expect(progress.currentStepId).toBe("moveToRestedCamp");
    expect(progress.completed).toBe(false);
  });

  it("keeps dashes out of tutorial and year end lines", () => {
    for (const step of TUTORIAL_STEPS) {
      expect(step.title).not.toMatch(proseDash);
      expect(step.body).not.toMatch(proseDash);
    }
    for (const goal of FIRST_YEAR_GOALS) expect(goal.label).not.toMatch(proseDash);
    for (const label of Object.values(MILESTONE_LABELS)) expect(label).not.toMatch(proseDash);
  });

  it("names 3x and the number keys, not a Fast button or an F key", () => {
    const tutorial = TUTORIAL_STEPS.map((step) => `${step.title}\n${step.body}`).join("\n");
    expect(tutorial).toMatch(/3x/);
    expect(tutorial).not.toMatch(/\bFast\b/);
    expect(tutorial).not.toMatch(/\bF key\b/);
    const readme = readFileSync("README.md", "utf8");
    const testing = readFileSync("TESTING.md", "utf8");
    for (const text of [readme, testing]) {
      expect(text).not.toMatch(/\bFast\b/);
      expect(text).not.toMatch(/F is fast/);
      expect(text).toMatch(/3x/);
      expect(text).toMatch(/4 is 3x|4 are pause, 1x, 2x, and 3x/);
    }
  });
});
