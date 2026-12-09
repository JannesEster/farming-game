import { formatNad } from "../sim/format";
import { CONFIG } from "../sim/config";
import { STEP2 } from "../sim/step2Config";
import { payForSolarUpgrade, seasonAppropriateLick } from "../sim/levers";
import { answerMorningDecision } from "../sim/morningPlay";
import { resolvePlayerEvent } from "../sim/playerEvents";
import type { LickChoice, MaintenanceMode, PumpChoice, WorkJobId, WorkPriority } from "../sim/storyTypes";
import { setWorkPriority, WORK_JOB_LABELS, defaultWorkGrid, julyWaterLine } from "../sim/workGrid";
import { buildWorkerHouse, countWorkerHouses, freeWorkerHouseSlots } from "../sim/housing";
import { STEP3A } from "../sim/step3aConfig";
import { buyHorse, hireWorker, releaseWorker, repairBreak, text, wageBill } from "../sim/depth2";
import { monthlyOperatingCosts } from "../sim/economy";
import { requestSheetChrome } from "./hud";
import type { GameState } from "../sim/types";

export type OpsFocus = "default" | "event" | "grid" | "levers";

export type OpsSheet = {
  open(focus?: OpsFocus): void;
  close(): void;
  isOpen(): boolean;
  refresh(state: GameState): void;
  destroy(): void;
};

