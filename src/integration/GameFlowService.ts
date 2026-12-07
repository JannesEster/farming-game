import Phaser from "phaser";
import { isSeasonStart, seasonReviewKey } from "../sim/calendar";
import type { GameState } from "../sim/types";
import type { Hud } from "../render/hud";
import { NotificationBus } from "./events";
import { createYearBaseline, detectMilestones } from "./goals";
import type { StoryEconomyPort } from "./interfaces";
import { generateFarmOffers } from "../picker/generateOffers";
import { defaultFlowMeta, defaultMilestones } from "./metaDefaults";
import {
  clearSlot,
  getActiveSlotId,
  listSlotSummaries,
  readSlot,
  SAVE_FORMAT_VERSION,
  setActiveSlotId,
  SLOT_COUNT,
  writeSlot,
  type SavedSlotPayload,
  type YearStartSnapshot,
} from "./saveSlots";
import { createStoryEventsAdapter } from "./storyEventsAdapter";
import { createStoryEconomy } from "./storyEconomyAdapter";
import { stateFromOfferCard } from "./pickerAdapter";
import { CONFIG } from "../sim/config";
import { defaultNotificationState, emitNotification } from "../sim/notifications";
import { gameOverText, resetPlayerLoopForNewYear } from "../sim/playerLoop";
import { julyJobsBanner } from "../sim/workGrid";
import { createGame } from "../sim/simulation";
import type { FarmOfferCard } from "../picker/types";
import {
  closePickerScreen,
  openOfferPicker,
  openStartScreen,
  setPickerFlowHost,
  installPickerCaptureBridge,
} from "../picker/flow";
import { transition, type FlowEvent } from "./stateMachine";
import {
  activeStep,
  advanceTutorial,
  tutorialActionForSimEvent,
  type TutorialStep,
} from "./tutorial";
import type { TutorialStepId } from "./types";
import type { FlowMeta, FlowPhase, FlowRuntime, YearEndReport } from "./types";
import { mountFlowUi, type FlowUi } from "./ui/mountFlowUi";

/**
 * What to do with the farm scene when play resumes.
 * A running scene with nothing new to load is left alone. Restarting it
 * (the old year-end path) shuts the scene down and the next frame calls
 * setTexture on a tree sprite whose scene is already gone.
 */
export function farmSceneHandoff(input: {
  active: boolean;
  paused: boolean;
  pending: boolean;
}): "start" | "resume" | "leave" {
  // Phaser reports a paused scene as not active. Pending work still has to
  // start, so a menu Continue reloads the slot. A pause with nothing new to
  // load resumes. Restarting that scene was the year-end 'sys' crash.
  if (input.pending) return "start";
  if (input.paused) return "resume";
  if (!input.active) return "start";
  return "leave";
}

let singleton: GameFlowService | null = null;

export function getGameFlow(): GameFlowService {
  if (!singleton) singleton = new GameFlowService();
  return singleton;
}

export class GameFlowService {
  readonly bus = new NotificationBus();
  readonly storyEvents = createStoryEventsAdapter(this.bus, this);
  private economy: StoryEconomyPort = createStoryEconomy(defaultFlowMeta());
  private runtime: FlowRuntime = {
    phase: "boot",
    meta: defaultFlowMeta(),
    slotId: getActiveSlotId(),
    gameState: null,
  };
  private ui: FlowUi | null = null;
  private game: Phaser.Game | null = null;
  private farmSceneKey = "farm";
  private pendingState: GameState | null = null;
  private yearEndReport: YearEndReport | null = null;
  private hudUnsub: (() => void) | null = null;
  private farmHud: Hud | null = null;
  /** Player closed the current tip. The step stays until they do it. The clock may run. */
  private tutorialCardClosed = false;
  private hudPanels = { market: false, herdSheet: false };
  /** Morning the current year opened. Kept when the run fails. */
  private yearStart: YearStartSnapshot | null = null;

