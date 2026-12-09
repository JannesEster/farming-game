import { describe, expect, it } from "vitest";
import { createGame, findCamp, stepDay } from "./simulation";
import { CONFIG } from "./config";
import { formatHerdCardTitle, formatNad } from "./format";
import { compositionSummaryLine } from "./cattleClasses";
import { grassBarFill, campDaysRemaining, dayScaleFor, maxGrazingDaysInCamp } from "./grazing";
import { grazingDaysLeft } from "./pasture";
import {
  formatCampDuty,
  formatRainStatus,
  formatYearLine,
  herdGrassDays,
  isStormFall,
  mayForageBudget,
  mayForageCardBody,
} from "./yearFeel";
import { activePrompt, failureOutlook, gameOverText, recommendedLick, tickPlayerLoop } from "./playerLoop";
import { forceBreak, repairBreak } from "./depth2";
import { monthlyOperatingCosts, saleClearsBreedingStock } from "./economy";
import { crewText } from "./crewCopy";
import { countWorkerHouses, yardWorkerHouseLine } from "./housing";
import { generateFarmOffers } from "../picker/generateOffers";

function noBadNumber(text: string): void {
  expect(text).not.toMatch(/Infinity|NaN/);
  expect(text).not.toMatch(/\u2013|\u2014/);
}

describe("zero head grass", () => {
  it("stays finite when the herd is gone", () => {
    const state = createGame(41);
    const camp = findCamp(state, state.herd.campId);
    if (!camp || !state.story) throw new Error("expected a camp");
    state.herd.headCount = 0;
    for (const key of Object.keys(state.story.composition) as (keyof typeof state.story.composition)[]) {
      state.story.composition[key] = 0;
    }
    const scale = dayScaleFor(state);
    const days = grazingDaysLeft(camp, state.herd, CONFIG, scale);
    expect(Number.isFinite(days)).toBe(true);
    expect(days).toBe(0);
    expect(Number.isFinite(campDaysRemaining(state.herd, camp, state.date, CONFIG, scale))).toBe(true);
    expect(herdGrassDays(state)).toBe(0);
    const budget = mayForageBudget(state.camps, state.herd);
    expect(Number.isFinite(budget.days)).toBe(true);
    noBadNumber(mayForageCardBody(budget));
    noBadNumber(formatYearLine(state));
    noBadNumber(formatCampDuty(state));
    noBadNumber(failureOutlook(state).line);
    noBadNumber(gameOverText(state, "herdLost"));
    expect(gameOverText(state, "herdLost")).toContain("No cattle are left to graze");
    const costs = monthlyOperatingCosts(state);
    expect(Number.isFinite(costs.total)).toBe(true);
    expect(Number.isFinite(costs.lick)).toBe(true);
    expect(Number.isFinite(costs.repairs)).toBe(true);
  });
});

describe("grass bar and the year line", () => {
  it("uses days left, so three days is not a full bar", () => {
    const spell = maxGrazingDaysInCamp({ year: 2026, month: 8, day: 1, hour: 6 });
    expect(grassBarFill(3, spell)).toBeLessThan(1);
    expect(grassBarFill(3, spell)).toBeCloseTo(3 / spell, 5);
    const state = createGame(42);
    const camp = findCamp(state, state.herd.campId);
    if (!camp) throw new Error("expected a camp");
    const days = campDaysRemaining(state.herd, camp, state.date, CONFIG, dayScaleFor(state));
    const line = formatCampDuty(state);
    expect(line).toContain(`${Math.round(days)} days of grass`);
    expect(line).toContain(days < 2 ? "due to move" : "none due to move");
    expect(herdGrassDays(state)).toBeCloseTo(days, 5);
    noBadNumber(line);
  });
});

