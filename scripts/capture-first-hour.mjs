import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(repoRoot, "docs/screenshots/first-hour");
const base = "http://127.0.0.1:4173/farming-game/?playtest=1";

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok || res.status === 404) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) reject(new Error(`Server not ready: ${url}`));
      else setTimeout(tick, 300);
    };
    tick();
  });
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file });
  return file;
}

async function startFarm(page) {
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("[data-test='start-screen']", { timeout: 20000 });
  await page.click("[data-action='new']");
  await page.waitForSelector("[data-test='farm-picker']", { timeout: 20000 });
  const yard = await page.locator("dt", { hasText: "Yard" }).locator("xpath=following-sibling::dd[1]").innerText();
  await page.click("[data-action='buy']");
  await page.fill("#picker-farmer-name", "Anna");
  await page.click("button[type='submit']");
  await page.waitForFunction(() => window.__farmCapture && window.__farmCapture.herdScreen, { timeout: 45000 });
  await page.waitForSelector("#flow-tutorial-body", { timeout: 15000 });
  await page.waitForTimeout(900);
  return yard;
}

async function box(page, selector) {
  return page.locator(selector).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, hidden: el.hidden || el.hasAttribute("hidden") };
  });
}

function overlaps(a, b) {
  if (!a || !b || a.hidden || b.hidden || a.w < 1 || b.w < 1) return false;
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const vite = spawn("./node_modules/.bin/vite", ["--host", "127.0.0.1", "--port", "4173", "--strictPort"], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  const notes = { checks: [] };
  const note = (name, ok, detail) => {
    notes.checks.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}`, detail ?? "");
  };
  try {
    await waitForServer("http://127.0.0.1:4173/farming-game/");
    const browser = await chromium.launch();

    const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const yard = await startFarm(desktop);
    note("buy card houses", /2 worker houses/.test(yard), yard);
    const open = await desktop.evaluate(() => window.__farmCapture.openingCheck());
    note("desktop opening herd", open.cowsSeen > 0 && open.cowsClipped === 0, open);
    note("desktop tip before water", open.waterHidden && /Tap the cattle/.test(open.tip), open.tip);
    note("desktop camp name", open.names.some((name) => /Camp/.test(name)), open.names);
    await shot(desktop, "opening-desktop.png");

    await desktop.evaluate(() => {
      window.__farmCapture.selectHerd();
      window.__farmCapture.expandSheet();
    });
    await desktop.waitForTimeout(250);
    const title = await desktop.locator("#herd-name").innerText();
    const tipHidden = await desktop.locator("#flow-tutorial").evaluate((el) => el.hidden);
    const tipTitle = tipHidden ? "" : await desktop.locator("#flow-tutorial-title").innerText();
    const locatorHidden = await desktop.locator("#herd-locator").evaluate((el) => el.hidden);
    note("herd title", title === "Cattle herd", title);
    note("tip moves on after the herd is open", tipHidden || tipTitle !== "Select the herd", { tipHidden, tipTitle });
    note("locator hidden while the herd is on screen", locatorHidden, locatorHidden);
    const lead = await desktop.locator("#sheet-detail").innerText();
    const toCamp = await box(desktop, "#animal-to-camp");
    const tip = await box(desktop, "#flow-tutorial");
    const campAt = lead.indexOf("Camp");
    const headAt = lead.search(/\d+ head/);
    const grassAt = lead.toLowerCase().indexOf("grass");
    const listAt = lead.indexOf("All");
    note(
      "herd card leads with camp",
      campAt === 0 && headAt > campAt && grassAt > headAt && listAt > grassAt,
      lead.slice(0, 280),
    );
    note("tutorial clear of To camp", !overlaps(toCamp, tip), { toCamp, tip });
    const grassLine = lead.match(/About (\d+) day/);
    const barLabel = await desktop.locator("#grass-value").innerText();
    note("grass bar matches days", Boolean(grassLine) && barLabel.startsWith(grassLine[1]), { barLabel, grassLine: grassLine?.[0] });
    await shot(desktop, "herd-card.png");

    await desktop.evaluate(() => window.__farmCapture.deselect());
    await desktop.waitForTimeout(250);
    if (await desktop.locator("#flow-tutorial:not([hidden])").count()) {
      await desktop.click("#flow-tutorial-next");
      await desktop.waitForTimeout(250);
    }
    const waterUp = await desktop.locator("#player-prompt").evaluate((el) => !el.hidden);
    note("water after first tip", waterUp, waterUp);
    await desktop.click("#player-prompt-actions button[data-act='water-skip']");
    await desktop.waitForTimeout(400);
    const lickOpen = await desktop.locator("#player-prompt").evaluate((el) => !el.hidden).catch(() => false);
    if (lickOpen) {
      await desktop.click("#player-prompt-actions button[data-act='lick-winter']");
      await desktop.waitForTimeout(300);
    }
    await desktop.evaluate(() => window.__farmCapture.deselect());
    await desktop.waitForTimeout(200);
    const blocked = await desktop.evaluate(() => ({
      water: document.getElementById("player-prompt")?.hidden,
      tip: document.getElementById("flow-tutorial")?.hidden,
      event: document.getElementById("event-card")?.hidden,
      market: document.getElementById("market-sheet")?.hidden,
    }));
    console.log("before break", blocked);
    await desktop.evaluate(() => window.__farmCapture.forceWindmillBreak());
    await desktop.waitForSelector("#event-repair:not([hidden])", { timeout: 8000 });
    await desktop.waitForTimeout(400);
    const repairLabel = await desktop.locator("#event-repair").innerText();
    const laterLabel = await desktop.locator("#event-dismiss").innerText();
    const body = await desktop.locator("#event-body").innerText();
    const look = await desktop.evaluate(() => window.__farmCapture.breakLook());
    const broken = look.some((mill) => String(mill.key).includes("broken"));
    note("repair price matches card", repairLabel.includes("N$") && body.includes(repairLabel.replace("Repair ", "").trim()), { repairLabel, laterLabel, body });
    note("later button", laterLabel === "Later", laterLabel);
    const marker = await desktop.evaluate(() => window.__farmCapture.breakMarker());
    note("broken windmill sprite", broken, look);
    note("stopped mark", marker.includes("Stopped"), marker);
    await shot(desktop, "breakdown-repair.png");
    await shot(desktop, "broken-windmill.png");
    const scale = await box(desktop, "#scale-bar");
    const locator = await box(desktop, "#herd-locator");
    note("locator clear of scale", !overlaps(scale, locator), { scale, locator });

    await desktop.click("#event-dismiss");
    await desktop.click("#menu-overflow");
    await desktop.click("#market-open");
    await desktop.waitForSelector("#market-sheet:not([hidden])");
    const herdLine = await desktop.locator("#market-herd").innerText();
    const bulls = Number(herdLine.match(/bulls (\d+)/)?.[1] ?? 0);
    await desktop.selectOption("#market-class", "bull");
    await desktop.fill("#market-count", String(bulls));
    await desktop.click("#market-sell-btn");
    await desktop.waitForSelector("#market-sellout:not([hidden])");
    const warn = await desktop.locator("#market-sellout-text").innerText();
    const confirmHidden = await desktop.locator("#market-sell-btn").evaluate((el) => el.hidden);
    note("sell-out warning", /no bulls/i.test(warn), warn);
    note("confirm sale waits behind the warning", confirmHidden, confirmHidden);
    await shot(desktop, "sell-out-warning.png");
    await desktop.click("#market-sellout-yes");
    await desktop.evaluate(() => window.__farmCapture.paySale());
    await desktop.waitForTimeout(400);
    const after = await desktop.locator("#market-herd").innerText();
    note("market counts after sale", !/bulls /.test(after), after);
    await desktop.close();

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await startFarm(phone);
    const phoneOpen = await phone.evaluate(() => window.__farmCapture.openingCheck());
    note("phone opening herd", phoneOpen.cowsSeen > 0 && phoneOpen.cowsClipped === 0, phoneOpen);
    note("phone tip before water", phoneOpen.waterHidden && /Tap the cattle/.test(phoneOpen.tip), phoneOpen.tip);
    note("phone camp name", phoneOpen.names.some((name) => /Camp/.test(name)), phoneOpen.names);
    await shot(phone, "opening-phone.png");

    const sizes = await phone.evaluate(() => {
      const rect = (id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      };
      return {
        pause: rect("speed-pause"),
        play: rect("speed-x1"),
        x2: rect("speed-x2"),
        x3: rect("speed-x3"),
        ranch: rect("ranch-open"),
        rain: rect("stat-rain"),
      };
    });
    const tapOk = Object.values(sizes).every((r) => r && r.w >= 44 && r.h >= 44);
    note("phone tap targets", tapOk, sizes);

    await phone.click("#flow-tutorial-next");
    await phone.waitForTimeout(400);
    await phone.click("#menu-overflow");
    await phone.waitForTimeout(200);
    const home = await box(phone, "#view-home");
    const card = await box(phone, "#player-prompt");
    const hit = await phone.evaluate(() => {
      const el = document.getElementById("view-home");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return top?.id || top?.textContent || null;
    });
    note("water card clear of Home", hit === "view-home" && !overlaps(home, card), { hit, home, card });
    await shot(phone, "phone-water-menu.png");

    await phone.click("#ops-open");
    await phone.waitForSelector("#ops-sheet:not([hidden])");
    await phone.locator("#lever-lick").scrollIntoViewIfNeeded();
    await phone.waitForTimeout(200);
    const lick = await phone.locator("#lever-lick").inputValue();
    const priority = await phone.locator("#work-grid select").first().locator("option").allInnerTexts();
    const hint = await phone.locator("#ops-priority-hint").innerText();
    await shot(phone, "august-lick.png");
    await phone.locator("#ops-detail").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await phone.waitForTimeout(200);
    const maintenance = await phone.evaluate(() => {
      const el = document.getElementById("lever-maintain");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { bottom: r.bottom, height: window.innerHeight, room: window.innerHeight - r.bottom };
    });
    note("august lick", lick === "winter_protein_urea", lick);
    note("priority words", priority.includes("Off") && priority.includes("Low") && priority.includes("Normal") && priority.includes("High"), { priority, hint });
    note("ops maintenance room", Boolean(maintenance && maintenance.room >= 16 && maintenance.bottom < maintenance.height), maintenance);
    await shot(phone, "phone-ranch-ops.png");
    await phone.close();
    await browser.close();
    const failed = notes.checks.filter((row) => !row.ok);
    console.log(JSON.stringify(notes, null, 2));
    if (failed.length) process.exitCode = 1;
  } finally {
    vite.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
