import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..");
const outDir = path.join(repoRoot, "screenshots", "worker-houses");
const port = 4174;

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) reject(new Error(`Server not ready: ${url}`));
      else setTimeout(tick, 300);
    };
    tick();
  });
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const preview = spawn("npx", ["vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    cwd: repoRoot,
    stdio: "ignore",
  });
  const report = { capturedAt: new Date().toISOString(), shots: [] };
  try {
    await waitForServer(`http://127.0.0.1:${port}/`);
    const browser = await chromium.launch();
    const viewports = [
      { id: "desktop", width: 1280, height: 800 },
      { id: "phone", width: 390, height: 844 },
    ];
    for (const viewport of viewports) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      page.setDefaultTimeout(90000);
      await page.goto(`http://127.0.0.1:${port}/?capture=1&farm=default`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => window.__farmCapture?.frameWorkerHouses, { timeout: 45000 });
      await page.waitForTimeout(500);
      for (const phase of ["before", "after"]) {
        for (const level of ["close", "far"]) {
          const framed = await page.evaluate(
            ({ phase, level }) => window.__farmCapture.frameWorkerHouses(phase, level),
            { phase, level },
          );
          await page.waitForTimeout(400);
          const name = `${viewport.id}-${phase}-buy-${level}.png`;
          await page.screenshot({ path: path.join(outDir, name) });
          report.shots.push({ file: `screenshots/worker-houses/${name}`, ...framed, phase, level, viewport: viewport.id });
        }
      }
      await page.close();
    }
    await browser.close();
    await writeFile(path.join(outDir, "capture.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report.shots, null, 2));
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
