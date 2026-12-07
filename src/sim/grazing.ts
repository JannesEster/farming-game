import { gameDaysInMonth, isRainyMonth } from "./calendar";
import { ecologyScalePerGameDay } from "./clock";
import { CONFIG, type GameConfig } from "./config";
import { grazingDaysLeft } from "./pasture";
import type { CalendarDate, CampState, GameState, HerdState } from "./types";

export type MoveAdvice = {
  shouldWarn: boolean;
  reason: "time" | "forage" | "both" | "none";
};

export function maxGrazingDaysInCamp(date: CalendarDate, config: GameConfig = CONFIG): number {
  return isRainyMonth(date.month, config)
    ? config.pasture.maxGrazingDaysRainySeason
    : config.pasture.maxGrazingDaysDrySeason;
}

/** Real days represented by one played day. Grazing offtake uses this same scale. */
export function dayScaleFor(state: GameState, config: GameConfig = CONFIG): number {
  return ecologyScalePerGameDay(gameDaysInMonth(state, config), config.calendar.ecologyReferenceDaysPerMonth);
}

/**
 * Days left before this camp should be left.
 * The forage runway and the NAU graze spell are the same number: the smaller one.
 * "Due to move" is this number under 2 days. Nothing else sets that flag.
 */
export function campDaysRemaining(
  herd: HerdState,
  camp: CampState,
  date: CalendarDate,
  config: GameConfig = CONFIG,
  dayScale = 1,
): number {
  const forage = grazingDaysLeft(camp, herd, config, dayScale);
  const spell = Math.max(0, maxGrazingDaysInCamp(date, config) - herd.daysInCamp);
  if (!Number.isFinite(forage)) return spell;
  const days = Math.min(forage, spell);
  return Number.isFinite(days) && days > 0 ? days : 0;
}

/**
 * One grass measure for the bar and the days line.
 * The bar is days left over the season's graze spell, so 3 days is not a full bar.
 */
export function grassBarFill(daysLeft: number, spellDays: number): number {
  if (!Number.isFinite(daysLeft) || daysLeft <= 0) return 0;
  const span = Number.isFinite(spellDays) && spellDays > 0 ? spellDays : 1;
  return Math.min(1, daysLeft / span);
}

export function moveAdvice(
  herd: HerdState,
  camp: CampState,
  date: CalendarDate,
  config: GameConfig = CONFIG,
  dayScale = 1,
): MoveAdvice {
  const daysLeft = campDaysRemaining(herd, camp, date, config, dayScale);
  if (daysLeft >= 2) return { shouldWarn: false, reason: "none" };
  const forage = grazingDaysLeft(camp, herd, config, dayScale);
  const spell = Math.max(0, maxGrazingDaysInCamp(date, config) - herd.daysInCamp);
  const time = spell <= forage;
  const food = forage <= spell;
  if (time && food) return { shouldWarn: true, reason: "both" };
  if (time) return { shouldWarn: true, reason: "time" };
  return { shouldWarn: true, reason: "forage" };
}
