import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createYearBaseline, buildYearEndReport } from "../integration/goals";
import { defaultMilestones } from "../integration/metaDefaults";
import { stateFromOfferCard } from "../integration/pickerAdapter";
import { generateFarmOffers } from "../picker/generateOffers";
import { CONFIG } from "./config";
import { CREW_COPY } from "./crewCopy";
import { julyJobsBanner, julyWaterLine } from "./workGrid";
import {
  buyHorse,
  campWaterBroken,
  forceBreak,
  forceLame,
  herderHasSoundHorse,
  hireWorker,
  horseKeepNad,
  repairBreak,
  wageBill,
} from "./depth2";
import { monthlyOperatingCosts, monthlyOperatingTotalNad } from "./economy";
import { buildWorkerHouse, freeWorkerHouseSlots } from "./housing";
import { applySale, quoteSale } from "./economy";
import { campDaysRemaining, dayScaleFor } from "./grazing";
import { grazeableFraction } from "./pasture";
import { chooseSeasonLick, recommendedLick } from "./playerLoop";
import { findCamp, moveHerd, stepDay } from "./simulation";
import { GAME_STATE_VERSION, parseLegacySaved } from "./stateMigrate";
import { yearMoney } from "./seasonCycle";
import { tickHerdWaterDay } from "./water";
import type { GameState } from "./types";

function ranch(): GameState {
  const card = generateFarmOffers(88001).find((offer) => offer.id === "otjozondjupa-ranch");
  if (!card) throw new Error("missing otjozondjupa offer");
  return stateFromOfferCard(card);
}

describe("wages", () => {
  it("pays the 2026 cash wage and ration inside the labour share, not on top of it", () => {
    const state = ranch();
    const bare = monthlyOperatingCosts(state);
    const envelope = monthlyOperatingTotalNad(state) * CONFIG.economy.operatingCostShareLabour;
    expect(bare.wages).toBe(0);
    expect(bare.rations).toBe(0);
    expect(bare.labour).toBeCloseTo(envelope, 5);
    while (freeWorkerHouseSlots(state) < 1) {
      const built = buildWorkerHouse(state);
      expect(built.ok).toBe(true);
    }
    const hired = hireWorker(state);
    expect(hired.ok).toBe(true);
    const pay = wageBill(state);
    expect(pay.wages).toBe(2730);
    expect(pay.rations).toBe(650);
    expect(pay.total).toBe(3380);
    const withHand = monthlyOperatingCosts(state);
    expect(withHand.wages).toBe(2730);
    expect(withHand.rations).toBe(650);
    expect(withHand.labour).toBeCloseTo(Math.max(3380, envelope), 5);
    expect(withHand.labour).toBeLessThan(envelope + 3380);
  });

  it("pays horse keep from the other share and adds only the excess", () => {
    const state = ranch();
    const bare = monthlyOperatingCosts(state);
    const envelope = monthlyOperatingTotalNad(state) * CONFIG.economy.operatingCostShareOther;
    const horse = (index: number) => ({
      id: `horse-${index}`,
      name: `Horse ${index}`,
      riderId: null,
      lame: false,
      lameMonthsLeft: 0,
    });
    state.story!.horses = [0, 1].map(horse);
    const fitted = monthlyOperatingCosts(state);
    expect(fitted.horses).toBeGreaterThan(0);
    expect(fitted.horses).toBeLessThan(envelope);
    expect(fitted.other).toBeCloseTo(envelope - fitted.horses, 0);
    expect(fitted.total).toBeCloseTo(bare.total, 0);
    state.story!.horses = Array.from({ length: 40 }, (_, index) => horse(index));
    const many = monthlyOperatingCosts(state);
    const excess = many.horses - envelope;
    expect(excess).toBeGreaterThan(0);
    expect(many.other).toBe(0);
    expect(many.total).toBeCloseTo(bare.total + excess, 0);
  });

  it("keeps a standard crew inside the Reuben anchor at 13,000 ha and 500 head", () => {
    const state = ranch();
    state.farmMeta = {
      ...(state.farmMeta ?? {
        offerId: "reuben",
        regionKey: "otjozondjupa",
        regionLabel: "Otjozondjupa",
        hectares: 13000,
        rainfallMm: 446,
        campCount: 12,
        fenceCondition: "good",
        water: { boreholes: 4, windmills: 4, solar: 0 },
      }),
      hectares: 13000,
    };
    state.herd.headCount = 500;
    state.story!.crew = [0, 1, 2, 3].map((index) => ({
      id: `hand-${index + 1}`,
      name: `Hand ${index + 1}`,
      jobsLeft: 2,
      task: "",
    }));
    state.story!.farmhand.hired = true;
    const costs = monthlyOperatingCosts(state);
    expect(costs.wages).toBe(4 * 2730);
    expect(costs.rations).toBe(4 * 650);
    expect(monthlyOperatingTotalNad(state)).toBeCloseTo(90000, 0);
    expect(costs.total).toBeGreaterThan(82_000);
    expect(costs.total).toBeLessThan(98_000);
  });
});