  boot(game: Phaser.Game): void {
    this.game = game;
    setPickerFlowHost({
      hasSavedGame: () => Boolean(readSlot(this.runtime.slotId)),
      onContinue: () => this.dispatch({ type: "PRESS_CONTINUE", hasSave: Boolean(readSlot(this.runtime.slotId)) }),
      onRequestOffers: () => this.dispatch({ type: "PRESS_NEW_GAME" }),
      onPurchased: (state, offer) => this.pickFarmPurchase(state, offer),
      slots: () =>
        listSlotSummaries().map((slot) => ({
          id: slot.slotId,
          occupied: slot.occupied,
          label: slot.dateLabel ?? "Saved",
        })),
      activeSlot: () => this.runtime.slotId,
      onSelectSlot: (slotId) => this.selectSlot(slotId),
    });
    this.ui = mountFlowUi({
      onYearEndContinue: () => this.onYearEndContinue(),
      onGameOverReload: () => this.reloadYearStart(),
      onGameOverNewFarm: () => this.startNewFarm(),
      onTutorialSkip: () => this.skipTutorial(),
      onTutorialNext: () => this.dismissTutorialStep(),
    });
    this.dispatch({ type: "BOOT_DONE" });
    this.applyCaptureOverrides();
    const capture = new URLSearchParams(window.location.search).get("capture");
    if (capture === "picker") {
      openOfferPicker();
      installPickerCaptureBridge();
    }
    this.installFlowCaptureBridge();
  }

  private installFlowCaptureBridge(): void {
    if (typeof window === "undefined") return;
    (window as Window & { __flowCapture?: Record<string, unknown> }).__flowCapture = {
      ...this.exposeCaptureApi(),
    };
  }

  private applyCaptureOverrides(): void {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const flow = params.get("flowCapture");
    const offerId = params.get("offer");
    if (params.get("capture") === "1" && params.get("farm") === "default") {
      const card = generateFarmOffers(88001).find((o) => o.playable);
      if (card) {
        this.pickFarmPurchase(createGame(CONFIG.worldSeed), card);
        this.runtime.meta.tutorial = {
          completed: true,
          skipped: true,
          currentStepId: null,
          finishedStepIds: [],
        };
        this.ui?.hideTutorial();
        return;
      }
    }
    if (params.get("capture") === "1" && offerId) {
      const card = generateFarmOffers(88001).find((o) => o.id === offerId);
      if (card?.playable) {
        this.pickFarmPurchase(stateFromOfferCard(card), card);
        this.runtime.meta.tutorial = {
          completed: true,
          skipped: true,
          currentStepId: null,
          finishedStepIds: [],
        };
        this.ui?.hideTutorial();
        this.persist();
        return;
      }
    }
    if (params.get("capture") === "1" && !flow) {
      this.startStubFarm();
      return;
    }
    if (flow === "tutorial") {
      this.runtime.meta.tutorial = {
        completed: false,
        skipped: false,
        currentStepId: "selectHerd",
        finishedStepIds: [],
      };
      this.startStubFarm();
      this.ui?.hideAll();
    } else if (flow === "yearend") {
      this.startStubFarm();
      this.yearEndReport = this.economy.buildYearEndReport(
        this.runtime.gameState!,
        this.runtime.meta.farmYear,
      );
      this.runtime.phase = "yearEndReview";
      this.syncUi();
      this.pauseFarmScene(true);
    }
  }

  dispatch(event: FlowEvent): void {
    const result = transition(this.runtime.phase, event);
    if (!result.ok) {
      this.bus.toast(result.reason, "warn");
      return;
    }
    this.runtime.phase = result.phase;
    this.onPhaseEntered(event);
    this.syncUi();
  }

  private onPhaseEntered(event: FlowEvent): void {
    switch (this.runtime.phase) {
      case "start":
        this.pauseFarmScene(true);
        this.runtime.gameState = null;
        break;
      case "farmPicker":
        this.pauseFarmScene(true);
        break;
      case "playing":
        if (event.type === "PRESS_CONTINUE") {
          this.resumeFromSlot();
          if (this.runtime.meta.gameOverReason) {
            this.runtime.phase = "gameOver";
            this.pauseFarmScene(true);
            break;
          }
        } else if (event.type === "OFFER_SELECTED" || event.type === "YEAR_END_CONTINUE") {
          /* state already set */
        } else if (event.type === "PLAY_BEGIN") {
          /* noop */
        }
        this.startOrResumeFarmScene();
        this.reopenUnfinishedYearEnd();
        break;
      case "yearEndReview":
        // Leave the farm scene running. This branch runs from inside
        // FarmScene.update. Pausing the scene there, then resuming it from
        // Next season, touches a scene plugin whose scene is already gone
        // and throws "reading 'sys'". The card and the scene update hold
        // the clock instead.
        break;
      case "gameOver":
        this.pauseFarmScene(true);
        this.persist();
        break;
      default:
        break;
    }
  }