describe("breakdown repair price", () => {
  it("charges the same amount the card prints, which is the Ranch ops repair", () => {
    const state = createGame(43);
    const point = state.farmWaterPoints?.[0];
    if (!point) throw new Error("expected a water point");
    const item = forceBreak(state, "windmill", point.id);
    const card = state.story?.pendingCards.find((row) => row.id === `break-${item.id}`);
    if (!card) throw new Error("expected a breakdown card");
    const before = state.cashNad;
    const fixed = repairBreak(state, item.id);
    const charged = before - state.cashNad;
    expect(fixed.ok).toBe(true);
    expect(charged).toBe(item.repairNad);
    expect(card.body).toContain(formatNad(charged));
    expect(fixed.message).toContain(formatNad(charged));
    expect(formatNad(charged)).toBe(formatNad(item.repairNad));
    expect(state.story?.playerJobsLeft).toBe(CONFIG.crewUpkeep.playerJobsPerDay - 1);
    const again = repairBreak(state, item.id);
    expect(again.ok).toBe(false);
    expect(state.cashNad).toBe(before - charged);
    noBadNumber(`${card.body} ${fixed.message} ${again.message}`);
  });

  it("does not spend the job when the cash is short", () => {
    const state = createGame(48);
    const point = state.farmWaterPoints?.[1] ?? state.farmWaterPoints?.[0];
    if (!point) throw new Error("expected a water point");
    const item = forceBreak(state, "windmill", point.id);
    state.cashNad = item.repairNad - 1;
    const fixed = repairBreak(state, item.id);
    expect(fixed.ok).toBe(false);
    expect(state.cashNad).toBe(item.repairNad - 1);
    expect(state.story?.breaks?.some((row) => row.id === item.id)).toBe(true);
    expect(state.story?.playerJobsLeft ?? CONFIG.crewUpkeep.playerJobsPerDay).toBe(CONFIG.crewUpkeep.playerJobsPerDay);
    noBadNumber(fixed.message);
  });
});

describe("season lick", () => {
  it("starts August on the winter protein lick the prompt names", () => {
    const state = createGame(44);
    expect(state.date.month).toBe(8);
    expect(state.story?.costLevers?.lick).toBe("winter_protein_urea");
    expect(recommendedLick(state)).toBe("winter_protein_urea");
    tickPlayerLoop(state);
    expect(state.story?.costLevers?.lick).toBe(recommendedLick(state));
  });

  it("uses the lick each season prompt names", () => {
    const state = createGame(45);
    tickPlayerLoop(state);
    state.date = { ...state.date, month: 11, day: 1 };
    tickPlayerLoop(state);
    expect(recommendedLick(state)).toBe("summer_phosphate_p12");
    expect(state.story?.costLevers?.lick).toBe("summer_phosphate_p12");
    state.story!.costLevers!.lick = "summer_phosphate_p6";
    state.date = { ...state.date, month: 1, day: 1 };
    tickPlayerLoop(state);
    expect(state.story?.costLevers?.lick).toBe("summer_phosphate_p6");
    state.date = { ...state.date, month: 5, day: 1 };
    tickPlayerLoop(state);
    expect(recommendedLick(state)).toBe("winter_protein_urea");
    expect(state.story?.costLevers?.lick).toBe("winter_protein_urea");
  });

  it("sets the new season lick on the morning that season opens", () => {
    const state = createGame(49);
    state.date = { ...state.date, month: 10, day: 3, hour: 6 };
    tickPlayerLoop(state);
    state.story!.costLevers!.lick = "winter_protein_urea";
    state.story!.playerLoop!.lickKey = "late_dry";
    state.story!.playerLoop!.lickStatus = "done";
    stepDay(state);
    expect(state.date.month).toBe(11);
    expect(state.date.day).toBe(1);
    expect(recommendedLick(state)).toBe("summer_phosphate_p12");
    expect(state.story?.costLevers?.lick).toBe(recommendedLick(state));

    state.date = { ...state.date, month: 12, day: 3, hour: 6 };
    state.story!.costLevers!.lick = "summer_phosphate_p6";
    state.story!.playerLoop!.lickKey = "rains";
    state.story!.playerLoop!.lickStatus = "done";
    stepDay(state);
    expect(state.date.month).toBe(1);
    expect(state.story?.costLevers?.lick).toBe("summer_phosphate_p6");

    state.date = { ...state.date, month: 4, day: 3, hour: 6 };
    state.story!.costLevers!.lick = "summer_phosphate_p12";
    state.story!.playerLoop!.lickKey = "rains";
    state.story!.playerLoop!.lickStatus = "done";
    stepDay(state);
    expect(state.date.month).toBe(5);
    expect(recommendedLick(state)).toBe("winter_protein_urea");
    expect(state.story?.costLevers?.lick).toBe("winter_protein_urea");
    const loop = state.story?.playerLoop;
    if (loop) {
      loop.waterStatus = "idle";
      loop.warningShown = failureOutlook(state).warningKey;
    }
    const prompt = activePrompt(state);
    expect(prompt?.kind).toBe("lick");
    if (prompt?.kind === "lick") {
      expect(prompt.body).toContain("winter protein");
      expect(prompt.recommended).toBe(state.story?.costLevers?.lick);
      noBadNumber(prompt.body);
    }
  });
});

