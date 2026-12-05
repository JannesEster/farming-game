import type { GameState } from "../sim/types";
import { LEGACY_SAVE_KEY, LEGACY_SINGLE_V2_KEY } from "../sim/saveKeys";
import { migrateState, parseLegacySaved } from "../sim/stateMigrate";
import type { FlowMeta } from "./types";
import { defaultFlowMeta } from "./metaDefaults";

export const SAVE_FORMAT_VERSION = 8;
/** Slot payloads from these versions still load. 8 adds the crew, horses, and breaks. */
const READABLE_SLOT_VERSIONS = new Set([3, 4, 5, 6, 7, 8]);

/** A copy of the slot at the morning the year opened, so a failed run can be reloaded. */
export type YearStartSnapshot = {
  savedAt: string;
  meta: FlowMeta;
  state: GameState;
};
export const SLOT_COUNT = 3;
const SLOT_PREFIX = "farming-game-slot-";
const ACTIVE_SLOT_KEY = "farming-game-active-slot";

export type SavedSlotPayload = {
  version: typeof SAVE_FORMAT_VERSION;
  savedAt: string;
  slotId: number;
  meta: FlowMeta;
  state: GameState;
  /** Present from version 7. Older slots load with this empty. */
  yearStart?: YearStartSnapshot | null;
};

export type SlotSummary = {
  slotId: number;
  occupied: boolean;
  savedAt: string | null;
  farmName: string | null;
  dateLabel: string | null;
};

function slotKey(slotId: number): string {
  return `${SLOT_PREFIX}${slotId}`;
}

export function getActiveSlotId(): number {
  if (typeof localStorage === "undefined") return 0;
  const raw = localStorage.getItem(ACTIVE_SLOT_KEY);
  const id = raw ? Number(raw) : 0;
  return Number.isFinite(id) && id >= 0 && id < SLOT_COUNT ? id : 0;
}

export function setActiveSlotId(slotId: number): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(ACTIVE_SLOT_KEY, String(slotId));
}

function migrateLegacySave(): SavedSlotPayload | null {
  if (typeof localStorage === "undefined") return null;
  const keys = [LEGACY_SINGLE_V2_KEY, LEGACY_SAVE_KEY];
  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const state = parseLegacySaved(raw);
    if (!state) continue;
    const payload: SavedSlotPayload = {
      version: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      slotId: 0,
      meta: defaultFlowMeta(),
      state,
    };
    writeSlot(0, payload);
    localStorage.removeItem(key);
    if (key === LEGACY_SAVE_KEY) localStorage.removeItem(LEGACY_SINGLE_V2_KEY);
    return payload;
  }
  return null;
}

export function anySlotOccupied(): boolean {
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (typeof localStorage !== "undefined" && localStorage.getItem(slotKey(i))) return true;
  }
  if (typeof localStorage === "undefined") return false;
  return Boolean(localStorage.getItem(LEGACY_SINGLE_V2_KEY) || localStorage.getItem(LEGACY_SAVE_KEY));
}

export function parseSlotPayload(raw: string): SavedSlotPayload | null {
  try {
    const data = JSON.parse(raw) as {
      version?: number;
      savedAt?: string;
      slotId?: number;
      meta?: FlowMeta;
      state?: GameState;
    };
    if (data.version === 1) {
      const state = data.state;
      if (!state) return null;
      return {
        version: SAVE_FORMAT_VERSION,
        savedAt: (data as { savedAt?: string }).savedAt ?? new Date().toISOString(),
        slotId: 0,
        meta: defaultFlowMeta(),
        state,
      };
    }
    if (!READABLE_SLOT_VERSIONS.has(data.version ?? -1)) return null;
    if (!data.state || !data.meta) return null;
    if (!data.meta.tutorial || !data.meta.milestones) return null;
    if (data.meta.lastYearEndKey === undefined) data.meta.lastYearEndKey = null;
    if (data.meta.gameOverDetail === undefined) data.meta.gameOverDetail = null;
    data.state = migrateState(data.state);
    const rawStart = (data as { yearStart?: YearStartSnapshot | null }).yearStart;
    let yearStart: YearStartSnapshot | null = null;
    if (rawStart?.state && rawStart.meta) {
      if (rawStart.meta.lastYearEndKey === undefined) rawStart.meta.lastYearEndKey = null;
      if (rawStart.meta.gameOverDetail === undefined) rawStart.meta.gameOverDetail = null;
      yearStart = {
        savedAt: rawStart.savedAt ?? new Date().toISOString(),
        meta: rawStart.meta,
        state: migrateState(rawStart.state),
      };
    }
    return { ...(data as SavedSlotPayload), version: SAVE_FORMAT_VERSION, state: data.state, yearStart };
  } catch {
    return null;
  }
}

export function readSlot(slotId: number): SavedSlotPayload | null {
  if (typeof localStorage === "undefined") return null;
  if (slotId === 0) {
    const migrated = migrateLegacySave();
    if (migrated) return migrated;
  }
  const raw = localStorage.getItem(slotKey(slotId));
  if (!raw) return null;
  return parseSlotPayload(raw);
}

export function writeSlot(slotId: number, payload: SavedSlotPayload): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(slotKey(slotId), JSON.stringify({ ...payload, slotId }));
  setActiveSlotId(slotId);
}

export function clearSlot(slotId: number): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(slotKey(slotId));
}

export function listSlotSummaries(): SlotSummary[] {
  const out: SlotSummary[] = [];
  for (let slotId = 0; slotId < SLOT_COUNT; slotId += 1) {
    const slot = readSlot(slotId);
    out.push({
      slotId,
      occupied: Boolean(slot),
      savedAt: slot?.savedAt ?? null,
      farmName: slot ? "Your farm" : null,
      dateLabel: slot
        ? `${slot.state.date.day}/${slot.state.date.month}/${slot.state.date.year}`
        : null,
    });
  }
  return out;
}

export function serializeSlot(slotId: number, meta: FlowMeta, state: GameState): string {
  const payload: SavedSlotPayload = {
    version: SAVE_FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    slotId,
    meta,
    state,
  };
  return JSON.stringify(payload);
}