export function mountOpsSheet(options: {
  getState: () => GameState;
  onChange: () => void;
  onToast: (text: string) => void;
  onCritical?: (title: string, body: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
}): OpsSheet {
  const root = document.getElementById("hud-root");
  if (!root) throw new Error("Missing HUD root for ops sheet.");

  const sheet = document.createElement("section");
  sheet.className = "sheet ops-sheet";
  sheet.id = "ops-sheet";
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="sheet-summary ops-summary" role="button" tabindex="0">
      <span class="sheet-line" id="ops-title">Ranch ops</span>
      <button type="button" class="icon-btn sheet-close" id="ops-close" aria-label="Close ranch ops">×</button>
    </div>
    <div id="ops-spend-confirm" class="spend-confirm" hidden>
      <p id="ops-spend-text"></p>
      <button type="button" class="pill-btn confirm" id="ops-spend-yes">Confirm</button>
      <button type="button" class="pill-btn ghost" id="ops-spend-no">Cancel</button>
    </div>
    <div class="sheet-detail" id="ops-detail">
      <div id="ops-event" class="ops-event-top ops-hide-on-lever-focus ops-hide-on-grid-focus" hidden>
        <h3 class="ops-heading" id="ops-event-title"></h3>
        <p class="extra" id="ops-event-body"></p>
        <p class="extra warn" id="ops-event-ignore"></p>
        <div id="ops-event-actions"></div>
      </div>
      <h3 class="ops-heading ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-heading-people">People</h3>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-farmhand-status"></p>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-housing-status"></p>
      <div id="ops-crew" class="ops-hide-on-event-focus ops-hide-on-lever-focus"></div>
      <button type="button" class="pill-btn ghost ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-hire-btn">Hire a farmhand</button>
      <button type="button" class="pill-btn ghost ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-build-house-btn">Build worker house (${formatNad(STEP3A.workerHouseBuildCostNad)})</button>
      <h3 class="ops-heading ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-heading-grid">Jobs</h3>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-july"></p>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-priority-hint"></p>
      <div class="work-grid ops-hide-on-event-focus ops-hide-on-lever-focus" id="work-grid"></div>
      <label class="market-field ops-hide-on-event-focus" id="ops-lick-field">Lick
        <select id="lever-lick">
          <option value="summer_phosphate_p6">Summer phosphate P6</option>
          <option value="summer_phosphate_p12">Summer phosphate P12</option>
          <option value="winter_protein_urea">Winter protein urea</option>
        </select>
      </label>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-goal"></p>
      <h3 class="ops-heading ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-heading-horses">Horses</h3>
      <p class="extra ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-horse-status"></p>
      <div id="ops-horses" class="ops-hide-on-event-focus ops-hide-on-lever-focus"></div>
      <button type="button" class="pill-btn ghost ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-buy-horse">Buy a horse</button>
      <h3 class="ops-heading ops-hide-on-event-focus ops-hide-on-lever-focus" id="ops-heading-breaks">Breaks</h3>
      <div id="ops-breaks" class="ops-hide-on-event-focus ops-hide-on-lever-focus"></div>
      <h3 class="ops-heading ops-hide-on-event-focus" id="ops-heading-money">Money</h3>
      <p class="extra ops-hide-on-event-focus" id="ops-money"></p>
      <button type="button" class="pill-btn ghost ops-hide-on-event-focus" id="ops-lang">Afrikaans</button>
      <h3 class="ops-heading" id="ops-heading-levers">Other costs</h3>
      <label class="market-field ops-hide-on-grid-focus">Water pumping
        <select id="lever-pump">
          <option value="windmill">Windmill (low running cost)</option>
          <option value="diesel">Diesel pump (high fuel)</option>
          <option value="solar">Solar pump (upfront + low fuel)</option>
        </select>
      </label>
      <button type="button" class="pill-btn ghost ops-hide-on-grid-focus" id="lever-solar-pay">Pay solar install (${formatNad(STEP2.solarPumpUpfrontNad)})</button>
      <label class="market-field ops-hide-on-grid-focus">Bakkie runs per month
        <input id="lever-runs" type="number" min="${STEP2.bakkieRunsMin}" max="${STEP2.bakkieRunsMax}" value="${STEP2.bakkieRunsDefault}" />
      </label>
      <label class="market-field ops-hide-on-grid-focus">Maintenance
        <select id="lever-maintain">
          <option value="maintain">Routine maintenance</option>
          <option value="defer">Skip maintenance (risky)</option>
        </select>
      </label>
      <div id="ops-morning" class="ops-hide-on-event-focus ops-hide-on-lever-focus ops-hide-on-grid-focus" hidden>
        <h3 class="ops-heading">Morning choice</h3>
        <p class="extra" id="ops-morning-text"></p>
        <div id="ops-morning-actions"></div>
      </div>
    </div>
  `;
  root.appendChild(sheet);

  const closeBtn = sheet.querySelector<HTMLButtonElement>("#ops-close")!;
  const hireBtn = sheet.querySelector<HTMLButtonElement>("#ops-hire-btn")!;
  const buildHouseBtn = sheet.querySelector<HTMLButtonElement>("#ops-build-house-btn")!;
  const buyHorseBtn = sheet.querySelector<HTMLButtonElement>("#ops-buy-horse")!;
  const langBtn = sheet.querySelector<HTMLButtonElement>("#ops-lang")!;
  const crewEl = sheet.querySelector<HTMLElement>("#ops-crew")!;
  const horseEl = sheet.querySelector<HTMLElement>("#ops-horses")!;
  const horseStatus = sheet.querySelector<HTMLElement>("#ops-horse-status")!;
  const breakEl = sheet.querySelector<HTMLElement>("#ops-breaks")!;
  const moneyEl = sheet.querySelector<HTMLElement>("#ops-money")!;
  const housingStatus = sheet.querySelector<HTMLElement>("#ops-housing-status")!;
  const workGridEl = sheet.querySelector<HTMLElement>("#work-grid")!;
  const goalEl = sheet.querySelector<HTMLElement>("#ops-goal")!;
  const julyEl = sheet.querySelector<HTMLElement>("#ops-july")!;
  const farmhandStatus = sheet.querySelector<HTMLElement>("#ops-farmhand-status")!;
  const lickSel = sheet.querySelector<HTMLSelectElement>("#lever-lick")!;
  const pumpSel = sheet.querySelector<HTMLSelectElement>("#lever-pump")!;
  const runsEl = sheet.querySelector<HTMLInputElement>("#lever-runs")!;
  const maintSel = sheet.querySelector<HTMLSelectElement>("#lever-maintain")!;
  const solarBtn = sheet.querySelector<HTMLButtonElement>("#lever-solar-pay")!;
  const morningBox = sheet.querySelector<HTMLElement>("#ops-morning")!;
  const morningText = sheet.querySelector<HTMLElement>("#ops-morning-text")!;
  const morningActions = sheet.querySelector<HTMLElement>("#ops-morning-actions")!;
  const eventBox = sheet.querySelector<HTMLElement>("#ops-event")!;
  const eventTitle = sheet.querySelector<HTMLElement>("#ops-event-title")!;
  const eventBody = sheet.querySelector<HTMLElement>("#ops-event-body")!;
  const eventIgnore = sheet.querySelector<HTMLElement>("#ops-event-ignore")!;
  const eventActions = sheet.querySelector<HTMLElement>("#ops-event-actions")!;

  const jobs: WorkJobId[] = ["check_water", "fix_fences", "fill_lick", "move_herd_help"];

  const priorityKeys = ["priorityOff", "priorityLow", "priorityNormal", "priorityHigh"] as const;

  const renderWorkGrid = (state: GameState): void => {
    workGridEl.replaceChildren();
    const grid = state.story?.workGrid ?? defaultWorkGrid();
    const hint = sheet.querySelector<HTMLElement>("#ops-priority-hint");
    if (hint) hint.textContent = text(state, "priorityHint");
    for (const job of jobs) {
      const row = document.createElement("div");
      row.className = "work-grid-row";
      const label = document.createElement("span");
      label.textContent = WORK_JOB_LABELS[job];
      const select = document.createElement("select");
      select.dataset.job = job;
      for (const pri of [0, 1, 2, 3] as WorkPriority[]) {
        const opt = document.createElement("option");
        opt.value = String(pri);
        opt.textContent = text(state, priorityKeys[pri]);
        if (grid[job] === pri) opt.selected = true;
        select.appendChild(opt);
      }
      select.addEventListener("change", () => {
        setWorkPriority(state, job, Number(select.value) as WorkPriority);
        options.onChange();
        refresh(state);
      });
      row.append(label, select);
      workGridEl.appendChild(row);
    }
  };

  const applyLeversFromUi = (state: GameState): void => {
    const levers = state.story?.costLevers;
    if (!levers) return;
    levers.lick = lickSel.value as LickChoice;
    levers.pump = pumpSel.value as PumpChoice;
    levers.bakkieRunsPerMonth = Math.max(
      STEP2.bakkieRunsMin,
      Math.min(STEP2.bakkieRunsMax, Number.parseInt(runsEl.value, 10) || STEP2.bakkieRunsDefault),
    );
    levers.maintenance = maintSel.value as MaintenanceMode;
  };

  let open = false;

  const refresh = (state: GameState): void => {
    const play = state.story?.dailyPlay;
    if (play) {
      goalEl.textContent = play.goalMet ? `Today: ${play.goalText} (done)` : `Today: ${play.goalText}`;
    }
    const lang = state.story?.uiLang === "af" ? "af" : "en";
    julyEl.textContent = julyWaterLine(CONFIG, lang);
    const presence = state.story?.farmhandPresence;
    const houses = countWorkerHouses(state);
    const free = freeWorkerHouseSlots(state);
    const crew = state.story?.crew ?? [];
    const pay = wageBill(state);
    const houseWord = text(state, houses === 1 ? "workerHouse" : "workerHouses");
    const slotWord = text(state, free === 1 ? "freeSlot" : "freeSlots");
    housingStatus.textContent = `${houses} ${houseWord}, ${free} ${slotWord}.`;
    hireBtn.textContent = `${text(state, "hire")} (N$${Math.round(pay.workers ? pay.total / Math.max(1, pay.workers) : CONFIG.crewUpkeep.workerCashWageNadPerMonth + CONFIG.crewUpkeep.workerRationNadPerMonth).toLocaleString("en-NA")}/mo)`;
    hireBtn.hidden = crew.length >= CONFIG.crewUpkeep.maxWorkers;
    hireBtn.disabled = free < 1;
    farmhandStatus.textContent =
      crew.length === 0
        ? free < 1
          ? text(state, "noHouse")
          : state.story?.uiLang === "af"
            ? "Geen plaaswerker nie. Jy doen elke taak self, en die dag raak vol."
            : "No farmhand yet. You do every job yourself until you hire someone."
        : presence
          ? `${crew[0]?.name ?? "Piet"}: ${presence.activityLabel}`
          : crew.map((worker) => worker.name).join(", ");
    crewEl.replaceChildren();
    for (const worker of crew) {
      const row = document.createElement("p");
      row.className = "extra";
      const jobs = worker.jobsLeft;
      row.textContent = `${worker.name}. ${text(state, "wageLine")} N$${Math.round(CONFIG.crewUpkeep.workerCashWageNadPerMonth).toLocaleString("en-NA")}, ${text(state, "rationLine")} N$${Math.round(CONFIG.crewUpkeep.workerRationNadPerMonth).toLocaleString("en-NA")}. ${jobs} ${text(state, "jobsLeft")}.`;
      const letGo = document.createElement("button");
      letGo.type = "button";
      letGo.className = "pill-btn ghost";
      letGo.textContent = text(state, "letGo");
      letGo.addEventListener("click", () => {
        const res = releaseWorker(state, worker.id);
        options.onToast(res.message);
        if (res.ok) options.onChange();
        refresh(state);
      });
      row.appendChild(letGo);
      crewEl.appendChild(row);
    }
    buildHouseBtn.hidden = houses >= 6;
    const horses = state.story?.horses ?? [];
    horseStatus.textContent =
      horses.length === 0
        ? state.story?.uiLang === "af"
          ? "Geen perd nie. 'n Tropskuif te voet is stadiger."
          : "No horse. A herd move on foot is slower."
        : horses
            .map((horse) => `${horse.name}: ${horse.lame ? text(state, "horseLame") : text(state, "horseSound")}`)
            .join(". ");
    horseEl.replaceChildren();
    buyHorseBtn.textContent = `${text(state, "buyHorse")} (${formatNad(CONFIG.crewUpkeep.horsePurchaseNad)})`;
    buyHorseBtn.hidden = horses.length >= CONFIG.crewUpkeep.maxHorses;
    breakEl.replaceChildren();
    const breaks = state.story?.breaks ?? [];
    if (breaks.length === 0) {
      const quiet = document.createElement("p");
      quiet.className = "extra";
      quiet.textContent = state.story?.uiLang === "af" ? "Niks is stukkend nie." : "Nothing is broken.";
      breakEl.appendChild(quiet);
    }
    for (const item of breaks) {
      const row = document.createElement("p");
      row.className = "extra";
      row.textContent = `${item.kind} ${formatNad(item.repairNad)}`;
      const fix = document.createElement("button");
      fix.type = "button";
      fix.className = "pill-btn ghost";
      fix.textContent = text(state, "repair");
      fix.addEventListener("click", () => {
        const res = repairBreak(state, item.id);
        options.onToast(res.message);
        if (res.ok) options.onChange();
        refresh(state);
      });
      row.appendChild(fix);
      breakEl.appendChild(row);
    }
    const bill = monthlyOperatingCosts(state);
    moneyEl.textContent = [
      `${text(state, "wageLine")} ${formatNad(bill.wages)}`,
      `${text(state, "rationLine")} ${formatNad(bill.rations)}`,
      `Lick ${formatNad(bill.lick)}`,
      `Diesel ${formatNad(bill.diesel)}`,
      `Repairs ${formatNad(bill.repairs)}`,
      `Horses ${formatNad(bill.horses)}`,
      `Other ${formatNad(bill.other)}`,
      `Total ${formatNad(bill.total)}`,
    ].join(". ");
    langBtn.textContent = text(state, "langToggle");
    renderWorkGrid(state);
    const levers = state.story?.costLevers;
    if (levers) {
      lickSel.value = levers.lick;
      pumpSel.value = levers.pump;
      runsEl.value = String(levers.bakkieRunsPerMonth);
      maintSel.value = levers.maintenance;
      solarBtn.hidden = levers.solarPaid || levers.pump === "solar";
    }
    const suggested = seasonAppropriateLick(state.date.month);
    lickSel.title = `Season hint: ${suggested}`;
    morningBox.hidden = !play?.morningDecisionId || play.morningDecisionAnswered;
    if (!morningBox.hidden && play?.morningDecisionId) {
      morningText.textContent = "Open the morning letter or pick below.";
      morningActions.replaceChildren();
      const labels: Record<string, string> = {
        one_trip: "One long round",
        two_trips: "Two short trips",
        far_first: "Far windmill",
        near_first: "Near trough",
        yes_fence: "Fence first",
        no_fence: "Leave fence",
      };
      const ids =
        play.morningDecisionId === "lick_batch"
          ? ["one_trip", "two_trips"]
          : play.morningDecisionId === "water_round"
            ? ["far_first", "near_first"]
            : ["yes_fence", "no_fence"];
      for (const id of ids) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pill-btn ghost";
        btn.textContent = labels[id] ?? id;
        btn.addEventListener("click", () => {
          const msg = answerMorningDecision(state, id);
          options.onToast(msg);
          options.onChange();
          refresh(state);
        });
        morningActions.appendChild(btn);
      }
    }
    const ev = state.story?.pendingPlayerEvent;
    eventBox.hidden = !ev;
    if (ev) {
      eventTitle.textContent = ev.title;
      eventBody.textContent = ev.body;
      eventIgnore.textContent = ev.ignoreConsequence;
      eventActions.replaceChildren();
      for (const action of ev.actions) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = ev.critical ? "pill-btn confirm" : "pill-btn ghost";
        btn.textContent = action.label;
        btn.addEventListener("click", () => {
          const res = resolvePlayerEvent(state, action.id);
          options.onToast(res.message);
          if (res.card) options.onCritical?.(res.card.title, res.card.body);
          options.onChange();
          refresh(state);
        });
        eventActions.appendChild(btn);
      }
    }
  };

  const close = (): void => {
    open = false;
    sheet.hidden = true;
    const confirm = sheet.querySelector<HTMLElement>("#ops-spend-confirm");
    if (confirm) confirm.hidden = true;
    requestSheetChrome();
    options.onClose?.();
  };

  closeBtn.addEventListener("click", close);
  hireBtn.addEventListener("click", () => {
    const state = options.getState();
    const res = hireWorker(state);
    options.onToast(res.message);
    if (res.ok) options.onChange();
    refresh(state);
  });
  buyHorseBtn.addEventListener("click", () => {
    const state = options.getState();
    const res = buyHorse(state);
    options.onToast(res.message);
    if (res.ok) options.onChange();
    refresh(state);
  });
  langBtn.addEventListener("click", () => {
    const state = options.getState();
    if (state.story) state.story.uiLang = state.story.uiLang === "af" ? "en" : "af";
    options.onChange();
    refresh(state);
  });
  const spendBox = sheet.querySelector<HTMLElement>("#ops-spend-confirm")!;
  const spendText = sheet.querySelector<HTMLElement>("#ops-spend-text")!;
  const spendYes = sheet.querySelector<HTMLButtonElement>("#ops-spend-yes")!;
  const spendNo = sheet.querySelector<HTMLButtonElement>("#ops-spend-no")!;
  let pendingSpend: "house" | "solar" | null = null;

  const hideSpend = (): void => {
    pendingSpend = null;
    spendBox.hidden = true;
  };

  const askSpend = (kind: "house" | "solar"): void => {
    const state = options.getState();
    const cost = kind === "house" ? STEP3A.workerHouseBuildCostNad : STEP2.solarPumpUpfrontNad;
    const what = kind === "house" ? "the worker house" : "the solar pump";
    const after = state.cashNad - cost;
    pendingSpend = kind;
    spendText.textContent = `Pay ${formatNad(cost)} for ${what}? Cash after that is ${formatNad(after)}.`;
    spendBox.hidden = false;
  };

  buildHouseBtn.addEventListener("click", () => askSpend("house"));
  spendNo.addEventListener("click", hideSpend);
  spendYes.addEventListener("click", () => {
    const state = options.getState();
    const kind = pendingSpend;
    hideSpend();
    if (kind === "house") {
      const res = buildWorkerHouse(state);
      options.onToast(res.message);
      if (res.ok) options.onChange();
    } else if (kind === "solar") {
      const res = payForSolarUpgrade(state);
      options.onToast(res.message);
      if (res.ok) {
        pumpSel.value = "solar";
        options.onChange();
      }
    }
    refresh(state);
  });
  for (const el of [lickSel, pumpSel, maintSel]) {
    el.addEventListener("change", () => {
      applyLeversFromUi(options.getState());
      options.onChange();
    });
  }
  runsEl.addEventListener("change", () => {
    applyLeversFromUi(options.getState());
    options.onChange();
  });
  solarBtn.addEventListener("click", () => askSpend("solar"));

  return {
    open(focus: OpsFocus = "default") {
      open = true;
      sheet.hidden = false;
      sheet.dataset.focus = focus;
      requestSheetChrome();
      const state = options.getState();
      refresh(state);
      if (focus === "levers") {
        const anchor = sheet.querySelector("#ops-heading-levers");
        anchor?.scrollIntoView({ block: "start" });
        sheet.querySelector("#ops-detail")?.scrollTo({ top: (anchor as HTMLElement)?.offsetTop ?? 0 });
      }
      options.onOpen?.();
    },
    close,
    isOpen: () => open,
    refresh,
    destroy() {
      sheet.remove();
    },
  };
}
