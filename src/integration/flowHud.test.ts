// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { tickRanchClock } from "../sim/clock";
import { stepDay } from "../sim/simulation";
import { farmSceneHandoff, getGameFlow } from "./GameFlowService";
import type { Hud } from "../render/hud";
import { stateFromOfferCard } from "./pickerAdapter";
import { generateFarmOffers } from "../picker/generateOffers";
import { getActiveSlotId, readSlot, SAVE_FORMAT_VERSION } from "./saveSlots";

describe("merged flow paths", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not stack toast listeners when the farm scene attaches twice", () => {
    const flow = getGameFlow();
    const hints: string[] = [];
    const hud = {
      setHint: (message: string) => hints.push(message),
      holdToasts: () => {},
      releaseToasts: () => {},
    } as unknown as Hud;
    flow.attachFarmHud(hud);
    flow.attachFarmHud(hud);
    flow.bus.toast("Walking to Camp 3.");
    expect(hints).toEqual(["Walking to Camp 3."]);
  });

  it("does not publish a second month review on the opening day", () => {
    const flow = getGameFlow();
    const events: string[] = [];
    flow.bus.subscribe((event) => {
      if (event.type === "toast") events.push(event.message);
      if (event.type === "monthEnd") events.push("monthEnd");
    });
    const card = generateFarmOffers(88001).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    events.length = 0;
    flow.onSimDayAdvanced(state);
    expect(events.filter((event) => event === "monthEnd" || event.includes("Month in review"))).toEqual([]);
    expect(flow.getPhase()).toBe("playing");
  });

  it("opens the year-end review when the date reaches 1 July", () => {
    const flow = getGameFlow();
    const card = generateFarmOffers(88001).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    state.date = { year: 2027, month: 7, day: 1, hour: 6 };
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("yearEndReview");
  });

  it("leaves a running farm scene alone when the next season starts", () => {
    expect(farmSceneHandoff({ active: true, paused: false, pending: false })).toBe("leave");
    expect(farmSceneHandoff({ active: true, paused: true, pending: false })).toBe("resume");
    // Phaser's paused scene reports active: false. That still resumes.
    expect(farmSceneHandoff({ active: false, paused: true, pending: false })).toBe("resume");
    expect(farmSceneHandoff({ active: false, paused: false, pending: true })).toBe("start");
    expect(farmSceneHandoff({ active: true, paused: true, pending: true })).toBe("start");
    expect(farmSceneHandoff({ active: false, paused: false, pending: false })).toBe("start");
  });

  it("clears the pending farm once the scene has taken it", () => {
    const flow = getGameFlow();
    const card = generateFarmOffers(88003).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    expect(flow.consumeGameStateForScene()).toBe(state);
    expect(flow.consumeGameStateForScene()).toBeNull();
    expect(farmSceneHandoff({ active: true, paused: false, pending: false })).toBe("leave");
  });

  it("continues into the next season and does not open the review again that morning", () => {
    const flow = getGameFlow();
    const card = generateFarmOffers(88002).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    state.date = { year: 2027, month: 7, day: 1, hour: 6 };
    if (state.clock) state.clock.speed = 3;
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("yearEndReview");
    expect(readSlot(getActiveSlotId())?.meta.lastYearEndKey).toBeNull();
    expect(readSlot(getActiveSlotId())?.meta.farmYear).toBe(1);
    flow.onYearEndContinue();
    expect(flow.getPhase()).toBe("playing");
    const saved = readSlot(getActiveSlotId());
    expect(saved?.meta.farmYear).toBe(2);
    expect(saved?.meta.lastYearEndKey).toBe("2027-7-1");
    expect(saved?.version).toBe(SAVE_FORMAT_VERSION);
    expect(saved?.meta.milestones).toEqual({
      restCamp: false,
      sellBeforeDrought: false,
      keepWaterRunning: false,
    });
    expect(saved?.state.story?.yearLedger).toEqual({ incomeNad: 0, expenseNad: 0 });
    expect(saved?.state.story?.soldBeforeDryPinch).toBe(false);
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("playing");
    const moved = tickRanchClock(state.date, state.clock!, 20_000, false);
    expect(moved.date.hour).toBeGreaterThan(6);
    expect(moved.date.month).toBe(7);
    state.date = moved.date;
    for (let i = 0; i < 3; i += 1) stepDay(state);
    expect(state.date.month).toBe(8);
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("playing");
    state.date = { year: 2028, month: 7, day: 1, hour: 6 };
    state.closedSeasonRainMm = 400;
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("yearEndReview");
    expect(flow.getYearEndReport()?.seasonLabel).toContain("Year 2");
    expect(flow.getYearEndReport()?.summaryLines.join(" ")).toContain("Rain this year 400 mm");
    expect(readSlot(getActiveSlotId())?.meta.farmYear).toBe(2);
    expect(readSlot(getActiveSlotId())?.meta.lastYearEndKey).toBe("2027-7-1");
  });

  it("shows the year-end card again when the player leaves before Next season", () => {
    const flow = getGameFlow();
    const card = generateFarmOffers(88004).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    state.date = { year: 2027, month: 7, day: 1, hour: 6 };
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("yearEndReview");
    flow.returnToStart();
    expect(flow.getPhase()).toBe("start");
    expect(readSlot(getActiveSlotId())?.meta.lastYearEndKey).toBeNull();
    expect(readSlot(getActiveSlotId())?.meta.farmYear).toBe(1);
    flow.dispatch({ type: "PRESS_CONTINUE", hasSave: true });
    expect(flow.getPhase()).toBe("yearEndReview");
    flow.onYearEndContinue();
    expect(readSlot(getActiveSlotId())?.meta.farmYear).toBe(2);
    expect(flow.getPhase()).toBe("playing");
    flow.returnToStart();
    flow.dispatch({ type: "PRESS_CONTINUE", hasSave: true });
    expect(flow.getPhase()).toBe("playing");
  });

  it("hides the tutorial tip on the start screen so Continue can be clicked", () => {
    const flow = getGameFlow();
    flow.boot({ scene: { getScene: () => undefined } } as never);
    const card = generateFarmOffers(88005).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    flow.pickFarmPurchase(stateFromOfferCard(card), card);
    const tip = document.getElementById("flow-tutorial");
    expect(tip?.hidden).toBe(false);
    flow.returnToStart();
    expect(flow.getPhase()).toBe("start");
    expect(document.getElementById("flow-tutorial")?.hidden).toBe(true);
    expect(document.querySelector("[data-test='start-screen']")).toBeTruthy();
    flow.dispatch({ type: "PRESS_CONTINUE", hasSave: true });
    expect(flow.getPhase()).toBe("playing");
    expect(document.getElementById("flow-tutorial")?.hidden).toBe(false);
  });
});
