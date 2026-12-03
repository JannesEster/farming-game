import { gameDaysInMonth } from "./calendar";
import { CONFIG, type GameConfig } from "./config";
import { droughtSupplementCostNad, syncHeadFromComposition } from "./economy";
import { emitNotification, defaultNotificationState } from "./notifications";
import { droughtChoiceBody, moveHerdMessage } from "./yearFeel";
import type { DroughtChoiceId, StoryState } from "./storyTypes";
import type { GameState } from "./types";

export function expectedRainByMonth(month: number, config: GameConfig = CONFIG): number {
  return config.rain.monthlyMeanMm[month] ?? 0;
}

/** July is 0, June is 11. January is after December, not before November. */
export function seasonRank(month: number, seasonStart: number): number {
  return (month - seasonStart + 12) % 12;
}

export function seasonMonthReached(current: number, target: number, seasonStart: number): boolean {
  return seasonRank(current, seasonStart) >= seasonRank(target, seasonStart);
}

/** Months from the season opening through the current month, in season order. */
export function monthsThroughSeason(month: number, seasonStart: number): number[] {
  const out: number[] = [];
  let cursor = seasonStart;
  for (let i = 0; i < 12; i += 1) {
    out.push(cursor);
    if (cursor === month) break;
    cursor = cursor === 12 ? 1 : cursor + 1;
  }
  return out;
}

/**
 * Rain the book should already have recorded if every month so far matched its mean.
 * The current month counts only the share of its played days that have fallen.
 * Future months are not included. November is not compared with March.
 */
export function expectedRainToDate(state: GameState, config: GameConfig = CONFIG): number {
  const start = config.calendar.seasonStartMonth;
  const months = monthsThroughSeason(state.date.month, start);
  const played = Math.max(1, gameDaysInMonth(state, config));
  const fraction = Math.min(1, Math.max(0, state.date.day) / played);
  let expected = 0;
  for (const month of months) {
    const mean = expectedRainByMonth(month, config);
    expected += month === state.date.month ? mean * fraction : mean;
  }
  return expected;
}

export function droughtWatchScore(state: GameState, config: GameConfig = CONFIG): number {
  const month = state.date.month;
  const inRainWindow = month >= config.story.droughtWatchStartMonth || month <= 4;
  if (!inRainWindow) return 0;
  const expected = expectedRainToDate(state, config);
  const deficit = expected - state.seasonRainMm;
  if (deficit <= config.story.droughtDeficitWarnMm) return 0;
  return Math.min(1, deficit / (expected || 1));
}

export function tickDrought(state: GameState, config: GameConfig = CONFIG): void {
  const story = state.story;
  if (!story) return;
  const score = droughtWatchScore(state, config);
  story.drought.watchActive = score >= config.story.droughtWatchThreshold;
  if (score > 0) {
    story.drought.forageMultiplier = 1 - score * config.story.droughtForageCutMax;
  } else {
    story.drought.forageMultiplier = 1;
  }

  const month = state.date.month;
  const seasonStart = config.calendar.seasonStartMonth;
  if (
    story.drought.watchActive &&
    !story.drought.warnedAt &&
    seasonMonthReached(month, config.story.droughtWarnMonth, seasonStart)
  ) {
    story.drought.warnedAt = { ...state.date };
    const notes = state.notifications ?? defaultNotificationState();
    state.notifications = notes;
    emitNotification(notes, {
      id: `drought-warn-${state.date.year}-${month}`,
      tier: "letter",
      kind: "drought_watch",
      title: "Late rains",
      body: `Season rain is ${Math.round(state.seasonRainMm)} mm. A normal total by today is about ${Math.round(expectedRainToDate(state, config))} mm. The rains are behind.`,
      priority: 4,
      at: { ...state.date },
      cooldownDays: 14,
      dedupeKey: "drought_watch",
    });
  }

  if (
    story.drought.watchActive &&
    score >= config.story.droughtChoiceScore &&
    story.drought.choicePending === null &&
    seasonMonthReached(month, config.story.droughtChoiceMonth, seasonStart)
  ) {
    story.drought.choicePending = "sell_down";
    story.pendingCards.push({
      id: `drought-choice-${state.date.year}-${month}`,
      kind: "drought",
      title: "Drought building",
      body: droughtChoiceBody(state, config),
      priority: 6,
    });
  }
}

export function resolveDroughtChoice(
  state: GameState,
  choice: DroughtChoiceId,
  config: GameConfig = CONFIG,
): { ok: boolean; message: string } {
  const story = state.story;
  if (!story) return { ok: false, message: "Missing story state." };
  if (!story.drought.choicePending) return { ok: false, message: "No drought choice pending." };

  switch (choice) {
    case "sell_down": {
      const n = Math.min(story.composition.tolly, config.story.droughtSellTollies);
      if (n <= 0) return { ok: false, message: "No tollies to sell." };
      story.composition.tolly -= n;
      const lw = story.classLiveweights?.tolly ?? config.economy.defaultWeanerLiveKg;
      const price = n * lw * config.economy.droughtQuickSaleNadPerKg;
      syncHeadFromComposition(state);
      state.cashNad += price;
      story.ledger.incomeNad += price;
      story.drought.choicePending = null;
      return { ok: true, message: `Sold ${n} tollies out of hand for N$${Math.round(price)}.` };
    }
    case "buy_feed": {
      const cost = droughtSupplementCostNad(state, config);
      if (state.cashNad < cost) return { ok: false, message: "Not enough cash for boskos drought feed." };
      state.cashNad -= cost;
      story.ledger.expenseNad += cost;
      story.supplementDaysLeft += config.story.droughtSupplementDays;
      story.drought.choicePending = null;
      story.drought.forageMultiplier = Math.min(1, story.drought.forageMultiplier + 0.15);
      return {
        ok: true,
        message: `Boskos at ${config.story.droughtBoskosKgPerHeadDay} kg per head per day and camelthorn pods at ${config.story.droughtCamelthornPodsKgPerHeadDay} kg per head per day, for ${config.story.droughtSupplementDays} days. Charged N$${cost}. That cash figure is a stand-in until a boskos price is sourced.`,
      };
    }
    case "move_herd":
      story.drought.choicePending = null;
      return { ok: true, message: moveHerdMessage(state, config) };
    default:
      return { ok: false, message: "Unknown choice." };
  }
}

export function hasDroughtChoice(story: StoryState): boolean {
  return story.drought.choicePending !== null;
}
