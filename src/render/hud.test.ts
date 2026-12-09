// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, beforeEach, vi } from "vitest";
import "../style.css";
import { readLetter, type NotificationItem } from "../sim/notifications";
import { initialGameState } from "../sim/persist";
import { freshDailyPlay } from "../sim/workGrid";

vi.mock("./colour", () => ({
  paintMinimap: () => {},
  grassTint: () => "#888",
  lerpColour: () => ({ r: 0, g: 0, b: 0 }),
  toCss: () => "#000",
  tileTint: () => ({ r: 0, g: 0, b: 0 }),
  trackKeys: () => new Set(),
  groundTexture: () => "grass",
  terrainVariant: () => 0,
}));

import { mountHud } from "./hud";
import { mountMarketSheet } from "./marketSheet";

describe("compact phone HUD", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="game"></div><div id="hud-root"></div>`;
  });

  it("mounts a slim top bar, collapsed sheet, and minimap chrome", () => {
    const state = initialGameState();
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    hud.update(state, { selected: true, pendingCampId: null, pendingCampName: "" });

    const topbar = document.querySelector<HTMLElement>(".topbar.compact");
    const minimap = document.querySelector<HTMLElement>(".minimap");
    const summary = document.querySelector<HTMLElement>(".sheet-summary");
    expect(topbar).toBeTruthy();
    expect(minimap).toBeTruthy();
    expect(summary).toBeTruthy();
    expect(topbar?.classList.contains("compact")).toBe(true);
    expect(minimap?.classList.contains("minimap")).toBe(true);
    expect(document.getElementById("herd-sheet")?.getAttribute("data-expanded")).toBe("false");
    expect(document.getElementById("menu-overflow")).toBeTruthy();
    hud.destroy();
  });

  it("hides the toast while a story card is open and shows the queued hint after", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    hud.setHint("Walking to Camp 2.");
    expect(document.getElementById("toast")?.hidden).toBe(false);

    hud.showEventCard("Month in review", "Licks, vet and diesel are paid.");
    expect(document.getElementById("toast")?.hidden).toBe(true);
    expect(document.getElementById("event-card")?.hidden).toBe(false);

    hud.setHint("Grass in Camp 4 is getting short.");
    expect(document.getElementById("toast")?.hidden).toBe(true);

    document.getElementById("event-dismiss")?.click();
    const toast = document.getElementById("toast");
    expect(document.getElementById("event-card")?.hidden).toBe(true);
    expect(toast?.hidden).toBe(false);
    expect(toast?.textContent).toBe("Grass in Camp 4 is getting short.");
    hud.destroy();
  });

  it("keeps the tutorial card as the only message and drops its echo", () => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<aside id="flow-tutorial"><h2 id="flow-tutorial-title">Select the herd</h2><p id="flow-tutorial-body">Tap the cattle once. The strip shows camp, head count, and grass. Time stays paused while this tip is open.</p></aside>`,
    );
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    hud.holdToasts();
    hud.setHint(
      "Select the herd: Tap the cattle once. The strip shows camp, head count, and grass. Time stays paused while this tip is open.",
    );
    expect(document.getElementById("toast")?.hidden).toBe(true);

    document.getElementById("flow-tutorial")!.hidden = true;
    hud.releaseToasts();
    expect(document.getElementById("toast")?.hidden).toBe(true);

    document.getElementById("flow-tutorial")!.hidden = false;
    hud.holdToasts();
    hud.setHint("Walking to Camp 8.");
    expect(document.getElementById("toast")?.hidden).toBe(true);
    document.getElementById("flow-tutorial")!.hidden = true;
    hud.releaseToasts();
    expect(document.getElementById("toast")?.textContent).toBe("Walking to Camp 8.");
    expect(document.getElementById("toast")?.hidden).toBe(false);
    hud.destroy();
  });

  it("shows the herd name once when the card is open, without the summary line", () => {
    const state = initialGameState();
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    hud.update(state, { selected: true, expanded: true, pendingCampId: null, pendingCampName: "" });
    const sheet = document.getElementById("herd-sheet");
    const name = document.getElementById("herd-name");
    const line = document.getElementById("sheet-line");
    expect(sheet?.dataset.expanded).toBe("true");
    expect(name?.textContent).toBe(state.herd.name);
    expect(name?.hidden).toBe(false);
    expect(line?.hidden).toBe(true);
    expect(line?.textContent).toContain("Herd");
    expect(document.querySelectorAll("#herd-name").length).toBe(1);
    hud.destroy();
  });

  it("keeps the market sheet after the HUD mounts", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    const state = initialGameState();
    const market = mountMarketSheet({
      getState: () => state,
      onChange: () => {},
      onToast: () => {},
    });
    market.open();
    expect(document.getElementById("market-sell-btn")?.isConnected).toBe(true);
    expect(document.getElementById("market-sheet")?.hidden).toBe(false);
    market.destroy();
    hud.destroy();
  });

  it("says a refused sale once in a single market column", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    const state = initialGameState();
    let toasts = 0;
    const market = mountMarketSheet({
      getState: () => state,
      onChange: () => {},
      onToast: () => {
        toasts += 1;
      },
    });
    market.open();
    const classSel = document.querySelector<HTMLSelectElement>("#market-class")!;
    classSel.value = "pregnant_heifer";
    classSel.dispatchEvent(new Event("change"));
    document.getElementById("market-sell-btn")!.click();
    const quote = document.getElementById("market-quote")!.textContent ?? "";
    const status = document.getElementById("market-status")!.textContent ?? "";
    expect(quote.toLowerCase()).toContain("no pregnant heifers");
    expect(status).toBe("");
    expect(toasts).toBe(0);
    expect(document.getElementById("market-worker")).toBeNull();
    expect(document.getElementById("market-hire-btn")).toBeNull();
    const column = document.getElementById("market-detail")!;
    const order = ["market-herd", "market-class", "market-channel", "market-quote", "market-sell-btn"];
    let previous: HTMLElement | null = null;
    for (const id of order) {
      const node = document.getElementById(id)!;
      expect(column.contains(node)).toBe(true);
      if (previous) {
        expect(previous.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
      previous = node;
    }
    const css = readFileSync("src/style.css", "utf8");
    expect(css).toMatch(/\.sheet\s*\{[^}]*background:\s*#241a12/);
    expect(css).toContain("--sheet-top-limit");
    market.destroy();
    hud.destroy();
  });

  it("hides confirm sale while the last bulls are still a choice", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    const state = initialGameState();
    const bulls = state.story?.composition.bull ?? 0;
    expect(bulls).toBeGreaterThan(0);
    const market = mountMarketSheet({
      getState: () => state,
      onChange: () => {},
      onToast: () => {},
    });
    market.open();
    const classSel = document.querySelector<HTMLSelectElement>("#market-class")!;
    const count = document.querySelector<HTMLInputElement>("#market-count")!;
    classSel.value = "bull";
    count.value = String(bulls);
    document.getElementById("market-sell-btn")!.click();
    expect(document.getElementById("market-sellout")!.hidden).toBe(false);
    expect(document.getElementById("market-sell-btn")!.hidden).toBe(true);
    expect(document.getElementById("market-sellout-text")!.textContent ?? "").toMatch(/no bulls/i);
    document.getElementById("market-sellout-no")!.click();
    expect(document.getElementById("market-sellout")!.hidden).toBe(true);
    expect(document.getElementById("market-sell-btn")!.hidden).toBe(false);
    market.destroy();
    hud.destroy();
  });

  it("lets the herd button, season bar, and rain book take the click", () => {
    const css = readFileSync("src/style.css", "utf8");
    expect(css).toMatch(/\.herd-locator,\s*\.year-line,\s*\.rain-book,[\s\S]*?pointer-events:\s*auto/);
    expect(css).not.toMatch(/\.daily-goal-strip\s*\{[^}]*pointer-events:\s*none/);
    let foundHerd = 0;
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
      onHerdLocator: () => {
        foundHerd += 1;
      },
    });
    const herd = document.getElementById("herd-locator")!;
    herd.hidden = false;
    herd.click();
    expect(foundHerd).toBe(1);
    document.getElementById("year-line")!.click();
    expect(document.getElementById("rain-book")!.hidden).toBe(false);
    document.getElementById("rain-book-close")!.click();
    expect(document.getElementById("rain-book")!.hidden).toBe(true);
    const root = document.getElementById("hud-root")!;
    for (const id of ["herd-locator", "year-line", "rain-book", "daily-goal-strip"]) {
      const node = root.querySelector<HTMLElement>(`#${id}`)!;
      expect(getComputedStyle(node).pointerEvents).toBe("auto");
    }
    hud.destroy();
  });

  it("stacks letters into one inbox the player can dismiss", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    const state = initialGameState();
    const letter = (id: string, title: string): NotificationItem => ({
      id,
      tier: "letter",
      kind: "season",
      title,
      body: `${title} body`,
      priority: 1,
      at: state.date,
      read: false,
    });
    hud.pushLetter(letter("diary", "Farm diary"));
    hud.pushLetter(letter("urea", "Urea in the rain"));
    hud.pushLetter(letter("calving", "Calving"));
    hud.pushLetter(letter("diary", "Farm diary"));
    expect(document.querySelectorAll(".letter-card")).toHaveLength(0);
    const inbox = document.getElementById("letter-inbox")!;
    expect(inbox.hidden).toBe(false);
    expect(inbox.textContent).toBe("Read letters (3)");
    inbox.click();
    expect(document.getElementById("letter-inbox-panel")!.hidden).toBe(false);
    expect(document.querySelectorAll(".letter-title")).toHaveLength(3);
    document.getElementById("letter-dismiss-all")!.click();
    expect(inbox.hidden).toBe(true);
    expect(document.getElementById("letter-inbox-panel")!.hidden).toBe(true);
    hud.destroy();
  });

  it("opens a letter's text from its title", () => {
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
    });
    const state = initialGameState();
    hud.pushLetter({
      id: "drought",
      tier: "letter",
      kind: "season",
      title: "Drought building",
      body: "The rain book is still almost empty.",
      priority: 1,
      at: state.date,
      read: false,
    });
    hud.pushLetter({
      id: "diary",
      tier: "letter",
      kind: "month_summary",
      title: "Farm diary",
      body: "August cost more than it brought in.",
      priority: 1,
      at: state.date,
      read: false,
    });
    document.getElementById("letter-inbox")!.click();
    const titles = [...document.querySelectorAll<HTMLButtonElement>(".letter-title")];
    const bodies = [...document.querySelectorAll<HTMLElement>(".letter-body")];
    expect(bodies.every((body) => body.hidden)).toBe(true);
    const drought = titles.find((title) => title.textContent === "Drought building")!;
    const diary = titles.find((title) => title.textContent === "Farm diary")!;
    const droughtBody = drought.parentElement!.querySelector<HTMLElement>(".letter-body")!;
    const diaryBody = diary.parentElement!.querySelector<HTMLElement>(".letter-body")!;
    drought.click();
    expect(drought.getAttribute("aria-expanded")).toBe("true");
    expect(droughtBody.hidden).toBe(false);
    expect(droughtBody.textContent).toContain("rain book");
    expect(diaryBody.hidden).toBe(true);
    diary.click();
    expect(diaryBody.textContent).toContain("August");
    drought.click();
    expect(droughtBody.hidden).toBe(true);
    hud.destroy();
  });

  it("explains water checks once and lets the player close the banner", () => {
    let seen = 0;
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
      onWaterCheckSeen: () => {
        seen += 1;
      },
    });
    const state = initialGameState();
    state.story!.dailyPlay = freshDailyPlay();
    state.story!.waterCheckExplained = false;
    const ui = { selected: false, pendingCampId: null, pendingCampName: "" };
    hud.update(state, ui);
    const text = document.getElementById("daily-goal-text")!;
    expect(text.textContent).toContain("troughs");
    expect(text.textContent).toContain("weaners and culls");
    expect(document.getElementById("daily-goal-strip")!.hidden).toBe(false);
    document.getElementById("daily-goal-close")!.click();
    expect(seen).toBe(1);
    expect(document.getElementById("daily-goal-strip")!.hidden).toBe(true);
    state.story!.waterCheckExplained = true;
    state.date = { ...state.date, day: state.date.day + 1 };
    hud.update(state, ui);
    expect(document.getElementById("daily-goal-strip")!.hidden).toBe(false);
    expect(text.textContent).not.toContain("trough");
    hud.destroy();
  });

  it("puts saved letters back in the inbox after a reload", () => {
    const state = initialGameState();
    const letter = (id: string, title: string): NotificationItem => ({
      id,
      tier: "letter",
      kind: "season",
      title,
      body: `${title} body`,
      priority: 1,
      at: state.date,
      read: false,
    });
    state.notifications!.letters = [letter("drought", "Drought building"), letter("diary", "Farm diary")];
    const hud = mountHud({
      onSpeed: () => {},
      onMinimap: () => {},
      onNewFarm: () => {},
      onHome: () => {},
      onDeselect: () => {},
      onConfirmMove: () => {},
      onCancelMove: () => {},
      onOpenMarket: () => {},
      onDismissLetter: (id) => {
        readLetter(state.notifications!, id);
      },
    });
    const ui = { selected: false, pendingCampId: null, pendingCampName: "" };
    hud.update(state, ui);
    const inbox = document.getElementById("letter-inbox")!;
    expect(inbox.hidden).toBe(false);
    expect(inbox.textContent).toBe("Read letters (2)");
    expect(document.querySelectorAll(".letter-title")[0]?.textContent).toBe("Drought building");
    hud.update(state, ui);
    expect(document.querySelectorAll(".letter-title")).toHaveLength(2);
    document.querySelector<HTMLButtonElement>(".letter-dismiss")!.click();
    hud.update(state, ui);
    expect(inbox.textContent).toBe("Read 1 letter");
    expect(state.notifications!.letters.map((item) => item.id)).toEqual(["diary"]);
    hud.destroy();
  });
});