describe("sell-out warning", () => {
  it("warns before the sale that leaves no cows or no bulls", () => {
    const state = createGame(46);
    const composition = state.story?.composition;
    if (!composition) throw new Error("expected composition");
    expect(composition.bull).toBeGreaterThan(0);
    expect(composition.cow).toBeGreaterThan(1);
    expect(saleClearsBreedingStock(composition, "bull", composition.bull)).toBe("bulls");
    expect(saleClearsBreedingStock(composition, "bull", composition.bull - 1)).toBeNull();
    expect(saleClearsBreedingStock(composition, "cow", composition.cow)).toBe("cows");
    expect(saleClearsBreedingStock(composition, "cow", 1)).toBeNull();
    expect(saleClearsBreedingStock(composition, "tolly", composition.tolly)).toBeNull();
    noBadNumber(crewText("en", "sellOutCows"));
    noBadNumber(crewText("en", "sellOutBulls"));
    expect(crewText("en", "sellOutCows").toLowerCase()).toContain("no cows");
    expect(crewText("en", "sellOutBulls").toLowerCase()).toContain("no bulls");
    expect(crewText("af", "sellOutCows").length).toBeGreaterThan(8);
    expect(crewText("af", "sellOutBulls").length).toBeGreaterThan(8);
  });
});

describe("buy card worker houses", () => {
  it("names the houses the farm actually has", () => {
    const offer = generateFarmOffers(3300).find((card) => card.id === "otjozondjupa-ranch");
    if (!offer) throw new Error("expected the cattle farm");
    const houses = countWorkerHouses(offer.previewState);
    expect(houses).toBeGreaterThan(0);
    const line = yardWorkerHouseLine(houses);
    expect(line).toContain(String(houses));
    expect(line).toContain(houses === 1 ? "worker house" : "worker houses");
    expect(yardWorkerHouseLine(houses, "af")).toContain(String(houses));
    noBadNumber(line);
  });
});

describe("herd card title and an empty herd", () => {
  it("reads Cattle herd, and Beestrop in Afrikaans", () => {
    expect(formatHerdCardTitle("cattle herd")).toBe("Cattle herd");
    expect(formatHerdCardTitle("Cattle herd", "af")).toBe("Beestrop");
    expect(formatHerdCardTitle("Weaners for SA feedlots")).toBe("Weaners for SA feedlots");
    noBadNumber(`${formatHerdCardTitle("cattle herd")} ${formatHerdCardTitle("cattle herd", "af")}`);
  });

  it("names an empty herd instead of a blank line", () => {
    const empty = {
      cow: 0,
      bull: 0,
      calf: 0,
      heifer: 0,
      pregnant_heifer: 0,
      tolly: 0,
      stoor: 0,
      ox: 0,
    };
    expect(compositionSummaryLine(empty)).toBe("No cattle left.");
    expect(compositionSummaryLine(empty, "af")).toBe("Geen beeste oor nie.");
    expect(compositionSummaryLine({ ...empty, cow: 2 })).toBe("cows 2");
    noBadNumber(`${compositionSummaryLine(empty)} ${compositionSummaryLine(empty, "af")}`);
  });
});

describe("storm wording", () => {
  it("does not call a 1 mm day a storm", () => {
    const state = createGame(47);
    state.todayRainMm = 1;
    state.seasonRainMm = 2;
    expect(isStormFall(1)).toBe(false);
    const light = formatRainStatus(state);
    expect(light.startsWith("Rain today, 1 mm")).toBe(true);
    state.todayRainMm = 0.2;
    expect(formatRainStatus(state).startsWith("Rain today, under 1 mm")).toBe(true);
    expect(light).not.toContain("Storm");
    state.todayRainMm = CONFIG.rain.usefulRainMm;
    const storm = formatRainStatus(state);
    expect(storm.startsWith("Storm today")).toBe(true);
    noBadNumber(`${light} ${storm} ${crewText("af", "rainToday")} ${crewText("af", "noRainYet")}`);
  });
});
