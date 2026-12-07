import { describe, expect, it } from "vitest";
import { dayStepsThisFrame, isSimBlocked, playerPromptBlocksClock, sheetHidesPrompt, transitMayAdvance, waterCardWaits } from "./simGate";

const clear = {
  tutorialHolding: false,
  eventCard: false,
  yearEnd: false,
  gameOver: false,
  market: false,
  startOrPicker: false,
  playerPrompt: false,
};

describe("sim gate", () => {
  it("runs only when every blocker is closed", () => {
    expect(isSimBlocked(clear)).toBe(false);
  });

  it.each([
    "tutorialHolding",
    "eventCard",
    "yearEnd",
    "gameOver",
    "market",
    "startOrPicker",
    "playerPrompt",
  ] as const)("pauses the clock while %s is open", (key) => {
    expect(isSimBlocked({ ...clear, [key]: true })).toBe(true);
  });

  it("does not tick days or bank time while a popup is open", () => {
    const held = dayStepsThisFrame({
      blocked: true,
      speed: "x3",
      bankMs: 500,
      deltaMs: 10_000,
      intervalMs: 120,
      maxFrameMs: 200,
      maxDays: 3,
    });
    expect(held).toEqual({ bankMs: 0, days: 0 });
  });

  it("resumes at the speed that was already selected", () => {
    const play = dayStepsThisFrame({
      blocked: false,
      speed: "x1",
      bankMs: 0,
      deltaMs: 1000,
      intervalMs: 1000,
      maxFrameMs: 1000,
      maxDays: 3,
    });
    const fast = dayStepsThisFrame({
      blocked: false,
      speed: "x3",
      bankMs: 0,
      deltaMs: 1000,
      intervalMs: 120,
      maxFrameMs: 1000,
      maxDays: 3,
    });
    expect(play.days).toBe(1);
    expect(fast.days).toBe(3);
    expect(transitMayAdvance(false, "x2")).toBe(true);
    expect(transitMayAdvance(true, "x2")).toBe(false);
    expect(transitMayAdvance(false, "pause")).toBe(false);
  });

  it("lets the top speed keep running while a water round is on screen", () => {
    expect(playerPromptBlocksClock("x1", "water")).toBe(true);
    expect(playerPromptBlocksClock("x2", "water")).toBe(true);
    expect(playerPromptBlocksClock("x3", "water")).toBe(false);
    expect(playerPromptBlocksClock("x3", "warning")).toBe(true);
    expect(playerPromptBlocksClock("x3", "lick")).toBe(true);
    expect(playerPromptBlocksClock("x3", null)).toBe(false);
  });

  it("hides the player card while a sheet or the year card is open", () => {
    const closed = { market: false, ops: false, yearEnd: false, gameOver: false, eventCard: false };
    expect(sheetHidesPrompt(closed)).toBe(false);
    expect(sheetHidesPrompt({ ...closed, market: true })).toBe(true);
    expect(sheetHidesPrompt({ ...closed, ops: true })).toBe(true);
    expect(sheetHidesPrompt({ ...closed, yearEnd: true })).toBe(true);
    expect(sheetHidesPrompt({ ...closed, gameOver: true })).toBe(true);
    expect(sheetHidesPrompt({ ...closed, eventCard: true })).toBe(true);
    expect(waterCardWaits(true, false)).toBe(true);
    expect(waterCardWaits(false, true)).toBe(true);
    expect(waterCardWaits(false, false)).toBe(false);
  });
});