  pickFarmPurchase(state: GameState, offer: FarmOfferCard): void {
    this.runtime.meta = {
      ...defaultFlowMeta(),
      farmOfferId: offer.id,
      yearBaseline: createYearBaseline(state, 1),
      farmYear: 1,
    };
    this.economy = createStoryEconomy(this.runtime.meta);
    this.runtime.gameState = state;
    explainJulyJobs(state, this.runtime.meta.farmYear);
    this.pendingState = state;
    this.tutorialCardClosed = false;
    this.captureYearStart();
    closePickerScreen();
    const next = transition(this.runtime.phase, { type: "OFFER_SELECTED" });
    this.runtime.phase = next.ok ? next.phase : "playing";
    this.onPhaseEntered({ type: "OFFER_SELECTED" });
    this.syncUi();
    this.persist();
    const step = activeStep(this.runtime.meta.tutorial);
    if (step) this.showTutorial(step);
  }

  private resumeFromSlot(): void {
    const slot = readSlot(this.runtime.slotId);
    if (!slot) return;
    this.runtime.meta = slot.meta;
    if (this.runtime.meta.gameOverDetail === undefined) this.runtime.meta.gameOverDetail = null;
    this.runtime.gameState = slot.state;
    this.yearStart = slot.yearStart ?? null;
    explainJulyJobs(slot.state, this.runtime.meta.farmYear);
    this.pendingState = slot.state;
    this.economy = createStoryEconomy(this.runtime.meta);
  }

  private startStubFarm(): void {
    if (this.runtime.phase !== "farmPicker" && this.runtime.phase !== "playing") {
      this.runtime.phase = "farmPicker";
    }
    const offers = generateFarmOffers(3300);
    const card = offers.find((o) => o.playable) ?? offers[0];
    if (card?.playable) this.pickFarmPurchase(stateFromOfferCard(card), card);
    this.ui?.hideAll();
  }

  consumeGameStateForScene(): GameState | null {
    const state = this.pendingState;
    this.pendingState = null;
    return state;
  }

  selectSlot(slotId: number): void {
    if (!Number.isInteger(slotId) || slotId < 0 || slotId >= SLOT_COUNT) return;
    this.runtime.slotId = slotId;
    setActiveSlotId(slotId);
    if (this.runtime.phase === "start") openStartScreen();
  }

  setHudPanel(panel: "market" | "herdSheet", open: boolean): void {
    this.hudPanels[panel] = open;
    this.syncTutorialForHudPanels();
  }

  private tutorialVisibleForPanels(stepId: TutorialStepId): boolean {
    if (this.hudPanels.market) return stepId === "sellAtMarket";
    if (this.hudPanels.herdSheet) {
      return stepId === "selectHerd" || stepId === "checkGrass";
    }
    if (stepId === "sellAtMarket") return false;
    return true;
  }

  private syncTutorialForHudPanels(): void {
    const step = activeStep(this.runtime.meta.tutorial);
    if (!step || this.tutorialCardClosed || this.runtime.phase !== "playing") {
      this.ui?.hideTutorial();
      return;
    }
    if (!this.tutorialVisibleForPanels(step.id)) {
      this.ui?.hideTutorial();
      return;
    }
    this.ui?.showTutorial(step, this.tutorialDock());
    this.farmHud?.holdToasts();
  }

  private tutorialDock(): { dockTop: boolean; dockBeside: boolean } {
    return {
      dockTop: this.hudPanels.market,
      dockBeside: this.hudPanels.herdSheet && !this.hudPanels.market,
    };
  }

