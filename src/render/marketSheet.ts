import {
  SELL_STOCK_CLASSES,
  STOCK_CLASS_LABELS,
  STOCK_CLASS_TOOLTIPS,
  compositionSummaryLine,
} from "../sim/cattleClasses";
import { quoteSale, saleClearsBreedingStock } from "../sim/economy";
import { crewText } from "../sim/crewCopy";
import { beginSaleConvoy, saleConvoyActive } from "../sim/sales";
import { repairStuckTransit } from "../sim/transit";
import { isDaylightHour } from "../sim/clock";
import { resolveDroughtChoice } from "../sim/drought";
import { greenerCampLines } from "../sim/yearFeel";
import { formatHudMoney, formatMoney } from "../sim/format";
import type { DroughtChoiceId, SaleChannel, SaleLine, StockClass } from "../sim/storyTypes";
import type { GameState } from "../sim/types";
import { requestSheetChrome } from "./hud";

export type MarketSheet = {
  open(): void;
  openForSale(stockClass: string, count: number): void;
  close(): void;
  isOpen(): boolean;
  refresh(state: GameState): void;
  destroy(): void;
};

export function mountMarketSheet(options: {
  getState: () => GameState;
  onChange: () => void;
  onToast: (text: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
}): MarketSheet {
  const root = document.getElementById("hud-root");
  if (!root) throw new Error("Missing HUD root for market sheet.");

  const sheet = document.createElement("section");
  sheet.className = "sheet market-sheet";
  sheet.id = "market-sheet";
  sheet.hidden = true;
  sheet.innerHTML = `
    <div class="sheet-summary market-summary" role="button" tabindex="0">
      <span class="sheet-line" id="market-title">Sell & market</span>
      <button type="button" class="icon-btn sheet-close" id="market-close" aria-label="Close market">×</button>
    </div>
    <div class="sheet-detail market-column" id="market-detail">
      <p class="extra" id="market-cash"></p>
      <p class="extra" id="market-herd"></p>
      <p class="market-class-name" id="market-class-name">Class</p>
      <label class="market-field">Class
        <select id="market-class"></select>
      </label>
      <label class="market-field">How many
        <input id="market-count" type="number" min="1" value="1" inputmode="numeric" />
      </label>
      <label class="market-field">Channel
        <select id="market-channel">
          <option value="auction">Auction</option>
          <option value="speculator">Out of hand (speculator)</option>
          <option value="feedlot">Feedlot buyer</option>
        </select>
      </label>
      <div id="market-drought" hidden>
        <p class="warn" id="market-drought-text"></p>
        <button type="button" class="pill-btn confirm" data-drought="sell_down">Sell tollies</button>
        <button type="button" class="pill-btn ghost" data-drought="buy_feed">Boskos feed</button>
        <button type="button" class="pill-btn ghost" data-drought="move_herd">Move camps</button>
      </div>
      <p class="extra" id="market-quote"></p>
      <div id="market-sellout" class="spend-confirm" hidden>
        <p id="market-sellout-text"></p>
        <button type="button" class="pill-btn confirm" id="market-sellout-yes">Sell anyway</button>
        <button type="button" class="pill-btn ghost" id="market-sellout-no">Keep them</button>
      </div>
      <p class="market-status" id="market-status"></p>
      <button type="button" class="pill-btn confirm" id="market-sell-btn">Confirm sale</button>
    </div>
  `;
  root.appendChild(sheet);

  const classSel = sheet.querySelector<HTMLSelectElement>("#market-class")!;
  const countEl = sheet.querySelector<HTMLInputElement>("#market-count")!;
  const channelSel = sheet.querySelector<HTMLSelectElement>("#market-channel")!;
  const quoteEl = sheet.querySelector<HTMLElement>("#market-quote")!;
  const statusEl = sheet.querySelector<HTMLElement>("#market-status");
  const cashEl = sheet.querySelector<HTMLElement>("#market-cash")!;
  const herdEl = sheet.querySelector<HTMLElement>("#market-herd")!;
  const droughtBox = sheet.querySelector<HTMLElement>("#market-drought")!;
  const droughtText = sheet.querySelector<HTMLElement>("#market-drought-text")!;
  const closeBtn = sheet.querySelector<HTMLButtonElement>("#market-close")!;
  const sellBtn = sheet.querySelector<HTMLButtonElement>("#market-sell-btn")!;

  SELL_STOCK_CLASSES.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = STOCK_CLASS_LABELS[c];
    opt.title = STOCK_CLASS_TOOLTIPS[c];
    classSel.appendChild(opt);
  });

  const classNameEl = sheet.querySelector<HTMLElement>("#market-class-name")!;
  const syncClassName = (): void => {
    const stockClass = classSel.value as StockClass;
    classSel.title = STOCK_CLASS_TOOLTIPS[stockClass];
    classNameEl.textContent = `Selling ${STOCK_CLASS_LABELS[stockClass]}`;
  };

  let open = false;

  const sellOutBox = sheet.querySelector<HTMLElement>("#market-sellout")!;
  const sellOutText = sheet.querySelector<HTMLElement>("#market-sellout-text")!;
  const sellOutYes = sheet.querySelector<HTMLButtonElement>("#market-sellout-yes")!;
  const sellOutNo = sheet.querySelector<HTMLButtonElement>("#market-sellout-no")!;

  const updateQuote = (): void => {
    const state = options.getState();
    const stockClass = classSel.value as StockClass;
    const count = Math.max(1, Number.parseInt(countEl.value, 10) || 1);
    const channel = channelSel.value as SaleChannel;
    const q = quoteSale(state, stockClass, count, channel);
    const comp = state.story?.composition;
    if (comp) herdEl.textContent = compositionSummaryLine(comp, state.story?.uiLang === "af" ? "af" : "en");
    syncClassName();
    if ("reason" in q) {
      quoteEl.textContent = `${STOCK_CLASS_LABELS[stockClass]}. ${q.reason}`;
      if (statusEl) statusEl.textContent = "";
      return;
    }
    const sale = q as SaleLine;
    const available = state.story?.composition[stockClass] ?? 0;
    quoteEl.textContent = `${STOCK_CLASS_LABELS[stockClass]}. ${sale.pricePerKgLive.toFixed(2)} N$/kg live, about ${formatMoney(sale.totalNad)} after levies (${count} of ${available} head).`;
  };

  const refresh = (state: GameState): void => {
    cashEl.textContent = `Cash ${formatHudMoney(state.cashNad)}`;
    const comp = state.story?.composition;
    if (comp) {
      herdEl.textContent = compositionSummaryLine(comp, state.story?.uiLang === "af" ? "af" : "en");
    }
    const drought = state.story?.drought;
    if (drought?.choicePending) {
      droughtBox.hidden = false;
      const cover = greenerCampLines(state);
      droughtText.textContent = cover.length
        ? `Drought choice. Move toward rested grass: ${cover.join("; ")}.`
        : "Drought choice. Sell tollies, buy feed, or move to a rested camp.";
    } else {
      droughtBox.hidden = true;
    }
    updateQuote();
  };

  const close = (): void => {
    open = false;
    sheet.hidden = true;
    sellOutBox.hidden = true;
    requestSheetChrome();
    options.onClose?.();
  };

  closeBtn.addEventListener("click", close);
  const hideSellOut = (): void => {
    sellOutBox.hidden = true;
    sellBtn.hidden = false;
  };
  classSel.addEventListener("change", () => {
    hideSellOut();
    updateQuote();
  });
  channelSel.addEventListener("change", () => {
    hideSellOut();
    updateQuote();
  });
  countEl.addEventListener("input", () => {
    hideSellOut();
    updateQuote();
  });

  const say = (text: string): void => {
    if (statusEl) statusEl.textContent = text;
    options.onToast(text);
  };
  const placeSale = (confirmed: boolean): void => {
    const state = options.getState();
    if (state.herd.transit && !isDaylightHour(state.date.hour)) repairStuckTransit(state);
    const stockClass = classSel.value as StockClass;
    const count = Math.max(1, Number.parseInt(countEl.value, 10) || 1);
    const channel = channelSel.value as SaleChannel;
    const q = quoteSale(state, stockClass, count, channel);
    if ("reason" in q) {
      hideSellOut();
      updateQuote();
      return;
    }
    const lang = state.story?.uiLang === "af" ? "af" : "en";
    const clears = state.story ? saleClearsBreedingStock(state.story.composition, stockClass, count) : null;
    if (clears && !confirmed) {
      sellOutText.textContent = crewText(lang, clears === "cows" ? "sellOutCows" : "sellOutBulls");
      sellOutYes.textContent = crewText(lang, "sellAnyway");
      sellOutNo.textContent = crewText(lang, "keepThem");
      sellOutBox.hidden = false;
      sellBtn.hidden = true;
      return;
    }
    hideSellOut();
    if (saleConvoyActive(state)) {
      say("A sale is already running at the kraal.");
      return;
    }
    const begin = beginSaleConvoy(state, stockClass, count, channel, q);
    say(begin.message);
    if (!begin.ok) return;
    options.onChange();
    refresh(state);
  };
  sellBtn.addEventListener("click", () => placeSale(false));
  sellOutNo.addEventListener("click", hideSellOut);
  sellOutYes.addEventListener("click", () => placeSale(true));

  droughtBox.querySelectorAll<HTMLButtonElement>("button[data-drought]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const choice = btn.dataset.drought as DroughtChoiceId;
      const res = resolveDroughtChoice(options.getState(), choice);
      options.onToast(res.message);
      if (res.ok) options.onChange();
      refresh(options.getState());
    });
  });

  return {
    open() {
      open = true;
      sheet.hidden = false;
      requestSheetChrome();
      refresh(options.getState());
      options.onOpen?.();
    },
    openForSale(stockClass: string, count: number) {
      open = true;
      sheet.hidden = false;
      requestSheetChrome();
      classSel.value = stockClass;
      countEl.value = String(Math.max(1, count));
      refresh(options.getState());
      updateQuote();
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
