import { CONFIG, type GameConfig } from "./config";
import { daysInMonth } from "./calendar";
import type { Rng } from "./rng";
import type { CalendarDate } from "./types";

/**
 * One rainfall draw for a played day.
 * The month's mean is shared across the days the calendar actually plays,
 * not across a 31 day civil month. Three played days therefore add up to
 * the monthly mean in an average year, the same 446 mm the farm card shows
 * (the rounded mean of the Otjozondjupa census seasons 548, 287 and 503 mm).
 * A wet day is an exponential storm. The daily cap is the per civil day cap
 * times how many civil days this played day stands for, so the cap does not
 * shave the monthly mean.
 */
export function dailyRainMm(
  date: CalendarDate,
  rng: Rng,
  config: GameConfig = CONFIG,
  playedDays?: number,
): number {
  const played = Math.max(1, playedDays ?? config.calendar.daysPerMonthDefault);
  const mean = config.rain.monthlyMeanMm[date.month] ?? 0;
  const chance = config.rain.monthlyRainDayChance[date.month] ?? 0;
  if (mean <= 0 || chance <= 0) {
    rng.next();
    return 0;
  }
  if (rng.next() > chance) return 0;
  const meanStorm = mean / played / chance;
  const unit = Math.min(rng.next(), 1 - 1e-12);
  const raw = -meanStorm * Math.log(1 - unit);
  const calendarDays = Math.max(1, daysInMonth(date.year, date.month));
  const cap = config.rain.maxDailyRainMm * Math.max(1, calendarDays / played);
  return Math.min(cap, raw);
}