  attachFarmHud(hud: Hud): void {
    this.hudUnsub?.();
    this.farmHud = hud;
    if (activeStep(this.runtime.meta.tutorial)) hud.holdToasts();
    this.hudUnsub = this.bus.subscribe((event) => {
      if (event.type === "toast") hud.setHint(event.message);
    });
  }

  onSimDayAdvanced(state: GameState): void {
    this.runtime.gameState = state;
    explainJulyJobs(state, this.runtime.meta.farmYear);
    this.runtime.meta.milestones = detectMilestones(state, this.runtime.meta.milestones);
    // Month review is the card closeMonth queues on the last day. A second
    // publish here showed the same review again, including on day one.
    if (isSeasonStart(state.date) && this.runtime.meta.yearBaseline) {
      this.openYearEnd(state);
    }
    if (this.economy.isBankrupt(state)) {
      this.runtime.meta.gameOverReason = "bankrupt";
      this.runtime.meta.gameOverDetail = gameOverText(state, "bankrupt");
      this.dispatch({ type: "GAME_OVER", reason: "bankrupt" });
    } else if (this.economy.isHerdLost(state)) {
      this.runtime.meta.gameOverReason = "herdLost";
      this.runtime.meta.gameOverDetail = gameOverText(state, "herdLost");
      this.dispatch({ type: "GAME_OVER", reason: "herdLost" });
    }
    this.persist();
  }

  private openYearEnd(state: GameState): void {
    const key = seasonReviewKey(state.date);
    if (this.runtime.meta.lastYearEndKey === key) return;
    if (this.runtime.phase === "yearEndReview") return;
    this.yearEndReport = this.economy.buildYearEndReport(state, this.runtime.meta.farmYear);
    this.runtime.gameState = state;
    // The morning is not finished until Next season. Writing the key here
    // made a reload, or Main menu, skip the card and skip the year count.
    this.dispatch({ type: "YEAR_END_REACHED" });
  }

  /** The card was up, then the player left before Next season. Show it again. */
  private reopenUnfinishedYearEnd(): void {
    const state = this.runtime.gameState;
    if (!state || this.runtime.phase !== "playing") return;
    if (!isSeasonStart(state.date) || !this.runtime.meta.yearBaseline) return;
    this.openYearEnd(state);
  }

  onYearEndContinue(): void {
    if (!this.runtime.gameState) return;
    this.runtime.meta.lastYearEndKey = seasonReviewKey(this.runtime.gameState.date);
    this.runtime.meta.farmYear += 1;
    this.runtime.meta.milestones = defaultMilestones();
    if (this.runtime.gameState.story) {
      this.runtime.gameState.story.yearLedger = { incomeNad: 0, expenseNad: 0 };
      this.runtime.gameState.story.ledger.incomeNad = 0;
      this.runtime.gameState.story.ledger.expenseNad = 0;
      this.runtime.gameState.story.soldBeforeDryPinch = false;
      this.runtime.gameState.story.waterChecksDryOn = false;
      this.runtime.gameState.story.waterChecksDryOff = false;
      this.runtime.gameState.story.julyJobsExplained = false;
      this.runtime.gameState.story.julyJobsSeen = false;
      for (const camp of this.runtime.gameState.camps) camp.playerGrazed = false;
    }
    this.runtime.meta.yearBaseline = createYearBaseline(
      this.runtime.gameState,
      this.runtime.meta.farmYear,
    );
    resetPlayerLoopForNewYear(this.runtime.gameState);
    this.captureYearStart();
    this.dispatch({ type: "YEAR_END_CONTINUE" });
    this.persist();
  }

  /** Keep the failed slot. The year-start copy is what Reload uses. */
  reloadYearStart(): boolean {
    if (!this.yearStart?.state || !this.yearStart.meta) return false;
    const snap = JSON.parse(JSON.stringify(this.yearStart)) as YearStartSnapshot;
    this.runtime.meta = snap.meta;
    this.runtime.meta.gameOverReason = null;
    this.runtime.meta.gameOverDetail = null;
    this.runtime.gameState = snap.state;
    this.runtime.phase = "playing";
    this.pendingState = snap.state;
    this.economy = createStoryEconomy(this.runtime.meta);
    this.persist();
    this.startOrResumeFarmScene();
    this.syncUi();
    return true;
  }