describe("horses", () => {
  it("goes lame, drops out of a ride, and adds a vet bill", () => {
    const state = ranch();
    state.cashNad = 100000;
    const bought = buyHorse(state);
    expect(bought.ok).toBe(true);
    expect(herderHasSoundHorse(state, "farmer")).toBe(true);
    const horse = forceLame(state);
    expect(horse?.lame).toBe(true);
    expect(herderHasSoundHorse(state, "farmer")).toBe(false);
    expect(horseKeepNad(state)).toBeGreaterThanOrEqual(CONFIG.crewUpkeep.horseFeedNadPerMonth + CONFIG.crewUpkeep.horseVetNad);
    const costs = monthlyOperatingCosts(state);
    expect(costs.horses).toBeGreaterThan(0);
  });
});

describe("breaks and repairs", () => {
  it("dries the trough when the windmill stops, then a repair spends cash and a job", () => {
    const state = ranch();
    const campId = state.herd.campId;
    const point =
      state.farmWaterPoints?.find((water) => water.servedCampIds.includes(campId)) ?? state.farmWaterPoints?.[0];
    expect(point).toBeTruthy();
    const item = forceBreak(state, "windmill", point!.id);
    expect(campWaterBroken(state, campId) || item.ref === point!.id).toBe(true);
    const before = state.herd.condition;
    tickHerdWaterDay(state);
    if (campWaterBroken(state, campId)) {
      expect(state.herd.condition).toBeLessThan(before);
    }
    const cash = state.cashNad;
    const fixed = repairBreak(state, item.id);
    expect(fixed.ok).toBe(true);
    expect(state.cashNad).toBeCloseTo(cash - item.repairNad, 5);
    expect(state.story?.breaks?.some((row) => row.id === item.id)).toBe(false);
    expect(state.story?.repairsPaidThisMonth).toBe(item.repairNad);
  });
});

describe("save migration", () => {
  it("loads a version 7 save with one farmhand and no horse", () => {
    const state = ranch();
    const legacy = JSON.parse(JSON.stringify(state)) as GameState;
    delete legacy.story?.crew;
    delete legacy.story?.horses;
    delete legacy.story?.breaks;
    legacy.stateVersion = 11;
    const loaded = parseLegacySaved(JSON.stringify({ version: 7, savedAt: "2026-08-01", state: legacy }));
    expect(loaded?.stateVersion).toBe(GAME_STATE_VERSION);
    expect(loaded?.story?.crew).toHaveLength(1);
    expect(loaded?.story?.crew?.[0].name).toBe("Piet");
    expect(loaded?.story?.farmhand.hired).toBe(true);
    expect(loaded?.story?.horses).toEqual([]);
  });
});

describe("herd moves", () => {
  it("is faster on a sound horse than on foot", () => {
    const onFoot = ranch();
    onFoot.date.hour = 8;
    const dest = onFoot.camps.find((camp) => camp.id !== onFoot.herd.campId);
    expect(dest).toBeTruthy();
    const walked = moveHerd(onFoot, dest!.id);
    expect(walked.ok).toBe(true);
    const footHours = onFoot.herd.transit?.walkGameHours ?? 0;
    expect(onFoot.herd.transit?.mounted).toBeFalsy();

    const ridden = ranch();
    ridden.date.hour = 8;
    ridden.cashNad = 80000;
    expect(buyHorse(ridden).ok).toBe(true);
    const rideDest = ridden.camps.find((camp) => camp.id !== ridden.herd.campId);
    const rode = moveHerd(ridden, rideDest!.id);
    expect(rode.ok).toBe(true);
    expect(ridden.herd.transit?.mounted).toBe(true);
    expect(ridden.herd.transit?.walkGameHours ?? 99).toBeLessThan(footHours);
  });
});

