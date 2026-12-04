// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { generateFarmOffers } from "../picker/generateOffers";
import { stateFromOfferCard } from "./pickerAdapter";
import { getGameFlow } from "./GameFlowService";
import { getActiveSlotId, readSlot } from "./saveSlots";

describe("game over keeps the save", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("keeps the slot, explains the failure, and reloads the year-start morning", () => {
    const flow = getGameFlow();
    flow.boot({ scene: { getScene: () => undefined, start: () => {}, resume: () => {} } } as never);
    const card = generateFarmOffers(88011).find((offer) => offer.id === "otjozondjupa-ranch");
    if (!card) throw new Error("missing offer");
    const state = stateFromOfferCard(card);
    flow.pickFarmPurchase(state, card);
    const openingCash = state.cashNad;
    expect(readSlot(getActiveSlotId())?.yearStart?.state.cashNad).toBe(openingCash);

    state.date = { year: 2027, month: 7, day: 1, hour: 6 };
    state.cashNad = 111000;
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("yearEndReview");
    flow.onYearEndContinue();
    expect(readSlot(getActiveSlotId())?.yearStart?.state.cashNad).toBe(111000);
    expect(readSlot(getActiveSlotId())?.meta.farmYear).toBe(2);

    state.cashNad = -30000;
    flow.onSimDayAdvanced(state);
    expect(flow.getPhase()).toBe("gameOver");
    const kept = readSlot(getActiveSlotId());
    expect(kept).not.toBeNull();
    expect(kept?.state.cashNad).toBe(-30000);
    expect(kept?.meta.gameOverReason).toBe("bankrupt");
    expect(kept?.meta.gameOverDetail).toContain("cash ran out");
    expect(document.getElementById("flow-gameover")?.hidden).toBe(false);
    expect(document.getElementById("flow-gameover-body")?.textContent).toContain("cash ran out");
    expect(document.getElementById("flow-gameover-reload")).toBeTruthy();
    expect(document.getElementById("flow-gameover-new")).toBeTruthy();

    document.getElementById("flow-gameover-reload")?.click();
    expect(flow.getPhase()).toBe("playing");
    const restored = readSlot(getActiveSlotId());
    expect(restored?.state.cashNad).toBe(111000);
    expect(restored?.meta.gameOverReason).toBeNull();
    expect(restored?.meta.farmYear).toBe(2);
    expect(restored?.yearStart?.state.cashNad).toBe(111000);

    const again = readSlot(getActiveSlotId());
    if (!again) throw new Error("missing slot");
    again.state.cashNad = -30000;
    flow.onSimDayAdvanced(again.state);
    expect(flow.getPhase()).toBe("gameOver");
    document.getElementById("flow-gameover-reload")?.click();
    expect(flow.getPhase()).toBe("playing");
    const second = readSlot(getActiveSlotId());
    expect(second?.state.cashNad).toBe(111000);
    expect(second?.yearStart?.state.cashNad).toBe(111000);
    expect(second?.meta.gameOverReason).toBeNull();
  });
});