  /** Leave the failed slot on disk and open the farm picker. */
  startNewFarm(): void {
    this.persist();
    const back = transition(this.runtime.phase, { type: "RETURN_TO_START" });
    this.runtime.phase = back.ok ? back.phase : "start";
    this.pauseFarmScene(true);
    this.syncUi();
    this.dispatch({ type: "PRESS_NEW_GAME" });
  }

  private captureYearStart(): void {
    if (!this.runtime.gameState) return;
    this.yearStart = {
      savedAt: new Date().toISOString(),
      meta: JSON.parse(JSON.stringify(this.runtime.meta)) as FlowMeta,
      state: JSON.parse(JSON.stringify(this.runtime.gameState)) as GameState,
    };
  }

  persist(): void {
    if (!this.runtime.gameState) return;
    const payload: SavedSlotPayload = {
      version: SAVE_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      slotId: this.runtime.slotId,
      meta: this.runtime.meta,
      state: this.runtime.gameState,
      yearStart: this.yearStart,
    };
    writeSlot(this.runtime.slotId, payload);
  }

  runtimePatchState(state: GameState): void {
    this.runtime.gameState = state;
  }

  /** Leave the farm for the start screen and keep the slot save. */
  returnToStart(): void {
    this.persist();
    this.runtime.phase = "start";
    this.pauseFarmScene(true);
    this.syncUi();
  }

  clearActiveSlot(): void {
    clearSlot(this.runtime.slotId);
    this.runtime.gameState = null;
    this.runtime.phase = "start";
    this.pauseFarmScene(true);
    this.syncUi();
    openStartScreen();
  }

  notifySim(event: "herdSelected" | "moveConfirmed" | "speedFast" | "grassChecked" | "salePlanned"): void {
    const action = tutorialActionForSimEvent(event);
    if (!action) return;
    const before = this.runtime.meta.tutorial.currentStepId;
    this.runtime.meta.tutorial = advanceTutorial(this.runtime.meta.tutorial, action);
    if (this.runtime.meta.tutorial.currentStepId === before && !this.runtime.meta.tutorial.completed) return;
    this.tutorialCardClosed = false;
    const step = activeStep(this.runtime.meta.tutorial);
    if (step) this.showTutorial(step);
    else this.closeTutorial();
    this.persist();
  }

  private skipTutorial(): void {
    this.tutorialCardClosed = false;
    this.runtime.meta.tutorial = advanceTutorial(this.runtime.meta.tutorial, "skip");
    this.closeTutorial();
    this.persist();
  }

  private dismissTutorialStep(): void {
    const current = this.runtime.meta.tutorial.currentStepId;
    if (!current || current === "dismissDone") {
      if (current) this.runtime.meta.tutorial = advanceTutorial(this.runtime.meta.tutorial, current);
      this.tutorialCardClosed = false;
      this.closeTutorial();
      this.persist();
      return;
    }
    this.tutorialCardClosed = true;
    this.ui?.hideTutorial();
    this.farmHud?.releaseToasts();
  }

  /** True from the moment a tip is due until the player closes it. */
  isTutorialHoldingSim(): boolean {
    if (this.runtime.phase !== "playing") return false;
    if (this.tutorialCardClosed) return false;
    return activeStep(this.runtime.meta.tutorial) !== null;
  }

  private showTutorial(step: TutorialStep): void {
    if (this.tutorialCardClosed) return;
    if (!this.tutorialVisibleForPanels(step.id)) {
      this.ui?.hideTutorial();
      return;
    }
    this.ui?.showTutorial(step, this.tutorialDock());
    this.farmHud?.holdToasts();
  }

  private closeTutorial(): void {
    this.ui?.hideTutorial();
    this.farmHud?.releaseToasts();
  }

  getPhase(): FlowPhase {
    return this.runtime.phase;
  }

  getYearEndReport(): YearEndReport | null {
    return this.yearEndReport;
  }

  getTutorialStep(): TutorialStep | null {
    return activeStep(this.runtime.meta.tutorial);
  }

