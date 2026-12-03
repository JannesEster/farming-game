import { beforeEach, describe, expect, it } from "vitest";
import { formatClockTime, realMsPerGameHour } from "../sim/clock";
import { createGame } from "../sim/simulation";
import { defaultFlowMeta } from "./metaDefaults";
import {
  SAVE_FORMAT_VERSION,
  clearSlot,
  parseSlotPayload,
  readSlot,
  serializeSlot,
  writeSlot,
} from "./saveSlots";

const memory = new Map<string, string>();

beforeEach(() => {
  memory.clear();
  const store = {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => memory.set(k, v),
    removeItem: (k: string) => memory.delete(k),
  };
  Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
});

import { LEGACY_SAVE_KEY } from "../sim/saveKeys";

describe("save slots and migration", () => {
  it("round-trips slot v2 payload", () => {
    const state = createGame(1);
    const meta = defaultFlowMeta();
    const raw = serializeSlot(0, meta, state);
    const parsed = parseSlotPayload(raw);
    expect(parsed?.version).toBe(SAVE_FORMAT_VERSION);
    expect(parsed?.state.seed).toBe(state.seed);
    expect(parsed?.meta.farmYear).toBe(1);
  });

  it("migrates legacy single-key save into slot 0", () => {
    const state = createGame(5);
    memory.set(
      LEGACY_SAVE_KEY,
      JSON.stringify({ version: 1, savedAt: "2026-01-01", state }),
    );
    const slot = readSlot(0);
    expect(slot?.state.seed).toBe(5);
    expect(memory.has(LEGACY_SAVE_KEY)).toBe(false);
    expect(memory.get("farming-game-slot-0")).toBeTruthy();
  });

  it("loads a version 4 save and keeps the clock minute", () => {
    const state = createGame(9);
    state.date = { year: 2026, month: 8, day: 1, hour: 13.5 };
    state.clock!.bankMs = 0;
    const parsed = parseSlotPayload(
      JSON.stringify({
        version: 4,
        savedAt: "2026-08-01T07:35:00.000Z",
        slotId: 0,
        meta: defaultFlowMeta(),
        state,
      }),
    );
    expect(parsed?.version).toBe(SAVE_FORMAT_VERSION);
    expect(parsed?.meta.lastYearEndKey).toBeNull();
    expect(parsed?.state.date.hour).toBe(13);
    expect(formatClockTime(parsed!.state.date, parsed!.state.clock!.bankMs, 240)).toBe("13:30");
  });

  it("round-trips the minute that was on the clock", () => {
    const state = createGame(3);
    state.date = { ...state.date, hour: 11 };
    state.clock!.bankMs = realMsPerGameHour(11, 240) * (34 / 60);
    writeSlot(0, {
      version: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      slotId: 0,
      meta: defaultFlowMeta(),
      state,
    });
    const loaded = readSlot(0);
    expect(formatClockTime(loaded!.state.date, loaded!.state.clock!.bankMs, 240)).toBe("11:34");
    expect(loaded?.state.date.day).toBe(state.date.day);
    expect(loaded?.state.date.month).toBe(state.date.month);
  });

  it("loads v3, v4 and v5 saves and fills the year ledger", () => {
    for (const version of [3, 4, 5]) {
      const state = createGame(version + 2);
      delete state.story?.yearLedger;
      delete state.closedSeasonRainMm;
      for (const camp of state.camps) delete camp.playerGrazed;
      const parsed = parseSlotPayload(
        JSON.stringify({
          version,
          savedAt: "2026-08-01T06:00:00.000Z",
          slotId: 0,
          meta: defaultFlowMeta(),
          state,
        }),
      );
      expect(parsed?.version).toBe(SAVE_FORMAT_VERSION);
      expect(parsed?.state.story?.yearLedger).toEqual({ incomeNad: 0, expenseNad: 0 });
      expect(parsed?.state.story?.playerWaterChecks).toBe(false);
      expect(parsed?.state.camps.every((camp) => camp.playerGrazed === false)).toBe(true);
    }
  });

  it("clears a slot", () => {
    const state = createGame(2);
    writeSlot(1, {
      version: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      slotId: 1,
      meta: defaultFlowMeta(),
      state,
    });
    clearSlot(1);
    expect(readSlot(1)).toBeNull();
  });
});
