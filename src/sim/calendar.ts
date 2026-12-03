import { CONFIG, type GameConfig } from "./config";
import type { CalendarDate } from "./types";

const MONTH_DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) return 29;
  return MONTH_DAYS[month] ?? 30;
}

/** Game days before the calendar rolls to the next month (FS style setting). */
export function gameDaysInMonth(state: import("./types").GameState, config: GameConfig = CONFIG): number {
  const requested = state.clock?.settings.daysPerMonth ?? config.calendar.daysPerMonthDefault;
  return daysInGameMonth(requested, state.date.year, state.date.month, config);
}

/** Length of one in-game month for day stepping (not the continuous clock). */
export function daysInGameMonth(
  requestedDaysPerMonth: number,
  year: number,
  month: number,
  config: GameConfig = CONFIG,
): number {
  const wanted = Math.floor(requestedDaysPerMonth);
  if (wanted >= config.calendar.daysPerMonthRealism) {
    return daysInMonth(year, month);
  }
  return Math.max(
    config.calendar.daysPerMonthMin,
    Math.min(config.calendar.daysPerMonthMax, Math.max(1, wanted)),
  );
}

export function isLastGameDayOfMonth(state: import("./types").GameState, config: GameConfig = CONFIG): boolean {
  return state.date.day >= gameDaysInMonth(state, config);
}

export function addHours(date: CalendarDate, hours: number): CalendarDate {
  if (hours <= 0) return date;
  let { year, month, day, hour } = date;
  let carry = hour + hours;
  while (carry >= 24) {
    const next = addDays({ year, month, day, hour: 0 }, 1);
    year = next.year;
    month = next.month;
    day = next.day;
    carry -= 24;
  }
  return { year, month, day, hour: carry };
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  let { year, month, day, hour } = date;
  let left = days;
  while (left > 0) {
    const span = daysInMonth(year, month) - day;
    if (left <= span) {
      day += left;
      left = 0;
    } else {
      left -= span + 1;
      day = 1;
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  }
  return { year, month, day, hour };
}

export function isSeasonStart(date: CalendarDate, config: GameConfig = CONFIG): boolean {
  return date.month === config.calendar.seasonStartMonth && date.day === 1;
}

/** One review per calendar morning. 1 July 2027 is not the same key as 1 July 2028. */
export function seasonReviewKey(date: CalendarDate): string {
  return `${date.year}-${date.month}-${date.day}`;
}

function absoluteDay(date: CalendarDate): number {
  let days = date.day;
  for (let year = 1; year < date.year; year += 1) days += isLeapYear(year) ? 366 : 365;
  for (let month = 1; month < date.month; month += 1) days += daysInMonth(date.year, month);
  return days;
}

/** Whole days from `from` to `to`. Positive when `to` is later. */
export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return absoluteDay(to) - absoluteDay(from);
}

/** 1 July of the season year that contains this date. Atlas year, same as seasonStartMonth. */
export function seasonOpenedOn(date: CalendarDate, config: GameConfig = CONFIG): CalendarDate {
  const start = config.calendar.seasonStartMonth;
  const year = date.month >= start ? date.year : date.year - 1;
  return { year, month: start, day: 1, hour: 0 };
}

export function isRainyMonth(month: number, config: GameConfig = CONFIG): boolean {
  return config.calendar.rainyMonths.includes(month);
}