describe("copy", () => {
  it("has English and Afrikaans for every new line, with no em or en dash", () => {
    for (const row of Object.values(CREW_COPY)) {
      expect(row.en.length).toBeGreaterThan(0);
      expect(row.af.length).toBeGreaterThan(0);
      expect(row.en).not.toMatch(/[\u2013\u2014]/);
      expect(row.af).not.toMatch(/[\u2013\u2014]/);
    }
    const aim = String(CONFIG.score.missedGoalPenalty);
    const water = String(CONFIG.score.unpaidMilestonePenalty);
    for (const lang of ["en", "af"] as const) {
      const banner = julyJobsBanner(CONFIG, lang);
      const round = julyWaterLine(CONFIG, lang);
      expect(banner.toLowerCase()).toMatch(/weaner|speen|young|jong/);
      expect(banner.toLowerCase()).toMatch(/cull|uitskot|old cow|ou koei/);
      expect(round).toContain(water);
      expect(round).not.toContain(aim);
      expect(banner).not.toMatch(/[\u2013\u2014]/);
      expect(round).not.toMatch(/[\u2013\u2014]/);
      expect(banner.toLowerCase()).toMatch(/earn|verdien/);
    }
    expect(julyJobsBanner()).not.toContain(`Each miss costs ${aim}`);
  });
});

type Split = {
  wages: number;
  rations: number;
  labour: number;
  lick: number;
  diesel: number;
  repairs: number;
  horses: number;
  other: number;
  total: number;
};

function emptySplit(): Split {
  return { wages: 0, rations: 0, labour: 0, lick: 0, diesel: 0, repairs: 0, horses: 0, other: 0, total: 0 };
}

function sellOfftake(state: GameState): void {
  const month = state.date.month;
  if (month !== 6 || state.date.day !== 1) return;
  const sell = (stockClass: "tolly" | "stoor" | "ox" | "heifer" | "cow", keep: number) => {
    const have = state.story?.composition[stockClass] ?? 0;
    const count = Math.max(0, have - keep);
    if (count <= 0) return;
    const line = quoteSale(state, stockClass, count, "auction");
    if ("totalNad" in line) applySale(state, line);
  };
  sell("tolly", 0);
  sell("stoor", 0);
  sell("ox", 2);
  const cows = state.story?.composition.cow ?? 0;
  sell("heifer", Math.round(cows * CONFIG.economy.offtakeHeiferKeepShareOfCows));
  sell("cow", Math.round(cows * (1 - CONFIG.economy.offtakeCullShareOfCows)));
}

function rotate(state: GameState): void {
  const camp = findCamp(state, state.herd.campId);
  if (!camp) return;
  const here = grazeableFraction(camp);
  const days = campDaysRemaining(state.herd, camp, state.date, CONFIG, dayScaleFor(state));
  if (here >= 0.25 && days >= 2) return;
  let best = camp;
  let bestFraction = here;
  for (const next of state.camps) {
    if (next.id < 0) continue;
    const fraction = grazeableFraction(next);
    if (fraction > bestFraction) {
      best = next;
      bestFraction = fraction;
    }
  }
  if (best.id !== camp.id && bestFraction > here + 0.05) {
    state.herd.campId = best.id;
    state.herd.daysInCamp = 0;
    state.herd.transit = null;
  }
}

function staff(state: GameState, hands: number, horses: number): void {
  state.story!.costLevers!.maintenance = "maintain";
  while ((state.story?.crew?.length ?? 0) < hands) {
    if (freeWorkerHouseSlots(state) < 1) {
      const built = buildWorkerHouse(state);
      if (!built.ok) break;
    }
    const hired = hireWorker(state);
    if (!hired.ok) break;
  }
  while ((state.story?.horses?.length ?? 0) < horses) {
    const bought = buyHorse(state);
    if (!bought.ok) break;
  }
}

function playYearSteps(state: GameState, mode: "careful" | "solo" | "none" | "big", split: Split): { score: number; income: number; expense: number } {
  const baseline = createYearBaseline(state, 1);
  const milestones = defaultMilestones();
  let seenMonth = state.story?.lastMonthKey ?? "";
  const startYear = state.date.year;
  for (let guard = 0; guard < 80; guard += 1) {
    if (mode === "none") {
      state.story!.costLevers!.maintenance = "defer";
      state.story!.crew = [];
      state.story!.farmhand.hired = false;
    } else {
      for (const item of [...(state.story?.breaks ?? [])]) repairBreak(state, item.id);
      if (state.story?.playerLoop?.lickStatus === "due") chooseSeasonLick(state, recommendedLick(state));
    }
    rotate(state);
    stepDay(state);
    sellOfftake(state);
    if (mode !== "none") {
      for (const item of [...(state.story?.breaks ?? [])]) repairBreak(state, item.id);
    }
    const key = state.story?.lastMonthKey ?? "";
    if (key !== seenMonth && state.story?.lastCosts) {
      const costs = state.story.lastCosts;
      split.wages += costs.wages;
      split.rations += costs.rations;
      split.labour += costs.labour;
      split.lick += costs.lick;
      split.diesel += costs.diesel;
      split.repairs += costs.repairs;
      split.horses += costs.horses;
      split.other += costs.other;
      split.total += costs.total;
      seenMonth = key;
    }
    if (state.date.month === 7 && state.date.day === 1 && state.date.year > startYear) break;
  }
  if (state.story?.playerLoop) {
    milestones.restCamp = state.camps.some((camp) => camp.restDays >= 10);
    milestones.sellBeforeDrought = Boolean(state.story.soldBeforeDryPinch);
    milestones.keepWaterRunning = (state.story.playerLoop.waterRoundsMissedDry ?? 0) === 0;
  }
  const report = buildYearEndReport(state, 1, baseline, milestones, { bankrupt: state.cashNad < -20000, herdLost: state.herd.headCount < 5 });
  const books = yearMoney(state);
  if (state.story) state.story.yearLedger = { incomeNad: 0, expenseNad: 0 };
  return { score: report.score, income: Math.round(books.incomeNad), expense: Math.round(books.expenseNad) };
}

