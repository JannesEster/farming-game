import { CONFIG, type GameConfig } from "./config";
import { isRainyMonth } from "./calendar";
import { moveAdvice, type MoveAdvice } from "./grazing";
import type { CalendarDate, CampState, HerdState } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const COPY = {
  hintStart: "Tap the herd, then tap a camp on the map to walk them there.",
  hintOldFarm:
    "This save used the old map scale, so a new farm was started. Distances now match the ground. Tap the herd, then tap a camp to move it.",
  hintSelected: "Tap a camp on the map. The herd walks there.",
  hintMoved: (name: string) => `Moved to ${name}. Tap another camp to move again.`,
  hintSame: "The herd is already in this camp.",
  hintMoving: "The herd is on the road. Wait until they reach the camp.",
  hintHomestead: "The homestead is not a grazing camp.",
  hintOutside: "That is outside the farm fence.",
  hintNeedHerd: "Tap the herd first.",
  newFarmLabel: "Main menu",
  cashTitle: "Operating cash after sales and farm costs.",
  rainTitle: "Rain since 1 July, the start of the season year.",
  moveRecovery:
    "Move to a rested camp. Grass only grows back while a camp rests empty. Rain helps the camps you have left behind.",
};

export function formatDate(date: CalendarDate): string {
  const month = MONTHS[date.month - 1] ?? "";
  const hour = date.hour ?? 0;
  const hh = String(Math.floor(hour)).padStart(2, "0");
  return `${date.day} ${month} ${date.year}, ${hh}:00`;
}

export function formatSeason(date: CalendarDate, config: GameConfig = CONFIG): string {
  return isRainyMonth(date.month, config) ? "Rainy season" : "Dry season";
}

export function formatHudDate(date: CalendarDate): string {
  const month = MONTHS[date.month - 1] ?? "";
  return `${date.day} ${month}`;
}

/** Full cash amount with thousands separators. Negative values use -N$… */
export function formatNad(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const body = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}N$${body}`;
}

export function formatHudMoney(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const abs = Math.abs(rounded);
  if (abs >= 1_000_000) return `${sign}N$${Math.round(abs / 100_000) / 10}M`;
  if (abs >= 10_000) return `${sign}N$${Math.round(abs / 1000)}k`;
  if (abs >= 1000) return `${sign}N$${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}N$${abs}`;
}

export function formatHudRain(mm: number): string {
  return `${Math.round(mm)} mm`;
}

/** The herd card title. A stored "cattle herd" reads as a name, in either language. */
export function formatHerdCardTitle(name: string, lang: "en" | "af" = "en"): string {
  const trimmed = name.trim();
  if (/^cattle herd$/i.test(trimmed)) return lang === "af" ? "Beestrop" : "Cattle herd";
  if (trimmed.length > 0 && trimmed === trimmed.toLowerCase()) {
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  return trimmed;
}

export function formatHerdSheetSummary(headCount: number, campName: string, grassDays: number): string {
  const days = Number.isFinite(grassDays) ? Math.max(0, Math.round(grassDays)) : 0;
  const unit = days === 1 ? "day" : "days";
  return `Herd ${headCount}, ${campName}, grass ${days} ${unit}`;
}

export function formatMoney(amount: number): string {
  return formatNad(amount);
}

export function formatRain(mm: number): string {
  return `${Math.round(mm)} mm`;
}

export function formatHead(count: number): string {
  return `${count} head`;
}

export function formatCampLine(name: string, hectares: number): string {
  return `${name}, ${Math.round(hectares)} ha`;
}

export function formatDaysInCamp(days: number): string {
  const unit = days === 1 ? "day" : "days";
  return `In this camp for ${days} ${unit}`;
}

export function formatGrassLeft(daysLeft: number): string {
  if (!Number.isFinite(daysLeft) || daysLeft <= 0) return "No grazable grass left.";
  const days = Math.max(0, Math.round(daysLeft));
  const unit = days === 1 ? "day" : "days";
  return `About ${days} ${unit} of grass left.`;
}

export function formatFeedStatus(daysLeft: number): string {
  if (daysLeft < 1) return "Condition is falling.";
  return "";
}

export function formatMoveWarning(
  herd: HerdState,
  camp: CampState,
  date: CalendarDate,
  config: GameConfig = CONFIG,
  dayScale = 1,
): string {
  const advice = moveAdvice(herd, camp, date, config, dayScale);
  if (!advice.shouldWarn) return "";
  if (advice.reason === "time") {
    return "Time to move. This camp has had its graze spell.";
  }
  if (advice.reason === "forage") {
    return "Time to move. Grass here is running low.";
  }
  return "Time to move. This camp is worn and due for rest.";
}

export function formatCampBadge(advice: MoveAdvice, herdCamp: boolean): string {
  if (!herdCamp || !advice.shouldWarn) return "";
  return "Move";
}

export function formatCondition(condition: number): string {
  return `${Math.round(condition)}`;
}

export function formatGrassPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
