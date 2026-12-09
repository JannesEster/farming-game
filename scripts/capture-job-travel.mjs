import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const root = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(root, "..");
const outDir = path.join(repoRoot, "screenshots", "job-travel");
const port = 4175;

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
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(90000);
    await page.goto(`http://127.0.0.1:${port}/?capture=1&farm=default`, { waitUntil: "networkidle" });
    await page.waitForFunction(() => window.__farmCapture?.sampleJobTravel, { timeout: 45000 });
    await page.waitForTimeout(600);
    for (let mark = 0; mark <= 8; mark += 1) {
      const framed = await page.evaluate((step) => window.__farmCapture.sampleJobTravel(step), mark);
      await page.waitForTimeout(250);
      const name = `desktop-water-${String(mark).padStart(2, "0")}.png`;
      await page.screenshot({ path: path.join(outDir, name) });
      report.shots.push({ file: `screenshots/job-travel/${name}`, mark, ...framed });
    }
    await page.close();
    await browser.close();
    await writeFile(path.join(outDir, "capture.json"), JSON.stringify(report, null, 2));
    const positions = report.shots.map((shot) => ({ mark: shot.mark, x: shot.x, y: shot.y, progress: shot.progress }));
    console.log(JSON.stringify(positions, null, 2));
  } finally {
    preview.kill("SIGTERM");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