describe("balance runs", () => {
  it("plays five years careful, solo, with no crew, and with a big crew", () => {
    const modes = ["careful", "solo", "none", "big"] as const;
    const runs = modes.map((mode) => {
      const state = ranch();
      if (mode === "careful") staff(state, 2, 2);
      if (mode === "solo") {
        state.story!.crew = [];
        state.story!.farmhand.hired = false;
        state.story!.costLevers!.maintenance = "maintain";
      }
      if (mode === "big") staff(state, 6, 4);
      if (mode === "none") {
        state.story!.crew = [];
        state.story!.farmhand.hired = false;
        state.story!.costLevers!.maintenance = "defer";
      }
      const years = [];
      for (let year = 1; year <= 5; year += 1) {
        const split = emptySplit();
        const result = playYearSteps(state, mode, split);
        years.push({
          year,
          cash: Math.round(state.cashNad),
          income: result.income,
          expense: result.expense,
          costs: {
            wages: Math.round(split.wages),
            rations: Math.round(split.rations),
            labour: Math.round(split.labour),
            lick: Math.round(split.lick),
            diesel: Math.round(split.diesel),
            repairs: Math.round(split.repairs),
            horses: Math.round(split.horses),
            other: Math.round(split.other),
            total: Math.round(split.total),
          },
          head: state.herd.headCount,
          cows: state.story?.composition.cow ?? 0,
          condition: Math.round(state.herd.condition * 10) / 10,
          score: result.score,
        });
      }
      return {
        mode,
        crew: state.story?.crew?.length ?? 0,
        horses: state.story?.horses?.length ?? 0,
        years,
      };
    });

    const careful = runs[0].years;
    const solo = runs[1].years;
    const none = runs[2].years;
    const big = runs[3].years;
    const dir = path.resolve("docs/screenshots/depth-batch2");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "runs.json"),
      JSON.stringify(
        {
          before: {
            note: "Fix batch 4 careful run, before workers, horses, and upkeep.",
            year5Cash: 2204640,
            year2Income: 591067,
            year2Spend: 293631,
          },
          runs,
        },
        null,
        2,
      ),
    );
    for (const run of [careful, solo, none, big]) {
      for (let i = 1; i < run.length; i += 1) {
        const prev = run[i - 1];
        const next = run[i];
        if (next.condition < prev.condition && next.head < prev.head) {
          expect(next.score).toBeLessThanOrEqual(prev.score);
        }
        if (next.condition < 10) expect(next.score).toBeLessThan(40);
      }
      if (run[0].condition < 10) expect(run[0].score).toBeLessThan(40);
    }
    for (const year of careful) expect(year.score).toBe(100);
    for (const year of big) expect(year.score).toBeGreaterThanOrEqual(95);
    expect(careful[4].cash).toBeGreaterThan(1_000_000);
    expect(careful[4].cash).toBeLessThan(1_700_000);
    expect(careful[4].head).toBeGreaterThan(careful[0].head);
    expect(careful[4].condition).toBeGreaterThan(50);
    expect(careful[1].income / careful[1].expense).toBeLessThan(1.6);
    expect(solo[0].condition).toBeGreaterThan(40);
    expect(solo[0].cash).toBeGreaterThan(400_000);
    expect(solo[4].condition).toBeLessThan(solo[0].condition);
    expect(none[0].condition).toBe(0);
    expect(none[4].condition).toBeLessThan(careful[4].condition - 5);
    expect(big[4].cash).toBeLessThan(careful[4].cash);
  });
});