  private syncUi(): void {
    if (this.runtime.phase === "start" || this.runtime.phase === "farmPicker") {
      closePickerScreen();
      if (this.runtime.phase === "start") openStartScreen();
      else openOfferPicker();
    } else {
      closePickerScreen();
    }
    this.ui?.render({
      phase: this.runtime.phase,
      yearEnd: this.yearEndReport,
      gameOverReason: this.runtime.meta.gameOverReason,
      gameOverDetail: this.runtime.meta.gameOverDetail,
    });
    if (this.runtime.phase === "playing") {
      const step = activeStep(this.runtime.meta.tutorial);
      if (step) this.showTutorial(step);
    } else {
      // The tip sits above the start screen. Leaving it up blocks Continue.
      this.ui?.hideTutorial();
    }
  }

  showStoryCard(title: string, body: string): void {
    this.bus.toast(`${title}: ${body}`, "info", 8000);
  }

  private startOrResumeFarmScene(): void {
    if (!this.game) return;
    const key = this.farmSceneKey;
    const manager = this.game.scene;
    let paused = false;
    let active = false;
    try {
      const scene = manager.getScene(key);
      if (!scene?.sys) return;
      paused = scene.sys.isPaused();
      active = scene.sys.isActive();
    } catch {
      return;
    }
    const pending = this.pendingState !== null;
    const op = farmSceneHandoff({ active, paused, pending });
    try {
      if (op === "start") {
        const state = this.pendingState ?? this.runtime.gameState;
        this.pendingState = null;
        manager.start(key, { flowState: state });
      } else if (op === "resume") {
        // Systems resume, not ScenePlugin.resume. The plugin only queues an
        // op, and that queue is what ran after a pause taken inside update.
        manager.resume(key);
      }
    } catch {
      /* phase already moved on; do not let a scene error swallow Next season */
    }
    this.ui?.hideAll();
  }

  private pauseFarmScene(pause: boolean): void {
    if (!this.game) return;
    const farm = this.game.scene.getScene(this.farmSceneKey);
    if (!farm) return;
    const sys = farm.scene;
    if (pause) {
      if (sys.isActive() && !sys.isPaused()) sys.pause();
    } else if (sys.isPaused()) {
      sys.resume();
    }
  }

  /** Capture / test bridge */
  exposeCaptureApi(): Record<string, unknown> {
    return {
      showTutorialStep1: () => {
        this.runtime.phase = "playing";
        this.tutorialCardClosed = false;
        this.runtime.meta.tutorial = {
          completed: false,
          skipped: false,
          currentStepId: "selectHerd",
          finishedStepIds: [],
        };
        this.ui?.hideAll();
        const step = activeStep(this.runtime.meta.tutorial);
        if (step) this.showTutorial(step);
      },
      showYearEndReview: () => {
        if (!this.runtime.gameState) this.startStubFarm();
        this.yearEndReport = this.economy.buildYearEndReport(
          this.runtime.gameState!,
          this.runtime.meta.farmYear,
        );
        this.runtime.phase = "yearEndReview";
        this.syncUi();
      },
      flowPhase: () => this.runtime.phase,
      goFarmPicker: () => this.dispatch({ type: "PRESS_NEW_GAME" }),
      skipTutorialForCapture: () => {
        this.runtime.meta.tutorial = {
          ...this.runtime.meta.tutorial,
          completed: true,
          skipped: true,
          currentStepId: null,
        };
        this.ui?.hideTutorial();
        return true;
      },
    };
  }
}

function explainJulyJobs(state: GameState, farmYear: number): void {
  const story = state.story;
  if (!story || story.julyJobsExplained) return;
  story.julyJobsExplained = true;
  const notes = state.notifications ?? defaultNotificationState();
  state.notifications = notes;
  emitNotification(notes, {
    id: `july-score-jobs-${farmYear}`,
    tier: "letter",
    kind: "generic",
    title: "July card",
    body: julyJobsBanner(CONFIG, story.uiLang === "af" ? "af" : "en"),
    priority: 3,
    at: { ...state.date },
  });
}

export { defaultFlowMeta } from "./metaDefaults";
