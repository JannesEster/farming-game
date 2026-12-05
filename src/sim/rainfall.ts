import { CONFIG, type GameConfig } from "./config";
import { daysInMonth } from "./calendar";
import type { Rng } from "./rng";
import type { CalendarDate } from "./types";

/**
 * One season total, in millimetres.
 * The only sourced Otjozondjupa season totals are `censusSeasonMm`: 548, 287 and 503.
 * That census run includes the 2012/13 drought, and 287 mm is that dry season.
 * Each of the three seasons is equally likely, so one year in three is the dry year.
 * A total outside 287 to 548 mm is not in the repo, so the draw does not go past those.
 * The mean of the three seasons is 446 mm, the same as the monthly table.
 */
export function censusSeasonTargetMm(unit: number, config: GameConfig = CONFIG): number {
  const seasons = config.rain.censusSeasonMm;
  if (seasons.length === 0) return 0;
  const u = Math.min(Math.max(unit, 0), 1 - 1e-12);
  const index = Math.min(seasons.length - 1, Math.floor(u * seasons.length));
  return seasons[index] ?? 0;
}

/** Season total divided by the census mean. 1 is an average year on the monthly table. */
export function seasonRainFactorFromUnit(unit: number, config: GameConfig = CONFIG): number {
  const seasons = config.rain.censusSeasonMm;
  const mean = seasons.reduce((sum, mm) => sum + mm, 0) / Math.max(1, seasons.length);
  if (mean <= 0) return 1;
  return censusSeasonTargetMm(unit, config) / mean;
}

/**
 * One rainfall amount for a played day.
 * The month's mean, times this season's factor, is shared across the days the calendar plays.
 * Three played days therefore add up to that month's share of the season target.
 * The factor keeps the year on one of the three census seasons.
 * Dry months stay dry. The old exponential storm is not used: it produced years
 * below 287 mm and above 548 mm, and nothing in the repo supports that spread.
 */
export function dailyRainMm(
  date: CalendarDate,
  rng: Rng,
  config: GameConfig = CONFIG,
  playedDays?: number,
  seasonFactor = 1,
): number {
  const played = Math.max(1, playedDays ?? config.calendar.daysPerMonthDefault);
  const mean = config.rain.monthlyMeanMm[date.month] ?? 0;
  const chance = config.rain.monthlyRainDayChance[date.month] ?? 0;
  if (mean <= 0 || chance <= 0) {
    rng.next();
    return 0;
  }
  rng.next();
  rng.next();
  const factor = Number.isFinite(seasonFactor) && seasonFactor > 0 ? seasonFactor : 1;
  const day = (mean * factor) / played;
  const calendarDays = Math.max(1, daysInMonth(date.year, date.month));
  const cap = config.rain.maxDailyRainMm * Math.max(1, calendarDays / played);
  return Math.min(cap, Math.max(0, day));
}
